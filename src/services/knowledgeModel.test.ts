import { describe, it, expect } from 'vitest';
import { StudentKnowledgeModel } from './knowledgeModel';
import type { AnswerResult, ConceptMastery, StudentProfile } from '@/types';

// ─── Helpers ────────────────────────────────────────────────

/** Build a model instance bypassing the private constructor for testing. */
function createModel(
  mastery: Map<string, ConceptMastery> = new Map(),
): StudentKnowledgeModel {
  const profile: StudentProfile = {
    name: 'Test Student',
    enrolledSubjects: ['math', 'science'],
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

function makeMastery(overrides: Partial<ConceptMastery> & { conceptId: string }): ConceptMastery {
  return {
    subjectId: '',
    chapterId: '',
    masteryLevel: 50,
    timesAsked: 1,
    timesCorrect: 1,
    weakKeywords: [],
    forgettingRate: 0,
    learningVelocity: 0,
    lastReviewed: new Date('2025-06-01T10:00:00Z'),
    nextReviewDue: new Date('2025-06-02T10:00:00Z'),
    ...overrides,
  };
}

function makeAnswer(overrides: Partial<AnswerResult> = {}): AnswerResult {
  return {
    correctness: 'correct',
    score: 0.8,
    missingKeywords: [],
    timestamp: new Date('2025-06-01T12:00:00Z'),
    ...overrides,
  };
}

// ─── EWMA Calculation Tests (Req 3.3) ──────────────────────

describe('StudentKnowledgeModel – EWMA Mastery Update', () => {
  it('seeds mastery from score on first encounter', () => {
    const model = createModel();
    model.updateMastery('c1', makeAnswer({ score: 0.7 }));

    const entry = model.conceptMastery.get('c1')!;
    // First encounter: mastery = score * 100 = 70
    expect(entry.masteryLevel).toBe(70);
    expect(entry.timesAsked).toBe(1);
  });

  it('applies EWMA formula on subsequent updates', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 60 }));
    const model = createModel(mastery);

    // newMastery = 0.3 * (0.9 * 100) + 0.7 * 60 = 27 + 42 = 69
    model.updateMastery('c1', makeAnswer({ score: 0.9 }));
    expect(model.conceptMastery.get('c1')!.masteryLevel).toBeCloseTo(69, 5);
  });

  it('applies EWMA correctly with score=0 (incorrect answer)', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 80 }));
    const model = createModel(mastery);

    // newMastery = 0.3 * (0 * 100) + 0.7 * 80 = 0 + 56 = 56
    model.updateMastery('c1', makeAnswer({ correctness: 'incorrect', score: 0 }));
    expect(model.conceptMastery.get('c1')!.masteryLevel).toBeCloseTo(56, 5);
  });

  it('applies EWMA correctly with score=1 (perfect answer)', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 40 }));
    const model = createModel(mastery);

    // newMastery = 0.3 * (1.0 * 100) + 0.7 * 40 = 30 + 28 = 58
    model.updateMastery('c1', makeAnswer({ score: 1.0 }));
    expect(model.conceptMastery.get('c1')!.masteryLevel).toBeCloseTo(58, 5);
  });

  it('clamps mastery to [0, 100] range', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 0 }));
    const model = createModel(mastery);

    // With score=0: newMastery = 0.3*0 + 0.7*0 = 0 (stays at 0)
    model.updateMastery('c1', makeAnswer({ score: 0 }));
    expect(model.conceptMastery.get('c1')!.masteryLevel).toBe(0);
  });

  it('increments timesAsked and timesCorrect appropriately', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', timesAsked: 5, timesCorrect: 3 }));
    const model = createModel(mastery);

    model.updateMastery('c1', makeAnswer({ correctness: 'correct' }));
    expect(model.conceptMastery.get('c1')!.timesAsked).toBe(6);
    expect(model.conceptMastery.get('c1')!.timesCorrect).toBe(4);

    model.updateMastery('c1', makeAnswer({ correctness: 'incorrect', score: 0.2 }));
    expect(model.conceptMastery.get('c1')!.timesAsked).toBe(7);
    expect(model.conceptMastery.get('c1')!.timesCorrect).toBe(4); // unchanged
  });
});


// ─── Weak Concept Filtering Tests (Req 3.2) ────────────────

describe('StudentKnowledgeModel – getWeakConcepts', () => {
  it('returns empty array when no concepts exist', () => {
    const model = createModel();
    expect(model.getWeakConcepts(50)).toEqual([]);
  });

  it('returns concepts below threshold', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 30 }));
    mastery.set('c2', makeMastery({ conceptId: 'c2', masteryLevel: 70 }));
    mastery.set('c3', makeMastery({ conceptId: 'c3', masteryLevel: 49 }));
    const model = createModel(mastery);

    const weak = model.getWeakConcepts(50);
    const ids = weak.map((c) => c.conceptId).sort();
    expect(ids).toEqual(['c1', 'c3']);
  });

  it('returns all concepts when threshold is 100', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 99 }));
    mastery.set('c2', makeMastery({ conceptId: 'c2', masteryLevel: 50 }));
    const model = createModel(mastery);

    expect(model.getWeakConcepts(100)).toHaveLength(2);
  });

  it('returns no concepts when threshold is 0', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 0 }));
    const model = createModel(mastery);

    // masteryLevel 0 is NOT < 0, so nothing returned
    expect(model.getWeakConcepts(0)).toHaveLength(0);
  });

  it('excludes concepts exactly at threshold', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 50 }));
    const model = createModel(mastery);

    // 50 is NOT < 50
    expect(model.getWeakConcepts(50)).toHaveLength(0);
  });
});

// ─── Readiness Level Tests (Req 3.6) ───────────────────────

describe('StudentKnowledgeModel – getReadinessLevel', () => {
  it('returns 0 when no concepts exist (overall)', () => {
    const model = createModel();
    expect(model.getReadinessLevel('overall')).toBe(0);
  });

  it('computes overall readiness as average of all mastery levels', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', masteryLevel: 40 }));
    mastery.set('c2', makeMastery({ conceptId: 'c2', masteryLevel: 80 }));
    mastery.set('c3', makeMastery({ conceptId: 'c3', masteryLevel: 60 }));
    const model = createModel(mastery);

    // (40 + 80 + 60) / 3 = 60
    expect(model.getReadinessLevel('overall')).toBeCloseTo(60, 5);
  });

  it('computes subject-scoped readiness', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', subjectId: 'math', masteryLevel: 90 }));
    mastery.set('c2', makeMastery({ conceptId: 'c2', subjectId: 'math', masteryLevel: 70 }));
    mastery.set('c3', makeMastery({ conceptId: 'c3', subjectId: 'science', masteryLevel: 30 }));
    const model = createModel(mastery);

    // math: (90 + 70) / 2 = 80
    expect(model.getReadinessLevel('subject', 'math')).toBeCloseTo(80, 5);
    // science: 30 / 1 = 30
    expect(model.getReadinessLevel('subject', 'science')).toBeCloseTo(30, 5);
  });

  it('computes chapter-scoped readiness', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', chapterId: 'ch1', masteryLevel: 100 }));
    mastery.set('c2', makeMastery({ conceptId: 'c2', chapterId: 'ch1', masteryLevel: 50 }));
    mastery.set('c3', makeMastery({ conceptId: 'c3', chapterId: 'ch2', masteryLevel: 20 }));
    const model = createModel(mastery);

    // ch1: (100 + 50) / 2 = 75
    expect(model.getReadinessLevel('chapter', 'ch1')).toBeCloseTo(75, 5);
    // ch2: 20 / 1 = 20
    expect(model.getReadinessLevel('chapter', 'ch2')).toBeCloseTo(20, 5);
  });

  it('returns 0 for a subject/chapter with no matching concepts', () => {
    const mastery = new Map<string, ConceptMastery>();
    mastery.set('c1', makeMastery({ conceptId: 'c1', subjectId: 'math' }));
    const model = createModel(mastery);

    expect(model.getReadinessLevel('subject', 'history')).toBe(0);
    expect(model.getReadinessLevel('chapter', 'nonexistent')).toBe(0);
  });
});

// ─── Forgetting Rate Tests (Req 3.4) ───────────────────────

describe('StudentKnowledgeModel – computeForgettingRate', () => {
  it('returns 0 for unknown concept', () => {
    const model = createModel();
    expect(model.computeForgettingRate('unknown')).toBe(0);
  });

  it('returns 0 when no incorrect answer has followed a correct one', () => {
    const model = createModel();
    model.updateMastery('c1', makeAnswer({ correctness: 'correct', score: 0.9 }));
    expect(model.computeForgettingRate('c1')).toBe(0);
  });

  it('computes forgetting rate as 1/(hours+1) after correct→incorrect', () => {
    const model = createModel();
    const base = new Date('2025-06-01T10:00:00Z');

    model.updateMastery('c1', makeAnswer({
      correctness: 'correct',
      score: 0.9,
      timestamp: base,
    }));

    // 2 hours later, incorrect answer
    model.updateMastery('c1', makeAnswer({
      correctness: 'incorrect',
      score: 0.1,
      missingKeywords: ['kw1'],
      timestamp: new Date(base.getTime() + 2 * 60 * 60 * 1000),
    }));

    // forgettingRate = 1 / (2 + 1) = 1/3
    expect(model.computeForgettingRate('c1')).toBeCloseTo(1 / 3, 5);
  });
});

// ─── Learning Velocity Tests (Req 3.5) ─────────────────────

describe('StudentKnowledgeModel – getLearningVelocity', () => {
  it('returns 0 for unknown concept', () => {
    const model = createModel();
    expect(model.getLearningVelocity('unknown')).toBe(0);
  });

  it('returns 0 for first encounter (no prior data)', () => {
    const model = createModel();
    model.updateMastery('c1', makeAnswer({ score: 0.5 }));
    expect(model.getLearningVelocity('c1')).toBe(0);
  });
});
