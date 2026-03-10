import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { StudentKnowledgeModel } from './knowledgeModel';
import type { AnswerResult, ConceptMastery, StudentProfile } from '@/types';

// ─── Helpers ────────────────────────────────────────────────

/** Build a model instance bypassing the private constructor for testing. */
function createModel(
  mastery: Map<string, ConceptMastery> = new Map(),
): StudentKnowledgeModel {
  const profile: StudentProfile = {
    name: 'Test Student',
    enrolledSubjects: ['math'],
    overallReadiness: 0,
    lastActiveSession: '',
    lastActiveChapter: '',
  };

  // Access private constructor via cast
  return new (StudentKnowledgeModel as unknown as {
    new (
      studentId: string,
      profile: StudentProfile,
      mastery: Map<string, ConceptMastery>,
    ): StudentKnowledgeModel;
  })('student-1', profile, mastery);
}

// ─── Arbitraries ────────────────────────────────────────────

const correctnessArb = fc.constantFrom<AnswerResult['correctness']>(
  'correct',
  'partial',
  'incorrect',
);

const answerResultArb: fc.Arbitrary<AnswerResult> = fc.record({
  correctness: correctnessArb,
  score: fc.double({ min: 0, max: 1, noNaN: true }),
  missingKeywords: fc.array(fc.string({ minLength: 1, maxLength: 10 }), {
    minLength: 0,
    maxLength: 5,
  }),
  timestamp: fc.date({
    min: new Date('2025-01-01'),
    max: new Date('2026-12-31'),
  }),
});

/** Generate a sequence of answer results with non-decreasing timestamps. */
const answerSequenceArb = fc
  .array(answerResultArb, { minLength: 1, maxLength: 50 })
  .map((results) => {
    // Sort by timestamp so updates happen in chronological order
    return results.sort(
      (a, b) => a.timestamp.getTime() - b.timestamp.getTime(),
    );
  });

// ─── Property Tests ─────────────────────────────────────────

describe('StudentKnowledgeModel – Property Tests', () => {
  /**
   * Property 1: Mastery level stays within [0, 100] after any sequence of updates.
   *
   * **Validates: Requirements 3.2, 3.3**
   *
   * The EWMA formula with alpha=0.3 and score in [0,1] should always
   * produce a mastery level clamped to [0, 100]. This property verifies
   * the invariant holds for arbitrary sequences of answer results
   * applied to the same concept.
   */
  it('mastery level stays within [0, 100] after any sequence of updates', () => {
    fc.assert(
      fc.property(answerSequenceArb, (answers) => {
        const model = createModel();
        const conceptId = 'concept-1';

        for (const answer of answers) {
          model.updateMastery(conceptId, answer);

          const entry = model.conceptMastery.get(conceptId)!;
          expect(entry.masteryLevel).toBeGreaterThanOrEqual(0);
          expect(entry.masteryLevel).toBeLessThanOrEqual(100);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('StudentKnowledgeModel – Forgetting Rate Property Tests', () => {
  /**
   * Property 2: Forgetting rate is non-negative and increases when time
   * between correct and incorrect answers decreases.
   *
   * **Validates: Requirements 3.4**
   *
   * The forgetting rate formula is 1 / (hoursSinceLastReview + 1).
   * This property verifies:
   *   (a) The rate is always >= 0 after any update sequence.
   *   (b) Given two scenarios with the same concept where an incorrect
   *       answer follows a correct one, the scenario with a shorter
   *       time gap produces a higher (or equal) forgetting rate.
   */
  it('forgetting rate is always non-negative after any sequence of updates', () => {
    fc.assert(
      fc.property(answerSequenceArb, (answers) => {
        const model = createModel();
        const conceptId = 'concept-fr-1';

        for (const answer of answers) {
          model.updateMastery(conceptId, answer);
          const rate = model.computeForgettingRate(conceptId);
          expect(rate).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('forgetting rate increases when time between correct and incorrect answers decreases', () => {
    fc.assert(
      fc.property(
        // Base timestamp as integer millis to avoid NaN date edge cases
        fc.integer({
          min: new Date('2025-01-01').getTime(),
          max: new Date('2025-06-01').getTime(),
        }),
        // Two distinct positive hour gaps (time until incorrect answer)
        fc.double({ min: 0.1, max: 500, noNaN: true }),
        fc.double({ min: 0.1, max: 500, noNaN: true }),
        // Score for the correct answer
        fc.double({ min: 0.5, max: 1.0, noNaN: true }),
        (baseTimeMs, gapHoursA, gapHoursB, correctScore) => {
          // Ensure the two gaps are different so we can compare
          fc.pre(Math.abs(gapHoursA - gapHoursB) > 0.01);

          const baseTime = new Date(baseTimeMs);
          const smallerGap = Math.min(gapHoursA, gapHoursB);
          const largerGap = Math.max(gapHoursA, gapHoursB);

          const correctAnswer: AnswerResult = {
            correctness: 'correct',
            score: correctScore,
            missingKeywords: [],
            timestamp: baseTime,
          };

          // Scenario A: shorter gap → should produce higher forgetting rate
          const modelA = createModel();
          modelA.updateMastery('concept-a', correctAnswer);
          modelA.updateMastery('concept-a', {
            correctness: 'incorrect',
            score: 0,
            missingKeywords: ['kw1'],
            timestamp: new Date(
              baseTime.getTime() + smallerGap * 60 * 60 * 1000,
            ),
          });
          const rateA = modelA.computeForgettingRate('concept-a');

          // Scenario B: longer gap → should produce lower forgetting rate
          const modelB = createModel();
          modelB.updateMastery('concept-b', correctAnswer);
          modelB.updateMastery('concept-b', {
            correctness: 'incorrect',
            score: 0,
            missingKeywords: ['kw1'],
            timestamp: new Date(
              baseTime.getTime() + largerGap * 60 * 60 * 1000,
            ),
          });
          const rateB = modelB.computeForgettingRate('concept-b');

          // Both rates must be non-negative
          expect(rateA).toBeGreaterThanOrEqual(0);
          expect(rateB).toBeGreaterThanOrEqual(0);

          // Shorter gap → higher forgetting rate
          expect(rateA).toBeGreaterThan(rateB);
        },
      ),
      { numRuns: 200 },
    );
  });
});
