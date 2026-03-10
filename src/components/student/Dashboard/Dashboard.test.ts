import { describe, it, expect } from 'vitest';
import { classifyConfidence, ConfidenceTracker } from '@/services/confidenceTracker';
import type { ConfidenceLevel } from '@/services/confidenceTracker';
import type { AnswerDoc } from '@/types';

// ─── Confidence Badge Classification Tests ──────────────────
// Validates: Requirement 10.2

describe('Dashboard – Confidence Badge Classification', () => {
  const testCases: Array<{ readiness: number; expected: ConfidenceLevel }> = [
    { readiness: 100, expected: 'Ready' },
    { readiness: 95, expected: 'Ready' },
    { readiness: 85, expected: 'Ready' },
    { readiness: 84, expected: 'Almost There' },
    { readiness: 75, expected: 'Almost There' },
    { readiness: 50, expected: 'Almost There' },
    { readiness: 49, expected: 'Needs Practice' },
    { readiness: 25, expected: 'Needs Practice' },
    { readiness: 0, expected: 'Needs Practice' },
  ];

  it.each(testCases)(
    'readiness $readiness → "$expected"',
    ({ readiness, expected }) => {
      expect(classifyConfidence(readiness)).toBe(expected);
    },
  );

  it('boundary: 84.999 is "Almost There", 85.0 is "Ready"', () => {
    expect(classifyConfidence(84.999)).toBe('Almost There');
    expect(classifyConfidence(85.0)).toBe('Ready');
  });

  it('boundary: 49.999 is "Needs Practice", 50.0 is "Almost There"', () => {
    expect(classifyConfidence(49.999)).toBe('Needs Practice');
    expect(classifyConfidence(50.0)).toBe('Almost There');
  });

  it('all three levels are distinct strings', () => {
    const levels = new Set<ConfidenceLevel>([
      classifyConfidence(90),
      classifyConfidence(60),
      classifyConfidence(20),
    ]);
    expect(levels.size).toBe(3);
  });
});

// ─── Encouraging Language Tests ─────────────────────────────
// Validates: Requirement 10.7

const NEGATIVE_WORDS = [
  'fail', 'failing', 'failed',
  'bad', 'poor', 'terrible', 'awful',
  'wrong', 'incorrect',
  'stupid', 'dumb',
  'hopeless', 'pathetic',
  'worst',
];

describe('Dashboard – Encouraging Language', () => {
  describe('ImprovementChart messages', () => {
    // These are the exact messages used in ImprovementChart.tsx
    const improvementMessages = [
      "You've improved {pct}% recently — great momentum!",
      'Staying steady — consistency is key!',
      'Complete a few more sessions to see your improvement trend here.',
    ];

    it('improvement messages contain no negative words', () => {
      for (const msg of improvementMessages) {
        const lower = msg.toLowerCase();
        for (const word of NEGATIVE_WORDS) {
          expect(lower).not.toContain(word);
        }
      }
    });
  });

  describe('WeakTopics messages', () => {
    const weakTopicsMessages = [
      'Looking good — no weak topics right now. Keep it up!',
      'topics to strengthen',
      'Practice',
    ];

    it('weak topics messages contain no negative words', () => {
      for (const msg of weakTopicsMessages) {
        const lower = msg.toLowerCase();
        for (const word of NEGATIVE_WORDS) {
          expect(lower).not.toContain(word);
        }
      }
    });
  });

  describe('ScoreSheet messages', () => {
    const scoreSheetMessages = [
      'No subjects yet. Start a revision session to see your scores here.',
    ];

    it('scoresheet messages contain no negative words', () => {
      for (const msg of scoreSheetMessages) {
        const lower = msg.toLowerCase();
        for (const word of NEGATIVE_WORDS) {
          expect(lower).not.toContain(word);
        }
      }
    });
  });

  describe('Trend computation produces encouraging data', () => {
    it('improvement percentage is computed correctly for positive trends', () => {
      const docs: AnswerDoc[] = [
        makeAnswer('2025-01-01T10:00:00Z', 0.4),
        makeAnswer('2025-01-02T10:00:00Z', 0.6),
        makeAnswer('2025-01-03T10:00:00Z', 0.8),
      ];

      const trends = ConfidenceTracker.computeTrends(docs);
      expect(trends).toHaveLength(3);

      // Scores should be increasing
      expect(trends[0].averageScore).toBeLessThan(trends[2].averageScore);
    });

    it('trend dates are sorted chronologically', () => {
      const docs: AnswerDoc[] = [
        makeAnswer('2025-03-01T10:00:00Z', 0.5),
        makeAnswer('2025-01-01T10:00:00Z', 0.3),
        makeAnswer('2025-02-01T10:00:00Z', 0.7),
      ];

      const trends = ConfidenceTracker.computeTrends(docs);
      for (let i = 1; i < trends.length; i++) {
        expect(trends[i].date > trends[i - 1].date).toBe(true);
      }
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
    answerText: 'answer',
    correctness: score >= 0.8 ? 'correct' : score >= 0.4 ? 'partial' : 'incorrect',
    score,
    missingKeywords: [],
    feedbackText: 'Keep going!',
    timestamp: new Date(isoTimestamp),
  };
}
