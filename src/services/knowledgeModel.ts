import type {
  StudentProfile,
  ConceptMastery,
  AnswerResult,
  StudentDoc,
  ConceptMasteryDoc,
} from '@/types';
import { students, conceptMastery as conceptMasteryStore } from '@/services/firestore';

// ─── Constants ──────────────────────────────────────────────

/** EWMA smoothing factor for mastery updates */
const ALPHA = 0.3;

/** Base review interval in hours */
const BASE_INTERVAL_HOURS = 24;

// ─── Helpers ────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hoursBetween(a: Date, b: Date): number {
  return Math.abs(b.getTime() - a.getTime()) / (1000 * 60 * 60);
}

function docToMastery(doc: ConceptMasteryDoc): ConceptMastery {
  return {
    conceptId: doc.conceptId,
    subjectId: doc.subjectId,
    chapterId: doc.chapterId,
    masteryLevel: doc.masteryLevel,
    timesAsked: doc.timesAsked,
    timesCorrect: doc.timesCorrect,
    weakKeywords: doc.weakKeywords,
    forgettingRate: doc.forgettingRate,
    learningVelocity: doc.learningVelocity,
    lastReviewed: doc.lastReviewed,
    nextReviewDue: doc.nextReviewDue,
  };
}

function docToProfile(doc: StudentDoc): StudentProfile {
  return {
    name: doc.name,
    enrolledSubjects: doc.enrolledSubjects,
    overallReadiness: doc.overallReadiness,
    lastActiveSession: doc.lastActiveSession,
    lastActiveChapter: doc.lastActiveChapter,
  };
}

// ─── StudentKnowledgeModel ──────────────────────────────────

export class StudentKnowledgeModel {
  readonly studentId: string;
  profile: StudentProfile;
  conceptMastery: Map<string, ConceptMastery>;

  private constructor(
    studentId: string,
    profile: StudentProfile,
    mastery: Map<string, ConceptMastery>,
  ) {
    this.studentId = studentId;
    this.profile = profile;
    this.conceptMastery = mastery;
  }

  /**
   * Load a complete student profile and all concept mastery records
   * from Firestore. Both queries run in parallel to stay within the
   * 2-second loading budget (Requirement 3.7).
   *
   * If the student doesn't exist, auto-creates a default profile.
   */
  static async load(studentId: string): Promise<StudentKnowledgeModel> {
    const [studentDoc, masteryDocs] = await Promise.all([
      students.getOrCreate(studentId, {
        name: 'Student',
        enrolledSubjects: [],
        overallReadiness: 0,
        lastActiveSession: '',
        lastActiveChapter: '',
      }),
      conceptMasteryStore.getByStudentId(studentId),
    ]);

    const profile = docToProfile(studentDoc);
    const mastery = new Map<string, ConceptMastery>();
    for (const doc of masteryDocs) {
      mastery.set(doc.conceptId, docToMastery(doc));
    }

    return new StudentKnowledgeModel(studentId, profile, mastery);
  }

  // ── Mastery Update (Req 3.3) ────────────────────────────

  /**
   * Update concept mastery using exponentially weighted moving average.
   *
   *   newMastery = α × (score × 100) + (1 − α) × oldMastery
   *
   * Also updates attempt counts, weak keywords, forgetting rate,
   * learning velocity, and schedules the next review.
   */
  updateMastery(conceptId: string, answerResult: AnswerResult): void {
    const existing = this.conceptMastery.get(conceptId);
    const now = answerResult.timestamp;

    if (!existing) {
      // First encounter with this concept — seed from the answer
      const initialMastery = clamp(answerResult.score * 100, 0, 100);
      const entry: ConceptMastery = {
        conceptId,
        subjectId: '',
        chapterId: '',
        masteryLevel: initialMastery,
        timesAsked: 1,
        timesCorrect: answerResult.correctness === 'correct' ? 1 : 0,
        weakKeywords: [...answerResult.missingKeywords],
        forgettingRate: 0,
        learningVelocity: 0,
        lastReviewed: now,
        nextReviewDue: this.computeNextReview(initialMastery, answerResult),
      };
      this.conceptMastery.set(conceptId, entry);
      return;
    }

    const oldMastery = existing.masteryLevel;
    const newMastery = clamp(
      ALPHA * (answerResult.score * 100) + (1 - ALPHA) * oldMastery,
      0,
      100,
    );

    // Update forgetting rate when an incorrect answer follows previous review
    let forgettingRate = existing.forgettingRate;
    if (answerResult.correctness === 'incorrect' && existing.timesCorrect > 0) {
      const hoursSinceLast = hoursBetween(existing.lastReviewed, now);
      // Shorter gap → higher forgetting rate
      forgettingRate = 1 / (hoursSinceLast + 1);
    }

    // Learning velocity: rate of mastery change per hour since first review
    const totalHours = hoursBetween(existing.lastReviewed, now);
    const masteryDelta = newMastery - oldMastery;
    const velocity =
      totalHours > 0 ? masteryDelta / totalHours : existing.learningVelocity;

    // Merge weak keywords (add new missing, keep existing)
    const weakSet = new Set(existing.weakKeywords);
    for (const kw of answerResult.missingKeywords) weakSet.add(kw);
    // Remove keywords that are no longer missing on a correct answer
    if (answerResult.correctness === 'correct') {
      for (const kw of existing.weakKeywords) {
        if (!answerResult.missingKeywords.includes(kw)) weakSet.delete(kw);
      }
    }

    const updated: ConceptMastery = {
      ...existing,
      masteryLevel: newMastery,
      timesAsked: existing.timesAsked + 1,
      timesCorrect:
        existing.timesCorrect + (answerResult.correctness === 'correct' ? 1 : 0),
      weakKeywords: [...weakSet],
      forgettingRate,
      learningVelocity: velocity,
      lastReviewed: now,
      nextReviewDue: this.computeNextReview(newMastery, answerResult),
    };

    this.conceptMastery.set(conceptId, updated);
  }

  // ── Forgetting Rate (Req 3.4) ───────────────────────────

  /**
   * Return the stored forgetting rate for a concept.
   * The rate is updated during `updateMastery` whenever an incorrect
   * answer follows a previously correct one.
   *
   * Higher values indicate faster forgetting (shorter time between
   * correct → incorrect transitions).
   */
  computeForgettingRate(conceptId: string): number {
    const entry = this.conceptMastery.get(conceptId);
    if (!entry) return 0;
    return entry.forgettingRate;
  }

  // ── Learning Velocity (Req 3.5) ─────────────────────────

  /**
   * Return the learning velocity for a concept — the rate of mastery
   * improvement per hour. Positive values indicate improvement,
   * negative values indicate decline.
   */
  getLearningVelocity(conceptId: string): number {
    const entry = this.conceptMastery.get(conceptId);
    if (!entry) return 0;
    return entry.learningVelocity;
  }

  // ── Weak Concepts (Req 3.2) ─────────────────────────────

  /**
   * Return all concepts whose mastery level is below the given
   * threshold (0-100).
   */
  getWeakConcepts(threshold: number): ConceptMastery[] {
    const weak: ConceptMastery[] = [];
    for (const entry of this.conceptMastery.values()) {
      if (entry.masteryLevel < threshold) {
        weak.push(entry);
      }
    }
    return weak;
  }

  // ── Readiness Level (Req 3.6, 10.1) ─────────────────────

  /**
   * Compute readiness as the average mastery level across the
   * requested scope.
   *
   * - `overall` — all tracked concepts
   * - `subject` — concepts belonging to the given subjectId
   * - `chapter` — concepts belonging to the given chapterId
   */
  getReadinessLevel(
    scope: 'overall' | 'subject' | 'chapter',
    id?: string,
  ): number {
    let entries: ConceptMastery[];

    if (scope === 'overall') {
      entries = [...this.conceptMastery.values()];
    } else if (scope === 'subject') {
      entries = [...this.conceptMastery.values()].filter(
        (e) => e.subjectId === id,
      );
    } else {
      entries = [...this.conceptMastery.values()].filter(
        (e) => e.chapterId === id,
      );
    }

    if (entries.length === 0) return 0;

    const sum = entries.reduce((acc, e) => acc + e.masteryLevel, 0);
    return sum / entries.length;
  }

  // ── Persistence ─────────────────────────────────────────

  /**
   * Persist a single concept mastery record back to Firestore.
   */
  async saveConcept(conceptId: string): Promise<void> {
    const entry = this.conceptMastery.get(conceptId);
    if (!entry) return;

    const docId = `${this.studentId}_${conceptId}`;
    const existing = await conceptMasteryStore.getById(docId);

    if (existing) {
      await conceptMasteryStore.update(docId, {
        masteryLevel: entry.masteryLevel,
        timesAsked: entry.timesAsked,
        timesCorrect: entry.timesCorrect,
        weakKeywords: entry.weakKeywords,
        forgettingRate: entry.forgettingRate,
        learningVelocity: entry.learningVelocity,
        lastReviewed: entry.lastReviewed,
        nextReviewDue: entry.nextReviewDue,
      });
    } else {
      await conceptMasteryStore.create({
        studentId: this.studentId,
        conceptId: entry.conceptId,
        subjectId: entry.subjectId,
        chapterId: entry.chapterId,
        masteryLevel: entry.masteryLevel,
        timesAsked: entry.timesAsked,
        timesCorrect: entry.timesCorrect,
        weakKeywords: entry.weakKeywords,
        forgettingRate: entry.forgettingRate,
        learningVelocity: entry.learningVelocity,
        lastReviewed: entry.lastReviewed,
        nextReviewDue: entry.nextReviewDue,
      });
    }
  }

  /**
   * Persist the overall readiness back to the student profile.
   */
  async saveProfile(): Promise<void> {
    const readiness = this.getReadinessLevel('overall');
    this.profile.overallReadiness = readiness;
    await students.update(this.studentId, {
      overallReadiness: readiness,
      lastActiveSession: this.profile.lastActiveSession,
      lastActiveChapter: this.profile.lastActiveChapter,
    });
  }

  // ── Private Helpers ─────────────────────────────────────

  private computeNextReview(
    masteryLevel: number,
    answerResult: AnswerResult,
  ): Date {
    const now = answerResult.timestamp;
    let intervalHours: number;

    if (answerResult.correctness === 'incorrect') {
      // Incorrect → short interval (Req 4.5)
      intervalHours = BASE_INTERVAL_HOURS * 0.25;
    } else {
      // Correct/partial → interval grows with mastery
      intervalHours = BASE_INTERVAL_HOURS * (1 + masteryLevel / 100);
    }

    return new Date(now.getTime() + intervalHours * 60 * 60 * 1000);
  }
}
