import { describe, it, expect } from 'vitest';
import {
  classifyConfidence,
  ConfidenceTracker,
} from './confidenceTracker';
import type { AnswerDoc, ConceptMastery, StudentProfile } from '@/types';
import { StudentKnowledgeModel } from './knowledgeModel';

// ─── classifyConfidence ─────────────────────────────────────

describe('classifyConfidence', () => {
  it('returns "Ready" for readiness ≥ 85', () => {
    expect(classifyConfidence(85)).toBe('Ready');
    expect(classifyConfidence(100)).toBe('Ready');
    expect(classifyConfidence(90)).toBe('Ready');
  });

  it('returns "Almost There" for readiness 50-84', () => {
    expect(classifyConfidence(50)).toBe('Almost There');
    expect(classifyConfidence(84)).toBe('Almost There');
    expect(classifyConfidence(67)).toBe('Almost There');
  });

  it('returns "Needs Practice" for readiness < 50', () => {
    expect(classifyConfidence(0)).toBe('Needs Practice');
    expect(classifyConfidence(49)).toBe('Needs Practice');
    expect(classifyConfidence(25)).toBe('Needs Practice');
  });

  it('handles boundary at exactly 85', () => {
    expect(classifyConfidence(84.99)).toBe('Almost There');
    expect(classifyConfidence(85)).toBe('Ready');
  });

  it('handles boundary at exactly 50', () => {
    expect(classifyConfidence(49.99)).toBe('Needs Practice');
    expect(classifyConfidence(50)).toBe('Almost There');
  });
});

// ─── Helper to build a model with in-memory data ────────────

function buildModel(
  concepts: ConceptMastery[],
): StudentKnowledgeModel {
  const profile: StudentProfile = {
    name: 'Test Student',
    enrolledSubjects: ['math'],
    overallReadiness: 0,
    lastActiveSession: '',
    lastActiveChapter: '',
  };

  const mastery = new Map<string, ConceptMastery>();
  for (const c of concepts) mastery.set(c.conceptId, c);

  // Use Object.create to build an instance without hitting Firestore
  const model = Object.create(StudentKnowledgeModel.prototype) as StudentKnowledgeModel;
  Object.assign(model, { studentId: 'student-1', profile, conceptMastery: mastery });
  return model;
}

function makeConcept(
  id: string,
  chapterId: string,
  masteryLevel: number,
): ConceptMastery {
  return {
    conceptId: id,
    subjectId: 'math',
    chapterId,
    masteryLevel,
    timesAsked: 5,
    timesCorrect: 3,
    weakKeywords: [],
    forgettingRate: 0,
    learningVelocity: 0,
    lastReviewed: new Date(),
    nextReviewDue: new Date(),
  };
}

// ─── ConfidenceTracker ──────────────────────────────────────

describe('ConfidenceTracker', () => {
  describe('getChapterConfidence', () => {
    it('computes readiness from concept mastery averages', () => {
      const model = buildModel([
        makeConcept('c1', 'ch1', 90),
        makeConcept('c2', 'ch1', 80),
      ]);
      const tracker = new ConfidenceTracker(model);
      const result = tracker.getChapterConfidence('ch1');

      expect(result.chapterId).toBe('ch1');
      expect(result.readiness).toBe(85);
      expect(result.level).toBe('Ready');
    });

    it('returns 0 readiness for unknown chapter', () => {
      const model = buildModel([]);
      const tracker = new ConfidenceTracker(model);
      const result = tracker.getChapterConfidence('unknown');

      expect(result.readiness).toBe(0);
      expect(result.level).toBe('Needs Practice');
    });

    it('classifies low-mastery chapter as Needs Practice', () => {
      const model = buildModel([
        makeConcept('c1', 'ch2', 30),
        makeConcept('c2', 'ch2', 20),
      ]);
      const tracker = new ConfidenceTracker(model);
      const result = tracker.getChapterConfidence('ch2');

      expect(result.readiness).toBe(25);
      expect(result.level).toBe('Needs Practice');
    });
  });

  describe('getAllChapterConfidences', () => {
    it('returns confidences for all chapters with tracked concepts', () => {
      const model = buildModel([
        makeConcept('c1', 'ch1', 90),
        makeConcept('c2', 'ch2', 40),
        makeConcept('c3', 'ch2', 60),
      ]);
      const tracker = new ConfidenceTracker(model);
      const results = tracker.getAllChapterConfidences();

      expect(results).toHaveLength(2);
      const ch1 = results.find((r) => r.chapterId === 'ch1')!;
      const ch2 = results.find((r) => r.chapterId === 'ch2')!;

      expect(ch1.level).toBe('Ready');
      expect(ch2.readiness).toBe(50);
      expect(ch2.level).toBe('Almost There');
    });

    it('returns empty array when no concepts tracked', () => {
      const model = buildModel([]);
      const tracker = new ConfidenceTracker(model);
      expect(tracker.getAllChapterConfidences()).toEqual([]);
    });
  });

  describe('computeTrends', () => {
    it('groups answers by date and computes daily averages', () => {
      const docs: AnswerDoc[] = [
        makeAnswer('2025-01-15T10:00:00Z', 0.8),
        makeAnswer('2025-01-15T14:00:00Z', 0.6),
        makeAnswer('2025-01-16T09:00:00Z', 1.0),
      ];

      const trends = ConfidenceTracker.computeTrends(docs);

      expect(trends).toHaveLength(2);
      expect(trends[0].date).toBe('2025-01-15');
      expect(trends[0].averageScore).toBeCloseTo(0.7);
      expect(trends[1].date).toBe('2025-01-16');
      expect(trends[1].averageScore).toBe(1.0);
    });

    it('returns empty array for no answers', () => {
      expect(ConfidenceTracker.computeTrends([])).toEqual([]);
    });

    it('sorts trends chronologically', () => {
      const docs: AnswerDoc[] = [
        makeAnswer('2025-03-01T10:00:00Z', 0.5),
        makeAnswer('2025-01-01T10:00:00Z', 0.3),
        makeAnswer('2025-02-01T10:00:00Z', 0.9),
      ];

      const trends = ConfidenceTracker.computeTrends(docs);
      expect(trends.map((t) => t.date)).toEqual([
        '2025-01-01',
        '2025-02-01',
        '2025-03-01',
      ]);
    });
  });
});

// ─── Helpers ────────────────────────────────────────────────

function makeAnswer(isoTimestamp: string, score: number): AnswerDoc {
  return {
    id: `ans-${Math.random().toString(36).slice(2)}`,
    sessionId: 'session-1',
    studentId: 'student-1',
    questionId: 'q1',
    conceptIds: ['c1'],
    answerText: 'some answer',
    correctness: score >= 0.8 ? 'correct' : score >= 0.4 ? 'partial' : 'incorrect',
    score,
    missingKeywords: [],
    feedbackText: 'Good job',
    timestamp: new Date(isoTimestamp),
  };
}
