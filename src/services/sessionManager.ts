import type {
  Question,
  Session,
  SessionSummary,
  EvaluationResult,
  AnswerResult,
  StudentProfile,
  ConceptMastery,
} from '@/types';
import {
  sessions as sessionStore,
  answers as answerStore,
} from '@/services/firestore';
import { StudentKnowledgeModel } from '@/services/knowledgeModel';
import { RevisionScheduler } from '@/services/revisionScheduler';
import { evaluateInSession } from '@/services/answerEvaluator';
import { createGeminiLiveSession, type GeminiLiveSessionImpl } from '@/services/geminiLive';
import { getGeminiApiKey } from '@/services/geminiExtractor';

// ─── In-memory cache for session duration ───────────────────

interface SessionCache {
  profile: StudentProfile;
  conceptMastery: Map<string, ConceptMastery>;
  knowledgeModel: StudentKnowledgeModel;
}

const sessionCaches = new Map<string, SessionCache>();

// ─── Active sessions and their Gemini Live connections ──────

const activeSessions = new Map<string, Session>();
const liveConnections = new Map<string, GeminiLiveSessionImpl>();

// ─── Prefetch state ─────────────────────────────────────────

const prefetchedQuestions = new Map<string, Question | null>();


function generateEncouragingMessage(score: number): string {
  if (score >= 90) return "Outstanding work! You're really mastering this material. Keep it up!";
  if (score >= 75) return "Great job! You're making solid progress. A little more practice and you'll ace it!";
  if (score >= 50) return "Good effort! You're on the right track. Focus on the topics to revisit and you'll improve quickly!";
  return "Every session makes you stronger! Review the keywords below and try again — you've got this!";
}

// ─── SessionManager ─────────────────────────────────────────

export const SessionManager = {
  /**
   * Start a new revision session for a student.
   *
   * 1. Load student knowledge model (cached in browser memory)
   * 2. Select questions via RevisionScheduler
   * 3. Load pre-generated questions via Firestore batch read
   * 4. Open a Gemini Live session for hands-free conversation
   * 5. Create session record in Firestore
   *
   * Requirements: 8.1, 18.1, 18.4, 18.5
   */
  async startSession(studentId: string): Promise<Session> {
    // Load and cache the knowledge model for session duration
    const knowledgeModel = await StudentKnowledgeModel.load(studentId);

    const cache: SessionCache = {
      profile: { ...knowledgeModel.profile },
      conceptMastery: new Map(knowledgeModel.conceptMastery),
      knowledgeModel,
    };

    // Select questions using the revision scheduler
    const questions = await RevisionScheduler.selectQuestions(knowledgeModel);

    // Create session in Firestore
    const questionIds = questions.map((q) => q.id);
    const startTime = new Date();

    const sessionId = await sessionStore.create({
      studentId,
      questionIds,
      currentQuestionIndex: 0,
      startTime,
      status: 'active',
    });

    // Build the in-memory session object
    const session: Session = {
      id: sessionId,
      studentId,
      questions,
      currentQuestionIndex: 0,
      answers: new Map(),
      startTime,
      status: 'active',
    };

    // Cache session data in browser memory
    sessionCaches.set(sessionId, cache);
    activeSessions.set(sessionId, session);

    // Open Gemini Live session for voice conversation
    try {
      const liveSession = createGeminiLiveSession();
      const apiKey = await getGeminiApiKey();

      liveSession.setSystemInstruction(
        `You are a friendly, encouraging ICSE exam tutor. ` +
        `Ask one question at a time and evaluate the student's spoken answers. ` +
        `Use encouraging language. Never say "wrong", "incorrect", or "failed". ` +
        `Speak in Indian English at a calm, measured pace.`
      );

      // Race the connection against a 5-second timeout
      const connectPromise = liveSession.connect({
        apiKey,
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        systemInstruction: '',
        voiceConfig: {
          languageCode: 'en-IN',
          speakingRate: 0.85,
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini Live connection timed out')), 5000)
      );

      await Promise.race([connectPromise, timeoutPromise]);
      liveConnections.set(sessionId, liveSession);
    } catch (liveErr) {
      // Voice session is optional — continue without it
      console.warn('[SessionManager] Gemini Live connection failed, continuing without voice:', liveErr);
    }

    // Update student profile with active session
    knowledgeModel.profile.lastActiveSession = sessionId;
    await knowledgeModel.saveProfile();

    // Prefetch the next question (index 1) while the first is being presented
    if (questions.length > 1) {
      prefetchedQuestions.set(sessionId, questions[1]);
    }

    return session;
  },

  /**
   * Load the next question in the session.
   *
   * Uses prefetched question if available, and triggers prefetch
   * of the subsequent question for zero-wait transitions.
   *
   * Requirements: 18.3
   */
  loadNextQuestion(session: Session): Question | null {
    const nextIndex = session.currentQuestionIndex + 1;

    if (nextIndex >= session.questions.length) {
      return null;
    }

    // Use prefetched question if available
    const prefetched = prefetchedQuestions.get(session.id);
    const question = prefetched ?? session.questions[nextIndex];

    // Advance the session index
    session.currentQuestionIndex = nextIndex;

    // Update the active session reference
    activeSessions.set(session.id, session);

    // Update Firestore (fire-and-forget for speed)
    sessionStore.update(session.id, {
      currentQuestionIndex: nextIndex,
    }).catch((err) => console.error('[SessionManager] Failed to update session index:', err));

    // Prefetch the next-next question
    const prefetchIndex = nextIndex + 1;
    if (prefetchIndex < session.questions.length) {
      prefetchedQuestions.set(session.id, session.questions[prefetchIndex]);
    } else {
      prefetchedQuestions.delete(session.id);
    }

    return question;
  },

  /**
   * Submit and evaluate a student's answer.
   *
   * 1. Evaluate via AnswerEvaluator.evaluateInSession
   * 2. Update Knowledge Model with the result
   * 3. Save answer to Firestore within 2 seconds
   *
   * Requirements: 8.5, 16.4
   */
  async submitAnswer(
    sessionId: string,
    questionId: string,
    answer: string,
  ): Promise<EvaluationResult> {
    const session = activeSessions.get(sessionId);
    if (!session) {
      throw new Error(`No active session found: ${sessionId}`);
    }

    const cache = sessionCaches.get(sessionId);
    if (!cache) {
      throw new Error(`No session cache found: ${sessionId}`);
    }

    const liveSession = liveConnections.get(sessionId);

    // Find the question being answered
    const question = session.questions.find((q) => q.id === questionId);
    if (!question) {
      throw new Error(`Question not found in session: ${questionId}`);
    }

    // Evaluate the answer — use Gemini Live if available, otherwise local evaluation
    let evaluation: EvaluationResult;
    if (liveSession) {
      evaluation = await evaluateInSession(liveSession, answer, question);
    } else {
      // Fallback: simple keyword-based evaluation without Gemini Live
      evaluation = await evaluateInSession(null as unknown as GeminiLiveSessionImpl, answer, question);
    }

    // Build the answer result for the knowledge model
    const answerResult: AnswerResult = {
      correctness: evaluation.correctness,
      score: evaluation.score,
      missingKeywords: evaluation.missingKeywords,
      timestamp: new Date(),
    };

    // Update the in-memory session answers
    session.answers.set(questionId, answerResult);
    activeSessions.set(sessionId, session);

    // Update knowledge model for each linked concept
    const knowledgeModel = cache.knowledgeModel;
    for (const conceptId of question.linkedConcepts) {
      knowledgeModel.updateMastery(conceptId, answerResult);
      // Persist concept mastery update (fire-and-forget for speed)
      knowledgeModel.saveConcept(conceptId).catch((err) =>
        console.error(`[SessionManager] Failed to save concept ${conceptId}:`, err)
      );
    }

    // Update the cached concept mastery
    cache.conceptMastery = new Map(knowledgeModel.conceptMastery);

    // Save answer to Firestore (within 2-second budget)
    answerStore.create({
      sessionId,
      studentId: session.studentId,
      questionId,
      conceptIds: question.linkedConcepts,
      answerText: answer,
      correctness: evaluation.correctness,
      score: evaluation.score,
      missingKeywords: evaluation.missingKeywords,
      feedbackText: evaluation.feedbackText,
      timestamp: new Date(),
    }).catch((err) =>
      console.error('[SessionManager] Failed to save answer:', err)
    );

    return evaluation;
  },

  /**
   * Complete a session and generate a summary.
   *
   * 1. Disconnect Gemini Live session
   * 2. Compute score, collect keywords to remember and topics to revisit
   * 3. Generate encouraging message
   * 4. Update session in Firestore
   * 5. Clean up caches
   *
   * Requirements: 8.7
   */
  async completeSession(sessionId: string): Promise<SessionSummary> {
    const session = activeSessions.get(sessionId);
    if (!session) {
      throw new Error(`No active session found: ${sessionId}`);
    }

    const cache = sessionCaches.get(sessionId);

    // Disconnect Gemini Live session
    const liveSession = liveConnections.get(sessionId);
    if (liveSession) {
      await liveSession.disconnect();
      liveConnections.delete(sessionId);
    }

    // Compute summary from answers
    let correctCount = 0;
    let partialCount = 0;
    let incorrectCount = 0;
    const allMissingKeywords = new Set<string>();
    const topicsToRevisitSet = new Set<string>();

    for (const [questionId, result] of session.answers) {
      if (result.correctness === 'correct') correctCount++;
      else if (result.correctness === 'partial') partialCount++;
      else incorrectCount++;

      // Collect missing keywords
      for (const kw of result.missingKeywords) {
        allMissingKeywords.add(kw);
      }

      // Collect topics to revisit from incorrect/partial answers
      if (result.correctness !== 'correct') {
        const question = session.questions.find((q) => q.id === questionId);
        if (question) {
          for (const conceptId of question.linkedConcepts) {
            topicsToRevisitSet.add(conceptId);
          }
        }
      }
    }

    const totalQuestions = session.questions.length;
    const answeredCount = session.answers.size;

    // Score: weighted — correct=1, partial=0.5, incorrect=0
    // Unanswered questions count as 0
    const rawScore = answeredCount > 0
      ? ((correctCount + partialCount * 0.5) / totalQuestions) * 100
      : 0;
    const score = Math.round(rawScore);

    const summary: SessionSummary = {
      totalQuestions,
      correctCount,
      partialCount,
      score,
      keywordsToRemember: [...allMissingKeywords].slice(0, 10),
      topicsToRevisit: [...topicsToRevisitSet].slice(0, 5),
      encouragingMessage: generateEncouragingMessage(score),
    };

    // Update session in Firestore
    const endTime = new Date();
    session.status = 'completed';

    await sessionStore.update(sessionId, {
      status: 'completed',
      endTime,
      score,
      currentQuestionIndex: session.currentQuestionIndex,
    });

    // Save final profile readiness
    if (cache) {
      await cache.knowledgeModel.saveProfile();
    }

    // Clean up in-memory caches
    activeSessions.delete(sessionId);
    sessionCaches.delete(sessionId);
    prefetchedQuestions.delete(sessionId);

    return summary;
  },

  /**
   * Get the currently active session for a student (if any).
   */
  getActiveSession(sessionId: string): Session | undefined {
    return activeSessions.get(sessionId);
  },

  /**
   * Get the cached knowledge model for a session.
   */
  getSessionCache(sessionId: string): SessionCache | undefined {
    return sessionCaches.get(sessionId);
  },

  /**
   * Get the Gemini Live session for a given session.
   */
  getLiveSession(sessionId: string): GeminiLiveSessionImpl | undefined {
    return liveConnections.get(sessionId);
  },
};
