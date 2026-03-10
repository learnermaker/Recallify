import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import type {
  AnswerResult,
  ConceptMastery,
  StudentProfile,
  QuestionDoc,
  QuestionType,
} from '@/types';
import { StudentKnowledgeModel } from '@/services/knowledgeModel';

// ─── Mock Firestore questions module ────────────────────────

let mockQuestionDocs: QuestionDoc[] = [];

vi.mock('@/services/firestore', () => ({
  questions: {
    getAll: vi.fn(async () => mockQuestionDocs),
  },
}));

// Import AFTER mock is set up
const { RevisionScheduler } = await import('./revisionScheduler');

// ─── Helpers ────────────────────────────────────────────────

function createModel(
  mastery: Map<string, ConceptMastery>,
): StudentKnowledgeModel {
  const profile: StudentProfile = {
    name: 'Test Student',
    enrolledSubjects: ['math'],
    overallReadiness: 0,
    lastActiveSession: '',
    lastActiveChapter: '',
  };
  return new (StudentKnowledgeModel as unknown as {
    new (
      studentId: string,
      profile: StudentProfile,
      mastery: Map<string, ConceptMastery>,
    ): StudentKnowledgeModel;
  })('student-1', profile, mastery);
}

const QUESTION_TYPES: QuestionType[] = [
  'short-answer-definition',
  'keyword-recall',
  'step-wise-process',
  'mcq',
  'fill-in-blank',
  'long-answer',
];

function makeQuestionDoc(
  id: string,
  linkedConcepts: string[],
  type?: QuestionType,
): QuestionDoc {
  return {
    id,
    chapterId: 'ch-1',
    moduleId: 'mod-1',
    subjectId: 'sub-1',
    text: `Question ${id}`,
    type: type ?? QUESTION_TYPES[Math.floor(Math.random() * QUESTION_TYPES.length)],
    expectedAnswer: 'answer',
    requiredKeywords: ['kw'],
    difficulty: 'medium',
    marksWeight: 2,
    sourcePageRef: 'p1',
    linkedConcepts,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makeMastery(
  conceptId: string,
  masteryLevel: number,
  nextReviewDue: Date,
): ConceptMastery {
  return {
    conceptId,
    subjectId: 'sub-1',
    chapterId: 'ch-1',
    masteryLevel,
    timesAsked: 5,
    timesCorrect: 3,
    weakKeywords: [],
    forgettingRate: 0.1,
    learningVelocity: 0.5,
    lastReviewed: new Date('2025-01-01'),
    nextReviewDue,
  };
}

/**
 * Classify a concept the same way the scheduler does internally.
 */
function classifyConcept(
  mastery: ConceptMastery,
): 'weak' | 'due-for-review' | 'medium' | 'mastered' {
  if (mastery.nextReviewDue <= new Date()) return 'due-for-review';
  if (mastery.masteryLevel < 50) return 'weak';
  if (mastery.masteryLevel < 80) return 'medium';
  return 'mastered';
}

// ─── Arbitraries ────────────────────────────────────────────

/**
 * Generate a concept distribution with guaranteed minimum counts per category.
 * Each concept gets a mastery level and a nextReviewDue date that determines
 * its classification (weak / due-for-review / medium / mastered).
 */
const conceptDistributionArb = fc
  .record({
    // Number of concepts per category (ensure enough for question generation)
    weakCount: fc.integer({ min: 3, max: 8 }),
    dueCount: fc.integer({ min: 3, max: 8 }),
    mediumCount: fc.integer({ min: 2, max: 6 }),
    masteredCount: fc.integer({ min: 2, max: 6 }),
    // Mastery levels within valid ranges
    weakMasteries: fc.array(
      fc.integer({ min: 0, max: 49 }),
      { minLength: 8, maxLength: 8 },
    ),
    mediumMasteries: fc.array(
      fc.integer({ min: 50, max: 79 }),
      { minLength: 6, maxLength: 6 },
    ),
    masteredMasteries: fc.array(
      fc.integer({ min: 80, max: 100 }),
      { minLength: 6, maxLength: 6 },
    ),
    // Questions per concept (ensure enough questions available)
    questionsPerConcept: fc.integer({ min: 2, max: 4 }),
  })
  .map((params) => {
    const now = new Date();
    const futureDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 1 week ahead
    const pastDate = new Date(now.getTime() - 24 * 60 * 60 * 1000); // 1 day ago

    const masteryMap = new Map<string, ConceptMastery>();
    const questionDocs: QuestionDoc[] = [];
    let conceptIdx = 0;
    let questionIdx = 0;

    // Create weak concepts (mastery < 50, future review date so not classified as due)
    for (let i = 0; i < params.weakCount; i++) {
      const cId = `concept-${conceptIdx++}`;
      masteryMap.set(
        cId,
        makeMastery(cId, params.weakMasteries[i % params.weakMasteries.length], futureDate),
      );
      for (let q = 0; q < params.questionsPerConcept; q++) {
        questionDocs.push(
          makeQuestionDoc(
            `q-${questionIdx++}`,
            [cId],
            QUESTION_TYPES[questionIdx % QUESTION_TYPES.length],
          ),
        );
      }
    }

    // Create due-for-review concepts (any mastery, past review date)
    for (let i = 0; i < params.dueCount; i++) {
      const cId = `concept-${conceptIdx++}`;
      // Use medium-range mastery so classification is driven by the due date
      masteryMap.set(cId, makeMastery(cId, 60, pastDate));
      for (let q = 0; q < params.questionsPerConcept; q++) {
        questionDocs.push(
          makeQuestionDoc(
            `q-${questionIdx++}`,
            [cId],
            QUESTION_TYPES[questionIdx % QUESTION_TYPES.length],
          ),
        );
      }
    }

    // Create medium concepts (50-79 mastery, future review)
    for (let i = 0; i < params.mediumCount; i++) {
      const cId = `concept-${conceptIdx++}`;
      masteryMap.set(
        cId,
        makeMastery(cId, params.mediumMasteries[i % params.mediumMasteries.length], futureDate),
      );
      for (let q = 0; q < params.questionsPerConcept; q++) {
        questionDocs.push(
          makeQuestionDoc(
            `q-${questionIdx++}`,
            [cId],
            QUESTION_TYPES[questionIdx % QUESTION_TYPES.length],
          ),
        );
      }
    }

    // Create mastered concepts (>=80 mastery, future review)
    for (let i = 0; i < params.masteredCount; i++) {
      const cId = `concept-${conceptIdx++}`;
      masteryMap.set(
        cId,
        makeMastery(cId, params.masteredMasteries[i % params.masteredMasteries.length], futureDate),
      );
      for (let q = 0; q < params.questionsPerConcept; q++) {
        questionDocs.push(
          makeQuestionDoc(
            `q-${questionIdx++}`,
            [cId],
            QUESTION_TYPES[questionIdx % QUESTION_TYPES.length],
          ),
        );
      }
    }

    return { masteryMap, questionDocs };
  });

// ─── Property Tests ─────────────────────────────────────────

describe('RevisionScheduler – Property Tests', () => {
  beforeEach(() => {
    mockQuestionDocs = [];
  });

  /**
   * Property 3: Selected question set always contains ≥60% weak/due-for-review
   * concepts and ≤20% mastered concepts.
   *
   * **Validates: Requirements 4.3**
   *
   * The revision scheduler must prioritize weak and due-for-review concepts,
   * ensuring at least 60% of selected questions come from those categories,
   * while limiting mastered concept questions to at most 20%. This property
   * verifies the distribution holds across randomly generated student models
   * with varying concept mastery distributions.
   */
  it('selected questions contain ≥60% weak/due-for-review and ≤20% mastered concepts', async () => {
    await fc.assert(
      fc.asyncProperty(conceptDistributionArb, async ({ masteryMap, questionDocs }) => {
        // Set up mock
        mockQuestionDocs = questionDocs;

        const model = createModel(masteryMap);
        const selected = await RevisionScheduler.selectQuestions(model);

        // Must select between 8-12 questions
        expect(selected.length).toBeGreaterThanOrEqual(8);
        expect(selected.length).toBeLessThanOrEqual(12);

        // Classify each selected question by its linked concepts.
        // A question is "weak/due" if any of its linked concepts are weak or due-for-review.
        // A question is "mastered" only if all of its linked concepts are mastered.
        let weakOrDueCount = 0;
        let masteredCount = 0;

        for (const question of selected) {
          const classifications = question.linkedConcepts
            .map((cId) => masteryMap.get(cId))
            .filter((m): m is ConceptMastery => m !== undefined)
            .map(classifyConcept);

          const hasWeakOrDue = classifications.some(
            (c) => c === 'weak' || c === 'due-for-review',
          );
          const allMastered =
            classifications.length > 0 &&
            classifications.every((c) => c === 'mastered');

          if (hasWeakOrDue) weakOrDueCount++;
          else if (allMastered) masteredCount++;
        }

        const total = selected.length;
        const weakOrDueRatio = weakOrDueCount / total;
        const masteredRatio = masteredCount / total;

        expect(weakOrDueRatio).toBeGreaterThanOrEqual(0.6);
        expect(masteredRatio).toBeLessThanOrEqual(0.2);
      }),
      { numRuns: 100 },
    );
  });
});

// ─── Property 4 Arbitraries ─────────────────────────────────

/**
 * Arbitrary for a mastery level in the valid [0, 100] range.
 */
const masteryLevelArb = fc.integer({ min: 0, max: 100 });

/**
 * Arbitrary for a timestamp used in AnswerResult.
 * Uses integer milliseconds to guarantee valid Date objects.
 */
const timestampArb = fc
  .integer({
    min: new Date('2024-01-01').getTime(),
    max: new Date('2026-12-31').getTime(),
  })
  .map((ms) => new Date(ms));

// ─── Property 4 Test ────────────────────────────────────────

describe('RevisionScheduler – Property 4: Review Scheduling', () => {
  /**
   * Property 4: Correct answers always produce a longer next-review interval
   * than incorrect answers for the same concept.
   *
   * **Validates: Requirements 4.4, 4.5**
   *
   * For any concept at any mastery level, a correct answer should schedule
   * the next review further into the future than an incorrect answer given
   * the same timestamp. This ensures the spaced repetition algorithm always
   * rewards correct recall with a longer interval.
   */
  it('correct answers always produce a longer next-review interval than incorrect answers', () => {
    fc.assert(
      fc.property(
        masteryLevelArb,
        timestampArb,
        fc.string({ minLength: 1, maxLength: 10 }),
        (masteryLevel, timestamp, conceptId) => {
          const correctResult: AnswerResult = {
            correctness: 'correct',
            score: 1.0,
            missingKeywords: [],
            timestamp,
          };

          const incorrectResult: AnswerResult = {
            correctness: 'incorrect',
            score: 0.0,
            missingKeywords: ['kw1'],
            timestamp,
          };

          const correctDate = RevisionScheduler.scheduleNextReview(
            conceptId,
            correctResult,
            masteryLevel,
          );

          const incorrectDate = RevisionScheduler.scheduleNextReview(
            conceptId,
            incorrectResult,
            masteryLevel,
          );

          // Correct answer must always schedule further out than incorrect
          expect(correctDate.getTime()).toBeGreaterThan(incorrectDate.getTime());
        },
      ),
      { numRuns: 200 },
    );
  });
});

