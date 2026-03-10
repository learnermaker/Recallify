import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Question, EvaluationResult } from '@/types';

// ─── Mock all external dependencies ─────────────────────────

// Mock Firestore sessions & answers
vi.mock('@/services/firestore', () => ({
  sessions: {
    create: vi.fn().mockResolvedValue('session-001'),
    update: vi.fn().mockResolvedValue(undefined),
  },
  answers: {
    create: vi.fn().mockResolvedValue('answer-001'),
  },
}));

// Mock Gemini Live session
const mockLiveSession = {
  connect: vi.fn().mockResolvedValue(undefined),
  disconnect: vi.fn().mockResolvedValue(undefined),
  sendAudioChunk: vi.fn(),
  onAudioResponse: vi.fn(),
  onTranscript: vi.fn(),
  setSystemInstruction: vi.fn(),
  isConnected: vi.fn().mockReturnValue(true),
};

vi.mock('@/services/geminiLive', () => ({
  createGeminiLiveSession: vi.fn(() => mockLiveSession),
  GeminiLiveSessionImpl: vi.fn(),
}));

// Mock API key retrieval
vi.mock('@/services/geminiExtractor', () => ({
  getGeminiApiKey: vi.fn().mockResolvedValue('test-api-key'),
}));

// Mock answer evaluator
const mockEvaluateInSession = vi.fn();
vi.mock('@/services/answerEvaluator', () => ({
  evaluateInSession: (...args: unknown[]) => mockEvaluateInSession(...args),
}));

// Mock Knowledge Model
const mockKnowledgeModel = {
  studentId: 'student-1',
  profile: {
    name: 'Test Student',
    enrolledSubjects: ['science'],
    overallReadiness: 60,
    lastActiveSession: '',
    lastActiveChapter: 'ch-1',
  },
  conceptMastery: new Map(),
  updateMastery: vi.fn(),
  saveConcept: vi.fn().mockResolvedValue(undefined),
  saveProfile: vi.fn().mockResolvedValue(undefined),
};

vi.mock('@/services/knowledgeModel', () => ({
  StudentKnowledgeModel: {
    load: vi.fn().mockImplementation(async () => mockKnowledgeModel),
  },
}));

// Mock Revision Scheduler
const mockQuestions: Question[] = [
  {
    id: 'q-1',
    text: 'Define photosynthesis.',
    type: 'short-answer-definition',
    expectedAnswer: 'Process by which plants make food using sunlight.',
    requiredKeywords: ['photosynthesis', 'sunlight'],
    difficulty: 'easy',
    marksWeight: 2,
    sourceChapterId: 'ch-bio-1',
    sourcePageRef: 'page-3',
    linkedConcepts: ['concept-photo'],
  },
  {
    id: 'q-2',
    text: 'What is osmosis?',
    type: 'short-answer-definition',
    expectedAnswer: 'Movement of water through a semi-permeable membrane.',
    requiredKeywords: ['osmosis', 'membrane'],
    difficulty: 'medium',
    marksWeight: 3,
    sourceChapterId: 'ch-bio-2',
    sourcePageRef: 'page-5',
    linkedConcepts: ['concept-osmosis'],
  },
  {
    id: 'q-3',
    text: 'Explain cell division.',
    type: 'step-wise-process',
    expectedAnswer: 'Prophase, Metaphase, Anaphase, Telophase.',
    requiredKeywords: ['prophase', 'metaphase', 'anaphase', 'telophase'],
    difficulty: 'hard',
    marksWeight: 5,
    sourceChapterId: 'ch-bio-3',
    sourcePageRef: 'page-10',
    linkedConcepts: ['concept-celldiv'],
  },
];

vi.mock('@/services/revisionScheduler', () => ({
  RevisionScheduler: {
    selectQuestions: vi.fn().mockImplementation(async () => mockQuestions),
  },
}));

// ─── Import after mocks ─────────────────────────────────────

import { SessionManager } from './sessionManager';
import { sessions as sessionStore, answers as answerStore } from '@/services/firestore';

// ─── Helpers ────────────────────────────────────────────────

function makeEvaluation(overrides: Partial<EvaluationResult> = {}): EvaluationResult {
  return {
    correctness: 'correct',
    score: 1.0,
    missingKeywords: [],
    feedbackText: 'Great job!',
    ...overrides,
  };
}

// ─── Tests ──────────────────────────────────────────────────

describe('SessionManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset the knowledge model profile for each test
    mockKnowledgeModel.profile.lastActiveSession = '';
    mockKnowledgeModel.conceptMastery = new Map();
  });

  // ── startSession ────────────────────────────────────────

  describe('startSession', () => {
    it('creates a session with questions loaded', async () => {
      const session = await SessionManager.startSession('student-1');

      expect(session).toBeDefined();
      expect(session.id).toBe('session-001');
      expect(session.studentId).toBe('student-1');
      expect(session.questions).toHaveLength(3);
      expect(session.currentQuestionIndex).toBe(0);
      expect(session.status).toBe('active');
      expect(session.answers).toBeInstanceOf(Map);
      expect(session.answers.size).toBe(0);
      expect(session.startTime).toBeInstanceOf(Date);
    });

    it('saves session to Firestore', async () => {
      await SessionManager.startSession('student-1');

      expect(sessionStore.create).toHaveBeenCalledWith(
        expect.objectContaining({
          studentId: 'student-1',
          questionIds: ['q-1', 'q-2', 'q-3'],
          currentQuestionIndex: 0,
          status: 'active',
        }),
      );
    });

    it('opens a Gemini Live session with correct config', async () => {
      await SessionManager.startSession('student-1');

      expect(mockLiveSession.setSystemInstruction).toHaveBeenCalledWith(
        expect.stringContaining('encouraging'),
      );
      expect(mockLiveSession.connect).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: 'test-api-key',
          voiceConfig: expect.objectContaining({
            languageCode: 'en-IN',
            speakingRate: 0.85,
          }),
        }),
      );
    });

    it('updates student profile with active session', async () => {
      await SessionManager.startSession('student-1');

      expect(mockKnowledgeModel.profile.lastActiveSession).toBe('session-001');
      expect(mockKnowledgeModel.saveProfile).toHaveBeenCalled();
    });
  });

  // ── submitAnswer ────────────────────────────────────────

  describe('submitAnswer', () => {
    it('returns an EvaluationResult and updates the session', async () => {
      const evaluation = makeEvaluation({ correctness: 'correct', score: 0.9 });
      mockEvaluateInSession.mockResolvedValueOnce(evaluation);

      const session = await SessionManager.startSession('student-1');
      const result = await SessionManager.submitAnswer(session.id, 'q-1', 'Photosynthesis uses sunlight.');

      expect(result.correctness).toBe('correct');
      expect(result.score).toBe(0.9);
      expect(result.feedbackText).toBeTruthy();

      // Session answers should be updated
      const activeSession = SessionManager.getActiveSession(session.id);
      expect(activeSession?.answers.size).toBe(1);
    });

    it('updates the knowledge model for linked concepts', async () => {
      mockEvaluateInSession.mockResolvedValueOnce(makeEvaluation());

      const session = await SessionManager.startSession('student-1');
      await SessionManager.submitAnswer(session.id, 'q-1', 'Some answer');

      expect(mockKnowledgeModel.updateMastery).toHaveBeenCalledWith(
        'concept-photo',
        expect.objectContaining({ correctness: 'correct', score: 1.0 }),
      );
    });

    it('saves the answer to Firestore', async () => {
      mockEvaluateInSession.mockResolvedValueOnce(
        makeEvaluation({ correctness: 'partial', score: 0.5, missingKeywords: ['sunlight'] }),
      );

      const session = await SessionManager.startSession('student-1');
      await SessionManager.submitAnswer(session.id, 'q-1', 'Plants make food.');

      // Allow fire-and-forget to be called
      await vi.waitFor(() => {
        expect(answerStore.create).toHaveBeenCalledWith(
          expect.objectContaining({
            sessionId: session.id,
            studentId: 'student-1',
            questionId: 'q-1',
            correctness: 'partial',
            score: 0.5,
          }),
        );
      });
    });

    it('throws when session does not exist', async () => {
      await expect(
        SessionManager.submitAnswer('nonexistent', 'q-1', 'answer'),
      ).rejects.toThrow('No active session found');
    });
  });

  // ── loadNextQuestion ────────────────────────────────────

  describe('loadNextQuestion', () => {
    it('returns the next question and advances the index', async () => {
      const session = await SessionManager.startSession('student-1');

      const next = SessionManager.loadNextQuestion(session);

      expect(next).toBeDefined();
      expect(next!.id).toBe('q-2');
      expect(session.currentQuestionIndex).toBe(1);
    });

    it('returns null when all questions are exhausted', async () => {
      const session = await SessionManager.startSession('student-1');

      // Advance through all questions
      SessionManager.loadNextQuestion(session); // q-2
      SessionManager.loadNextQuestion(session); // q-3
      const result = SessionManager.loadNextQuestion(session); // null

      expect(result).toBeNull();
    });

    it('prefetches the next question for zero-wait transitions', async () => {
      const session = await SessionManager.startSession('student-1');

      // After startSession, question at index 1 (q-2) should be prefetched
      // loadNextQuestion should return q-2 and prefetch q-3
      const q2 = SessionManager.loadNextQuestion(session);
      expect(q2!.id).toBe('q-2');

      // Now q-3 should be prefetched; loading next should return q-3
      const q3 = SessionManager.loadNextQuestion(session);
      expect(q3!.id).toBe('q-3');
    });

    it('updates Firestore with the new question index', async () => {
      const session = await SessionManager.startSession('student-1');
      vi.mocked(sessionStore.update).mockClear();

      SessionManager.loadNextQuestion(session);

      // fire-and-forget update
      await vi.waitFor(() => {
        expect(sessionStore.update).toHaveBeenCalledWith(
          session.id,
          expect.objectContaining({ currentQuestionIndex: 1 }),
        );
      });
    });
  });

  // ── completeSession ─────────────────────────────────────

  describe('completeSession', () => {
    it('returns a SessionSummary with encouraging message', async () => {
      // Set up a session with some answers
      mockEvaluateInSession
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'correct', score: 1.0 }))
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'partial', score: 0.5, missingKeywords: ['membrane'] }))
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'incorrect', score: 0.1, missingKeywords: ['anaphase', 'telophase'] }));

      const session = await SessionManager.startSession('student-1');
      await SessionManager.submitAnswer(session.id, 'q-1', 'correct answer');
      await SessionManager.submitAnswer(session.id, 'q-2', 'partial answer');
      await SessionManager.submitAnswer(session.id, 'q-3', 'wrong answer');

      const summary = await SessionManager.completeSession(session.id);

      expect(summary).toBeDefined();
      expect(summary.totalQuestions).toBe(3);
      expect(summary.encouragingMessage).toBeTruthy();
      expect(typeof summary.encouragingMessage).toBe('string');
      expect(summary.encouragingMessage.length).toBeGreaterThan(0);
    });

    it('computes correct counts (totalQuestions, correctCount, partialCount)', async () => {
      mockEvaluateInSession
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'correct', score: 1.0 }))
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'partial', score: 0.5, missingKeywords: ['membrane'] }))
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'incorrect', score: 0.0, missingKeywords: ['all'] }));

      const session = await SessionManager.startSession('student-1');
      await SessionManager.submitAnswer(session.id, 'q-1', 'correct');
      await SessionManager.submitAnswer(session.id, 'q-2', 'partial');
      await SessionManager.submitAnswer(session.id, 'q-3', 'incorrect');

      const summary = await SessionManager.completeSession(session.id);

      expect(summary.totalQuestions).toBe(3);
      expect(summary.correctCount).toBe(1);
      expect(summary.partialCount).toBe(1);
      // Score: (1 correct + 0.5 partial) / 3 total * 100 = 50
      expect(summary.score).toBe(50);
    });

    it('includes keywords to remember and topics to revisit', async () => {
      mockEvaluateInSession
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'correct', score: 1.0 }))
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'partial', score: 0.5, missingKeywords: ['membrane'] }));

      const session = await SessionManager.startSession('student-1');
      await SessionManager.submitAnswer(session.id, 'q-1', 'correct');
      await SessionManager.submitAnswer(session.id, 'q-2', 'partial');

      const summary = await SessionManager.completeSession(session.id);

      expect(summary.keywordsToRemember).toContain('membrane');
      expect(summary.topicsToRevisit).toContain('concept-osmosis');
    });

    it('disconnects the Gemini Live session', async () => {
      const session = await SessionManager.startSession('student-1');
      await SessionManager.completeSession(session.id);

      expect(mockLiveSession.disconnect).toHaveBeenCalled();
    });

    it('updates session status to completed in Firestore', async () => {
      const session = await SessionManager.startSession('student-1');
      vi.mocked(sessionStore.update).mockClear();

      await SessionManager.completeSession(session.id);

      expect(sessionStore.update).toHaveBeenCalledWith(
        session.id,
        expect.objectContaining({ status: 'completed' }),
      );
    });

    it('cleans up in-memory caches after completion', async () => {
      const session = await SessionManager.startSession('student-1');
      await SessionManager.completeSession(session.id);

      expect(SessionManager.getActiveSession(session.id)).toBeUndefined();
      expect(SessionManager.getSessionCache(session.id)).toBeUndefined();
    });

    it('throws when session does not exist', async () => {
      await expect(
        SessionManager.completeSession('nonexistent'),
      ).rejects.toThrow('No active session found');
    });
  });

  // ── Full lifecycle: start → answer → complete ───────────

  describe('session lifecycle', () => {
    it('completes a full session flow: start → answer all → complete', async () => {
      mockEvaluateInSession
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'correct', score: 1.0 }))
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'correct', score: 0.9 }))
        .mockResolvedValueOnce(makeEvaluation({ correctness: 'partial', score: 0.6, missingKeywords: ['telophase'] }));

      // Start
      const session = await SessionManager.startSession('student-1');
      expect(session.status).toBe('active');

      // Answer q-1
      const eval1 = await SessionManager.submitAnswer(session.id, 'q-1', 'answer 1');
      expect(eval1.correctness).toBe('correct');

      // Load and answer q-2
      const q2 = SessionManager.loadNextQuestion(session);
      expect(q2!.id).toBe('q-2');
      const eval2 = await SessionManager.submitAnswer(session.id, 'q-2', 'answer 2');
      expect(eval2.correctness).toBe('correct');

      // Load and answer q-3
      const q3 = SessionManager.loadNextQuestion(session);
      expect(q3!.id).toBe('q-3');
      const eval3 = await SessionManager.submitAnswer(session.id, 'q-3', 'answer 3');
      expect(eval3.correctness).toBe('partial');

      // No more questions
      const done = SessionManager.loadNextQuestion(session);
      expect(done).toBeNull();

      // Complete
      const summary = await SessionManager.completeSession(session.id);
      expect(summary.totalQuestions).toBe(3);
      expect(summary.correctCount).toBe(2);
      expect(summary.partialCount).toBe(1);
      expect(summary.encouragingMessage).toBeTruthy();
      expect(summary.keywordsToRemember).toContain('telophase');
    });
  });
});
