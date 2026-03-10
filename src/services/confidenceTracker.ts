import type { AnswerDoc } from '@/types';
import { StudentKnowledgeModel } from '@/services/knowledgeModel';
import { answers as answersStore } from '@/services/firestore';

// ─── Types ──────────────────────────────────────────────────

export type ConfidenceLevel = 'Ready' | 'Almost There' | 'Needs Practice';

export interface ChapterConfidence {
  chapterId: string;
  readiness: number;
  level: ConfidenceLevel;
}

export interface ImprovementTrend {
  /** ISO date string (YYYY-MM-DD) */
  date: string;
  /** Average score for that day (0-1) */
  averageScore: number;
}

// ─── Classification ─────────────────────────────────────────

/**
 * Classify a readiness percentage into a confidence level.
 *
 * - ≥85 → "Ready"
 * - 50-84 → "Almost There"
 * - <50 → "Needs Practice"
 */
export function classifyConfidence(readiness: number): ConfidenceLevel {
  if (readiness >= 85) return 'Ready';
  if (readiness >= 50) return 'Almost There';
  return 'Needs Practice';
}

// ─── Confidence Tracker ─────────────────────────────────────

export class ConfidenceTracker {
  private model: StudentKnowledgeModel;

  constructor(model: StudentKnowledgeModel) {
    this.model = model;
  }

  /**
   * Compute readiness and confidence level for a single chapter.
   * Uses the knowledge model's average mastery across concepts in
   * the chapter (Req 10.1, 10.2).
   */
  getChapterConfidence(chapterId: string): ChapterConfidence {
    const readiness = this.model.getReadinessLevel('chapter', chapterId);
    return {
      chapterId,
      readiness,
      level: classifyConfidence(readiness),
    };
  }

  /**
   * Compute readiness and confidence for every chapter that has
   * at least one tracked concept.
   */
  getAllChapterConfidences(): ChapterConfidence[] {
    const chapterIds = new Set<string>();
    for (const entry of this.model.conceptMastery.values()) {
      if (entry.chapterId) chapterIds.add(entry.chapterId);
    }

    return [...chapterIds].map((id) => this.getChapterConfidence(id));
  }

  /**
   * Compute daily improvement trends from answer history (Req 10.5).
   * Groups answers by date and returns the average score per day,
   * sorted chronologically.
   */
  static computeTrends(answerDocs: AnswerDoc[]): ImprovementTrend[] {
    if (answerDocs.length === 0) return [];

    const byDate = new Map<string, number[]>();

    for (const ans of answerDocs) {
      const date = ans.timestamp.toISOString().slice(0, 10);
      const scores = byDate.get(date) ?? [];
      scores.push(ans.score);
      byDate.set(date, scores);
    }

    const trends: ImprovementTrend[] = [];
    for (const [date, scores] of byDate) {
      const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
      trends.push({ date, averageScore: avg });
    }

    trends.sort((a, b) => a.date.localeCompare(b.date));
    return trends;
  }

  /**
   * Load answer history from Firestore and compute improvement
   * trends for the student.
   */
  async getImprovementTrends(): Promise<ImprovementTrend[]> {
    const docs = await answersStore.getByStudentId(this.model.studentId);
    return ConfidenceTracker.computeTrends(docs);
  }
}
