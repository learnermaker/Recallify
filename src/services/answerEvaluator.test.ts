import { describe, it, expect, vi } from 'vitest';
import {
  sanitizeFeedback,
  identifyMissingKeywords,
  generateFeedback,
  evaluateInSession,
} from './answerEvaluator';
import type { EvaluationResult, Question } from '@/types';
import type { GeminiLiveSessionImpl } from './geminiLive';

// ─── Helpers ────────────────────────────────────────────────

const FORBIDDEN_WORDS = ['wrong', 'incorrect', 'failed', 'bad', 'poor'];

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q-1',
    text: 'Define photosynthesis.',
    type: 'short-answer-definition',
    expectedAnswer: 'Photosynthesis is the process by which green plants make food using sunlight.',
    requiredKeywords: ['photosynthesis', 'sunlight', 'green plants', 'food'],
    difficulty: 'easy',
    marksWeight: 2,
    sourceChapterId: 'ch-bio-1',
    sourcePageRef: 'page-3',
    linkedConcepts: ['photosynthesis'],
    ...overrides,
  };
}

function makeStepWiseQuestion(overrides: Partial<Question> = {}): Question {
  return makeQuestion({
    id: 'q-step-1',
    text: 'Describe the steps of cell division.',
    type: 'step-wise-process',
    expectedAnswer: 'Step 1: Prophase. Step 2: Metaphase. Step 3: Anaphase. Step 4: Telophase.',
    requiredKeywords: ['prophase', 'metaphase', 'anaphase', 'telophase'],
    ...overrides,
  });
}

function makeMockSession(): GeminiLiveSessionImpl {
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    sendAudioChunk: vi.fn(),
    onAudioResponse: vi.fn(),
    onTranscript: vi.fn(),
    setSystemInstruction: vi.fn(),
    isConnected: vi.fn().mockReturnValue(true),
  } as unknown as GeminiLiveSessionImpl;
}

// ─── sanitizeFeedback ───────────────────────────────────────

describe('sanitizeFeedback', () => {
  it('returns default feedback for empty string', () => {
    const result = sanitizeFeedback('');
    expect(result).toBeTruthy();
    expect(typeof result).toBe('string');
  });

  it('returns default feedback for non-string input', () => {
    const result = sanitizeFeedback(undefined);
    expect(result).toBeTruthy();
  });

  it('strips forbidden words from feedback text', () => {
    const input = 'That was wrong and incorrect. You failed this one.';
    const result = sanitizeFeedback(input);
    for (const word of FORBIDDEN_WORDS) {
      expect(result.toLowerCase()).not.toContain(word);
    }
  });

  it('limits feedback to at most 4 sentences', () => {
    const input = 'First sentence. Second sentence. Third sentence. Fourth sentence. Fifth sentence.';
    const result = sanitizeFeedback(input);
    const sentenceCount = (result.match(/[.!?]+/g) || []).length;
    expect(sentenceCount).toBeLessThanOrEqual(4);
  });

  it('preserves clean encouraging feedback', () => {
    const input = 'Great job! Keep it up.';
    const result = sanitizeFeedback(input);
    expect(result).toContain('Great job!');
    expect(result).toContain('Keep it up.');
  });
});

// ─── identifyMissingKeywords ────────────────────────────────

describe('identifyMissingKeywords', () => {
  it('returns all keywords when answer is empty', () => {
    const missing = identifyMissingKeywords('', ['photosynthesis', 'sunlight']);
    expect(missing).toEqual(['photosynthesis', 'sunlight']);
  });

  it('returns empty array when all keywords are present', () => {
    const answer = 'Photosynthesis uses sunlight to make food in green plants.';
    const missing = identifyMissingKeywords(answer, ['photosynthesis', 'sunlight', 'green plants']);
    expect(missing).toEqual([]);
  });

  it('identifies only the missing keywords', () => {
    const answer = 'Photosynthesis is a process.';
    const missing = identifyMissingKeywords(answer, ['photosynthesis', 'sunlight', 'food']);
    expect(missing).toEqual(['sunlight', 'food']);
  });

  it('performs case-insensitive matching', () => {
    const missing = identifyMissingKeywords('PHOTOSYNTHESIS', ['photosynthesis']);
    expect(missing).toEqual([]);
  });
});

// ─── generateFeedback ───────────────────────────────────────

describe('generateFeedback', () => {
  it('returns the feedbackText from the evaluation result', () => {
    const result: EvaluationResult = {
      correctness: 'correct',
      score: 1.0,
      missingKeywords: [],
      feedbackText: 'Well done!',
    };
    expect(generateFeedback(result)).toBe('Well done!');
  });
});

// ─── evaluateInSession (with mocked Gemini API) ─────────────

// Mock the Gemini API module so evaluateInSession uses our controlled responses
vi.mock('@google/generative-ai', () => {
  const mockGenerateContent = vi.fn();
  return {
    GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
      getGenerativeModel: vi.fn().mockReturnValue({
        generateContent: mockGenerateContent,
      }),
    })),
    __mockGenerateContent: mockGenerateContent,
  };
});

// Mock the API key retrieval
vi.mock('./geminiExtractor', () => ({
  getGeminiApiKey: vi.fn().mockResolvedValue('test-api-key'),
}));

// Access the mock for controlling responses
async function getMockGenerateContent() {
  const mod = await import('@google/generative-ai');
  return (mod as unknown as { __mockGenerateContent: ReturnType<typeof vi.fn> }).__mockGenerateContent;
}

describe('evaluateInSession', () => {
  describe('evaluation result structure', () => {
    it('returns a valid EvaluationResult with all required fields', async () => {
      const mockFn = await getMockGenerateContent();
      mockFn.mockResolvedValueOnce({
        response: {
          text: () => JSON.stringify({
            correctness: 'correct',
            score: 0.9,
            missingKeywords: [],
            missingSteps: [],
            feedbackText: 'Great answer! You covered all the key points.',
          }),
        },
      });

      const session = makeMockSession();
      const question = makeQuestion();
      const result = await evaluateInSession(session, 'Photosynthesis uses sunlight in green plants to make food.', question);

      // Validate all required fields exist
      expect(result).toHaveProperty('correctness');
      expect(result).toHaveProperty('score');
      expect(result).toHaveProperty('missingKeywords');
      expect(result).toHaveProperty('feedbackText');
    });

    it('score is between 0.0 and 1.0', async () => {
      const mockFn = await getMockGenerateContent();
      mockFn.mockResolvedValueOnce({
        response: {
          text: () => JSON.stringify({
            correctness: 'partial',
            score: 0.65,
            missingKeywords: ['sunlight'],
            missingSteps: [],
            feedbackText: 'Good start! Try to also mention sunlight.',
          }),
        },
      });

      const session = makeMockSession();
      const result = await evaluateInSession(session, 'Photosynthesis is a process in green plants.', makeQuestion());

      expect(result.score).toBeGreaterThanOrEqual(0.0);
      expect(result.score).toBeLessThanOrEqual(1.0);
    });

    it('correctness is one of correct, partial, or incorrect', async () => {
      const mockFn = await getMockGenerateContent();
      mockFn.mockResolvedValueOnce({
        response: {
          text: () => JSON.stringify({
            correctness: 'partial',
            score: 0.5,
            missingKeywords: ['food'],
            missingSteps: [],
            feedbackText: 'Almost there!',
          }),
        },
      });

      const session = makeMockSession();
      const result = await evaluateInSession(session, 'Some answer', makeQuestion());

      expect(['correct', 'partial', 'incorrect']).toContain(result.correctness);
    });
  });

  describe('feedback text does not contain forbidden words', () => {
    it('feedbackText never contains "wrong", "incorrect", "failed", "bad"', async () => {
      const mockFn = await getMockGenerateContent();
      // Simulate the API returning forbidden words — sanitizeFeedback should strip them
      mockFn.mockResolvedValueOnce({
        response: {
          text: () => JSON.stringify({
            correctness: 'incorrect',
            score: 0.1,
            missingKeywords: ['photosynthesis'],
            missingSteps: [],
            feedbackText: 'That was wrong and you failed. Bad attempt.',
          }),
        },
      });

      const session = makeMockSession();
      const result = await evaluateInSession(session, 'I do not know', makeQuestion());

      // The implementation sanitizes these exact words via word-boundary regex
      const sanitizedWords = ['wrong', 'incorrect', 'failed', 'bad', 'terrible', 'awful'];
      for (const word of sanitizedWords) {
        // Check as whole word (matching the implementation's \b regex)
        const wholeWordRegex = new RegExp(`\\b${word}\\b`, 'i');
        expect(result.feedbackText).not.toMatch(wholeWordRegex);
      }
    });

    it('feedback for empty answer does not contain forbidden words', async () => {
      const session = makeMockSession();
      const result = await evaluateInSession(session, '', makeQuestion());

      for (const word of FORBIDDEN_WORDS) {
        expect(result.feedbackText.toLowerCase()).not.toContain(word);
      }
    });
  });

  describe('step-wise question evaluation', () => {
    it('includes missingSteps in result for step-wise questions', async () => {
      const mockFn = await getMockGenerateContent();
      mockFn.mockResolvedValueOnce({
        response: {
          text: () => JSON.stringify({
            correctness: 'partial',
            score: 0.5,
            missingKeywords: ['anaphase', 'telophase'],
            missingSteps: ['Anaphase', 'Telophase'],
            feedbackText: 'Good start! You covered the first two phases well.',
          }),
        },
      });

      const session = makeMockSession();
      const question = makeStepWiseQuestion();
      const result = await evaluateInSession(session, 'Prophase then metaphase.', question);

      expect(result).toHaveProperty('missingSteps');
      expect(Array.isArray(result.missingSteps)).toBe(true);
      expect(result.missingSteps!.length).toBeGreaterThan(0);
    });

    it('non-step-wise questions do not include missingSteps', async () => {
      const mockFn = await getMockGenerateContent();
      mockFn.mockResolvedValueOnce({
        response: {
          text: () => JSON.stringify({
            correctness: 'correct',
            score: 1.0,
            missingKeywords: [],
            missingSteps: [],
            feedbackText: 'Perfect!',
          }),
        },
      });

      const session = makeMockSession();
      const question = makeQuestion({ type: 'short-answer-definition' });
      const result = await evaluateInSession(session, 'Full correct answer', question);

      // For non-step-wise, missingSteps should be absent or empty
      expect(result.missingSteps ?? []).toEqual([]);
    });
  });

  describe('fallback behavior', () => {
    it('returns valid result when API returns malformed JSON', async () => {
      const mockFn = await getMockGenerateContent();
      mockFn.mockResolvedValueOnce({
        response: { text: () => 'not valid json at all' },
      });

      const session = makeMockSession();
      const result = await evaluateInSession(session, 'Some answer', makeQuestion());

      // Should fall back gracefully
      expect(result).toHaveProperty('correctness');
      expect(result).toHaveProperty('score');
      expect(result.score).toBeGreaterThanOrEqual(0.0);
      expect(result.score).toBeLessThanOrEqual(1.0);
      expect(['correct', 'partial', 'incorrect']).toContain(result.correctness);
      expect(result.feedbackText).toBeTruthy();
    });

    it('returns valid result when API call throws', async () => {
      const mockFn = await getMockGenerateContent();
      mockFn.mockRejectedValueOnce(new Error('Network error'));

      const session = makeMockSession();
      const result = await evaluateInSession(session, 'Photosynthesis uses sunlight.', makeQuestion());

      expect(result).toHaveProperty('correctness');
      expect(result.score).toBeGreaterThanOrEqual(0.0);
      expect(result.score).toBeLessThanOrEqual(1.0);
      expect(result.feedbackText).toBeTruthy();
    });
  });
});
