import { describe, it, expect, vi, beforeEach } from 'vitest';
import type {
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
  mastery: Map<string, ConceptMastery> = new Map(),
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



function makeQuestionDoc(
  id: string,
  linkedConcepts: string[],
  type: QuestionType = 'short-answer-definition',
): QuestionDoc {
  return {
    id,
    chapterId: 'ch-1',
    moduleId: 'mod-1',
    subjectId: 'sub-1',
    text: `Question ${id}`,
    type,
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

// ─── Type Mixing Constraint Tests (Req 4.7) ────────────────

describe('RevisionScheduler – Question Type Mixing (Req 4.7)', () => {
  beforeEach(() => {
    mockQuestionDocs = [];
  });

  it('enforces no more than 2 consecutive questions of the same type', async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const mastery = new Map<string, ConceptMastery>();

    // Create concepts with mixed question types to ensure the scheduler
    // has diverse types to work with during reordering
    for (let i = 0; i < 12; i++) {
      mastery.set(`c${i}`, makeMastery(`c${i}`, 20, futureDate));
    }

    // Provide questions with a mix of types (heavy on mcq but with others)
    mockQuestionDocs = [
      makeQuestionDoc('q0', ['c0'], 'mcq'),
      makeQuestionDoc('q1', ['c1'], 'mcq'),
      makeQuestionDoc('q2', ['c2'], 'mcq'),
      makeQuestionDoc('q3', ['c3'], 'short-answer-definition'),
      makeQuestionDoc('q4', ['c4'], 'mcq'),
      makeQuestionDoc('q5', ['c5'], 'mcq'),
      makeQuestionDoc('q6', ['c6'], 'keyword-recall'),
      makeQuestionDoc('q7', ['c7'], 'mcq'),
      makeQuestionDoc('q8', ['c8'], 'long-answer'),
      makeQuestionDoc('q9', ['c9'], 'mcq'),
      makeQuestionDoc('q10', ['c10'], 'fill-in-blank'),
      makeQuestionDoc('q11', ['c11'], 'step-wise-process'),
    ];

    const model = createModel(mastery);
    const selected = await RevisionScheduler.selectQuestions(model);

    // Check no more than 2 consecutive same type
    for (let i = 2; i < selected.length; i++) {
      const threeInARow =
        selected[i].type === selected[i - 1].type &&
        selected[i].type === selected[i - 2].type;
      expect(threeInARow).toBe(false);
    }
  });

  it('preserves the constraint even when many questions share a type', async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const mastery = new Map<string, ConceptMastery>();

    for (let i = 0; i < 10; i++) {
      mastery.set(`c${i}`, makeMastery(`c${i}`, 20, futureDate));
    }

    // Provide enough type diversity so the constraint can be enforced
    mockQuestionDocs = [
      makeQuestionDoc('q0', ['c0'], 'mcq'),
      makeQuestionDoc('q1', ['c1'], 'mcq'),
      makeQuestionDoc('q2', ['c2'], 'short-answer-definition'),
      makeQuestionDoc('q3', ['c3'], 'mcq'),
      makeQuestionDoc('q4', ['c4'], 'keyword-recall'),
      makeQuestionDoc('q5', ['c5'], 'mcq'),
      makeQuestionDoc('q6', ['c6'], 'long-answer'),
      makeQuestionDoc('q7', ['c7'], 'fill-in-blank'),
      makeQuestionDoc('q8', ['c8'], 'step-wise-process'),
      makeQuestionDoc('q9', ['c9'], 'mcq'),
    ];

    const model = createModel(mastery);
    const selected = await RevisionScheduler.selectQuestions(model);

    // Verify constraint holds (no 3+ consecutive same type)
    for (let i = 2; i < selected.length; i++) {
      const threeInARow =
        selected[i].type === selected[i - 1].type &&
        selected[i].type === selected[i - 2].type;
      expect(threeInARow).toBe(false);
    }
  });

  it('handles session with only 2 questions gracefully', async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const mastery = new Map<string, ConceptMastery>();

    // Only 2 concepts
    mastery.set('c0', makeMastery('c0', 20, futureDate));
    mastery.set('c1', makeMastery('c1', 20, futureDate));

    mockQuestionDocs = [
      makeQuestionDoc('q0', ['c0'], 'mcq'),
      makeQuestionDoc('q1', ['c1'], 'mcq'),
    ];

    const model = createModel(mastery);
    const selected = await RevisionScheduler.selectQuestions(model);

    // With only 2 questions available, both same type is fine (≤2 consecutive)
    expect(selected.length).toBe(2);
  });
});

// ─── Prioritization Ordering Tests (Req 4.2) ───────────────

describe('RevisionScheduler – Prioritization Ordering (Req 4.2)', () => {
  it('ranks weak concepts (mastery < 50%) higher than medium and mastered', () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const mastery = new Map<string, ConceptMastery>();

    mastery.set('weak', makeMastery('weak', 20, futureDate));
    mastery.set('medium', makeMastery('medium', 65, futureDate));
    mastery.set('mastered', makeMastery('mastered', 90, futureDate));

    const model = createModel(mastery);
    const prioritized = RevisionScheduler.prioritizeConcepts(model);

    // Weak should be first (highest priority)
    expect(prioritized[0].conceptId).toBe('weak');
    expect(prioritized[0].reason).toBe('weak');
  });

  it('ranks due-for-review concepts with high priority', () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const pastDate = new Date(Date.now() - 48 * 60 * 60 * 1000); // 2 days overdue
    const mastery = new Map<string, ConceptMastery>();

    mastery.set('due', makeMastery('due', 60, pastDate));
    mastery.set('mastered', makeMastery('mastered', 90, futureDate));

    const model = createModel(mastery);
    const prioritized = RevisionScheduler.prioritizeConcepts(model);

    expect(prioritized[0].conceptId).toBe('due');
    expect(prioritized[0].reason).toBe('due-for-review');
  });

  it('assigns reason "high-weightage" to medium-mastery non-due concepts', () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const mastery = new Map<string, ConceptMastery>();

    mastery.set('medium', makeMastery('medium', 65, futureDate));

    const model = createModel(mastery);
    const prioritized = RevisionScheduler.prioritizeConcepts(model);

    expect(prioritized[0].reason).toBe('high-weightage');
  });

  it('returns results sorted by priority descending', () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const mastery = new Map<string, ConceptMastery>();

    mastery.set('mastered', makeMastery('mastered', 95, futureDate));
    mastery.set('weak', makeMastery('weak', 10, futureDate));
    mastery.set('due', makeMastery('due', 60, pastDate));
    mastery.set('medium', makeMastery('medium', 70, futureDate));

    const model = createModel(mastery);
    const prioritized = RevisionScheduler.prioritizeConcepts(model);

    // Verify descending order
    for (let i = 1; i < prioritized.length; i++) {
      expect(prioritized[i - 1].priority).toBeGreaterThanOrEqual(prioritized[i].priority);
    }
  });

  it('clamps all priority values to [0, 100]', () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const veryOldDue = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000); // 1 year overdue
    const mastery = new Map<string, ConceptMastery>();

    // Extreme case: very low mastery + high forgetting rate
    const extremeWeak = makeMastery('extreme-weak', 0, futureDate);
    extremeWeak.forgettingRate = 10;
    mastery.set('extreme-weak', extremeWeak);

    // Extreme case: very overdue
    mastery.set('very-overdue', makeMastery('very-overdue', 60, veryOldDue));

    const model = createModel(mastery);
    const prioritized = RevisionScheduler.prioritizeConcepts(model);

    for (const p of prioritized) {
      expect(p.priority).toBeGreaterThanOrEqual(0);
      expect(p.priority).toBeLessThanOrEqual(100);
    }
  });

  it('returns empty array when student has no concepts', () => {
    const model = createModel();
    const prioritized = RevisionScheduler.prioritizeConcepts(model);
    expect(prioritized).toEqual([]);
  });
});
