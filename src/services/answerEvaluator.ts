import { GoogleGenerativeAI, type GenerativeModel } from '@google/generative-ai';
import type { EvaluationResult, Question } from '@/types';
import type { GeminiLiveSessionImpl } from './geminiLive';
import { getGeminiApiKey } from './geminiExtractor';

// ─── Constants ──────────────────────────────────────────────

const MODEL_NAME = 'gemini-2.5-flash';
const EVALUATION_TIMEOUT_MS = 3000;

const FORBIDDEN_WORDS = ['wrong', 'incorrect', 'failed', 'bad', 'terrible', 'awful'];

// ─── Conversation context for natural flow ──────────────────

export interface ConversationContext {
  previousTopics: string[];
  recentStruggles: string[];
  questionsAnswered: number;
  correctStreak: number;
}

// ─── Cached model instance ──────────────────────────────────

let cachedModel: GenerativeModel | null = null;
let cachedApiKey: string | null = null;

async function getEvaluationModel(): Promise<GenerativeModel> {
  const apiKey = await getGeminiApiKey();
  if (cachedModel && cachedApiKey === apiKey) return cachedModel;

  const genAI = new GoogleGenerativeAI(apiKey);
  cachedModel = genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: {
      responseMimeType: 'application/json',
    },
  });
  cachedApiKey = apiKey;
  return cachedModel;
}

// ─── Evaluation prompt builder ──────────────────────────────

function buildEvaluationPrompt(answer: string, question: Question, conversationContext?: ConversationContext): string {
  const isStepWise = question.type === 'step-wise-process';

  const contextNote = conversationContext && conversationContext.previousTopics.length > 0
    ? `\nPrevious topics discussed this session: ${conversationContext.previousTopics.slice(-3).join(', ')}`
    : '';

  const struggleNote = conversationContext && conversationContext.recentStruggles.length > 0
    ? `\nThe student recently struggled with: ${conversationContext.recentStruggles.slice(-2).join(', ')}`
    : '';

  return `You are a warm, caring Indian parent helping your child revise for ICSE Class 10 exams. You speak like a loving tutor — patient, encouraging, and conversational. Think of how a mother or father in India would help their child study at home.

Question asked: ${question.text}
Expected Answer: ${question.expectedAnswer}
Required Keywords: ${question.requiredKeywords.join(', ')}
Student's Answer: ${answer}
Question Type: ${question.type}
${isStepWise ? '\nThis is a step-wise process question. Check if all required steps are covered.' : ''}${contextNote}${struggleNote}

Evaluate based on SEMANTIC MEANING, not exact text matching. Be generous with partial credit.

Return ONLY valid JSON with exactly these fields:
{
  "correctness": "correct" | "partial" | "incorrect",
  "score": <number between 0.0 and 1.0>,
  "missingKeywords": [<list of required keywords not present in the answer>],
  ${isStepWise ? '"missingSteps": [<list of missing steps>],' : '"missingSteps": [],'}
  "feedbackText": "<your response as a warm parent/tutor, 2-3 sentences>",
  "hint": "<a gentle nudge if the answer is partial or incorrect, 1 sentence, or empty string if correct>",
  "conceptExplanation": "<brief explanation of the concept in simple words if incorrect, 2-3 sentences, or empty string if correct/partial>"
}

Tone and style rules:
- Talk like a warm Indian parent: "Very good beta!", "Shabash!", "Hmm, think about it this way...", "Remember what we read about..."
- For CORRECT answers: Be genuinely happy and proud. "Excellent! You remembered that perfectly!" or "Shabash! That's exactly right!"
- For PARTIAL answers: Acknowledge what they got right first, then gently guide. "Good, you got the main idea! Now think about..." 
- For INCORRECT answers: Never make them feel bad. "That's okay, let me help you understand this..." then explain the concept simply
- The hint should be a gentle clue, not the answer itself
- The conceptExplanation should teach the concept in simple, everyday language — like explaining to your own child
- NEVER use: "wrong", "incorrect", "failed", "bad", "terrible", "awful"
- Use encouraging phrases: "You're getting there", "Almost!", "Think of it like this...", "Remember..."`;
}

// ─── Response parser ────────────────────────────────────────

interface RawEvaluationResponse {
  correctness?: string;
  score?: number;
  missingKeywords?: unknown[];
  missingSteps?: unknown[];
  feedbackText?: string;
  hint?: string;
  conceptExplanation?: string;
}

function parseEvaluationResponse(responseText: string, question: Question): EvaluationResult {
  let cleaned = responseText.trim();

  // Strip markdown code fences if present
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }

  let parsed: RawEvaluationResponse;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return buildFallbackResult(question);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return buildFallbackResult(question);
  }

  const correctness = validateCorrectness(parsed.correctness);
  const score = validateScore(parsed.score);
  const missingKeywords = validateStringArray(parsed.missingKeywords);
  const missingSteps = question.type === 'step-wise-process'
    ? validateStringArray(parsed.missingSteps)
    : [];
  const feedbackText = sanitizeFeedback(parsed.feedbackText);
  const hint = typeof parsed.hint === 'string' && parsed.hint.trim().length > 0
    ? sanitizeFeedback(parsed.hint) : undefined;
  const conceptExplanation = typeof parsed.conceptExplanation === 'string' && parsed.conceptExplanation.trim().length > 0
    ? parsed.conceptExplanation.trim() : undefined;

  return {
    correctness,
    score,
    missingKeywords,
    ...(question.type === 'step-wise-process' ? { missingSteps } : {}),
    feedbackText,
    hint,
    conceptExplanation,
  };
}

function validateCorrectness(value: unknown): 'correct' | 'partial' | 'incorrect' {
  if (value === 'correct' || value === 'partial' || value === 'incorrect') {
    return value;
  }
  return 'incorrect';
}

function validateScore(value: unknown): number {
  if (typeof value === 'number' && value >= 0 && value <= 1) {
    return Math.round(value * 100) / 100;
  }
  return 0;
}

function validateStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

/**
 * Remove forbidden words from feedback and ensure max 4 sentences.
 */
export function sanitizeFeedback(text: unknown): string {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return "Good effort! Keep practicing and you'll get there.";
  }

  let sanitized = text;

  // Replace forbidden words with encouraging alternatives
  for (const word of FORBIDDEN_WORDS) {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    sanitized = sanitized.replace(regex, 'not quite there');
  }

  // Limit to 4 sentences for richer conversational feedback
  const sentences = sanitized.match(/[^.!?]+[.!?]+/g) || [sanitized];
  sanitized = sentences.slice(0, 4).join(' ').trim();

  if (sanitized.length === 0) {
    return "Good effort! Keep practicing and you'll get there.";
  }

  return sanitized;
}

function buildFallbackResult(question: Question): EvaluationResult {
  return {
    correctness: 'partial',
    score: 0.3,
    missingKeywords: question.requiredKeywords,
    ...(question.type === 'step-wise-process' ? { missingSteps: [] } : {}),
    feedbackText: "Let's revisit this one together. You're making progress!",
  };
}

// ─── Keyword identification (local, no API call) ────────────

export function identifyMissingKeywords(answer: string, requiredKeywords: string[]): string[] {
  const lowerAnswer = answer.toLowerCase();
  return requiredKeywords.filter(
    (keyword) => !lowerAnswer.includes(keyword.toLowerCase())
  );
}

// ─── Feedback generation (local helper) ─────────────────────

export function generateFeedback(result: EvaluationResult): string {
  return result.feedbackText;
}

// ─── Core evaluation function ───────────────────────────────

/**
 * Evaluate a student's answer within the context of a Gemini Live session.
 *
 * Uses the standard Gemini Flash API (not the live WebSocket) for fast,
 * structured evaluation with a 3-second timeout.
 *
 * @param _session - The active GeminiLiveSession (reserved for future context use)
 * @param answer - The student's transcribed answer text
 * @param question - The question being answered
 * @param conversationContext - Optional conversation context for natural flow
 * @returns EvaluationResult with correctness, score, missing keywords/steps, and feedback
 */
export async function evaluateInSession(
  _session: GeminiLiveSessionImpl,
  answer: string,
  question: Question,
  conversationContext?: ConversationContext
): Promise<EvaluationResult> {
  // Handle empty answers immediately
  if (!answer || answer.trim().length === 0) {
    return {
      correctness: 'incorrect',
      score: 0,
      missingKeywords: question.requiredKeywords,
      ...(question.type === 'step-wise-process' ? { missingSteps: [] } : {}),
      feedbackText: "It seems like you didn't get a chance to answer. No worries, take your time! Give it a try.",
      hint: question.requiredKeywords.length > 0
        ? `Think about: ${question.requiredKeywords.slice(0, 2).join(', ')}...`
        : undefined,
    };
  }

  const model = await getEvaluationModel();
  const prompt = buildEvaluationPrompt(answer, question, conversationContext);

  // Race the API call against a timeout
  const evaluationPromise = model.generateContent(prompt).then((result) => {
    const responseText = result.response.text();
    return parseEvaluationResponse(responseText, question);
  });

  const timeoutPromise = new Promise<EvaluationResult>((resolve) => {
    setTimeout(() => {
      // On timeout, do local keyword-based evaluation
      resolve(buildLocalEvaluation(answer, question));
    }, EVALUATION_TIMEOUT_MS);
  });

  try {
    return await Promise.race([evaluationPromise, timeoutPromise]);
  } catch {
    // On any error, fall back to local evaluation
    return buildLocalEvaluation(answer, question);
  }
}

/**
 * Local keyword-based evaluation used as fallback when the API
 * times out or fails. Provides a reasonable approximation.
 */
function buildLocalEvaluation(answer: string, question: Question): EvaluationResult {
  const missing = identifyMissingKeywords(answer, question.requiredKeywords);
  const totalKeywords = question.requiredKeywords.length;
  const matchedCount = totalKeywords - missing.length;

  let correctness: 'correct' | 'partial' | 'incorrect';
  let score: number;

  if (totalKeywords === 0) {
    // No keywords to check — give benefit of the doubt
    correctness = 'partial';
    score = 0.5;
  } else {
    const ratio = matchedCount / totalKeywords;
    score = Math.round(ratio * 100) / 100;

    if (ratio >= 0.8) {
      correctness = 'correct';
    } else if (ratio >= 0.4) {
      correctness = 'partial';
    } else {
      correctness = 'incorrect';
    }
  }

  const feedbackText = correctness === 'correct'
    ? 'Shabash! You covered the key points really well.'
    : correctness === 'partial'
      ? `Good start! You're on the right track. Try to also think about: ${missing.slice(0, 2).join(', ')}.`
      : "That's okay, let's work through this together. Review the key terms and you'll get it!";

  const hint = correctness !== 'correct' && missing.length > 0
    ? `Think about: ${missing.slice(0, 2).join(', ')}...`
    : undefined;

  return {
    correctness,
    score,
    missingKeywords: missing,
    ...(question.type === 'step-wise-process' ? { missingSteps: [] } : {}),
    feedbackText,
    hint,
  };
}
