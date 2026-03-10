import type {
  Question,
  QuestionDoc,
  PrioritizedConcept,
  AnswerResult,
  ConceptMastery,
} from '@/types';
import { questions as questionStore } from '@/services/firestore';
import type { StudentKnowledgeModel } from '@/services/knowledgeModel';

// ─── Constants ──────────────────────────────────────────────

/** Base review interval in hours */
const BASE_INTERVAL_HOURS = 24;

/** Minimum questions per session */
const MIN_QUESTIONS = 8;

/** Maximum questions per session */
const MAX_QUESTIONS = 12;

/** Maximum consecutive questions of the same type */
const MAX_CONSECUTIVE_SAME_TYPE = 2;

// ─── Helpers ────────────────────────────────────────────────

function questionDocToQuestion(doc: QuestionDoc): Question {
  return {
    id: doc.id,
    text: doc.text,
    type: doc.type,
    expectedAnswer: doc.expectedAnswer,
    requiredKeywords: doc.requiredKeywords,
    difficulty: doc.difficulty,
    marksWeight: doc.marksWeight,
    sourceChapterId: doc.chapterId,
    sourcePageRef: doc.sourcePageRef,
    linkedConcepts: doc.linkedConcepts,
  };
}

/**
 * Classify a concept mastery entry into a bucket.
 * - weak: mastery < 50
 * - medium: 50 ≤ mastery < 80
 * - mastered: mastery ≥ 80
 */
function classifyConcept(
  mastery: ConceptMastery,
): 'weak' | 'due-for-review' | 'medium' | 'mastered' {
  if (mastery.nextReviewDue <= new Date()) return 'due-for-review';
  if (mastery.masteryLevel < 50) return 'weak';
  if (mastery.masteryLevel < 80) return 'medium';
  return 'mastered';
}

/**
 * Shuffle an array in place using Fisher-Yates.
 */
function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Reorder questions so that no more than MAX_CONSECUTIVE_SAME_TYPE
 * consecutive questions share the same type.
 *
 * Strategy: group questions by type, then interleave starting from the
 * most frequent type, inserting separators from other groups to break
 * runs that would exceed the limit.
 */
function enforceTypeSpacing(questions: Question[]): Question[] {
  if (questions.length <= MAX_CONSECUTIVE_SAME_TYPE) return questions;

  // Group questions by type
  const groups = new Map<string, Question[]>();
  for (const q of questions) {
    if (!groups.has(q.type)) groups.set(q.type, []);
    groups.get(q.type)!.push(q);
  }

  // Build result using a priority-queue-like approach:
  // always pick from the largest available group, but respect the constraint
  const result: Question[] = [];

  const getAvailableGroups = () =>
    [...groups.entries()]
      .filter(([, qs]) => qs.length > 0)
      .sort((a, b) => b[1].length - a[1].length); // largest first

  while (result.length < questions.length) {
    const trailing = getTrailingConsecutiveCount(result);
    const lastType = result.length > 0 ? result[result.length - 1].type : null;

    const available = getAvailableGroups();
    if (available.length === 0) break;

    let picked = false;

    // If at the limit, must pick a different type
    if (trailing >= MAX_CONSECUTIVE_SAME_TYPE && lastType !== null) {
      for (const [type, qs] of available) {
        if (type !== lastType) {
          result.push(qs.shift()!);
          if (qs.length === 0) groups.delete(type);
          picked = true;
          break;
        }
      }
      if (!picked) {
        // All remaining are the same type — can't avoid violation
        const [, qs] = available[0];
        result.push(qs.shift()!);
        if (qs.length === 0) groups.delete(available[0][0]);
      }
      continue;
    }

    // Pick from the largest group, preferring a different type if we're
    // one away from the limit to preserve separators for later
    if (
      trailing === MAX_CONSECUTIVE_SAME_TYPE - 1 &&
      lastType !== null &&
      available.length > 1
    ) {
      // Check if the largest group IS the same type as trailing
      // and there are enough separators to break future runs
      const largestType = available[0][0];
      const largestCount = available[0][1].length;
      const separatorCount = available
        .filter(([t]) => t !== lastType)
        .reduce((sum, [, qs]) => sum + qs.length, 0);
      const sameTypeRemaining =
        lastType === largestType
          ? largestCount
          : groups.get(lastType)?.length ?? 0;

      // If we'd need more separators than we have, insert one now
      if (sameTypeRemaining > separatorCount * MAX_CONSECUTIVE_SAME_TYPE) {
        for (const [type, qs] of available) {
          if (type !== lastType) {
            result.push(qs.shift()!);
            if (qs.length === 0) groups.delete(type);
            picked = true;
            break;
          }
        }
        if (picked) continue;
      }
    }

    // Default: pick from the largest group
    const [type, qs] = available[0];
    result.push(qs.shift()!);
    if (qs.length === 0) groups.delete(type);
  }

  return result;
}



function getTrailingConsecutiveCount(questions: Question[]): number {
  if (questions.length === 0) return 0;
  const lastType = questions[questions.length - 1].type;
  let count = 0;
  for (let i = questions.length - 1; i >= 0; i--) {
    if (questions[i].type === lastType) count++;
    else break;
  }
  return count;
}

// ─── RevisionScheduler ─────────────────────────────────────

export const RevisionScheduler = {
  /**
   * Select 8-12 questions for a revision session based on the
   * student's knowledge model.
   *
   * Distribution targets:
   * - ≥60% from weak or due-for-review concepts
   * - ≤20% from mastered concepts
   * - ~20% from medium-mastery concepts
   *
   * Enforces no more than 2 consecutive same-type questions.
   *
   * Requirements: 4.1, 4.3, 4.7
   */
  async selectQuestions(
    studentModel: StudentKnowledgeModel,
    count?: number,
  ): Promise<Question[]> {
    const targetCount = clampCount(count);
    const prioritized = RevisionScheduler.prioritizeConcepts(studentModel);

    // Gather all concept IDs by category
    const weakOrDueIds: string[] = [];
    const mediumIds: string[] = [];
    const masteredIds: string[] = [];

    for (const pc of prioritized) {
      const mastery = studentModel.conceptMastery.get(pc.conceptId);
      if (!mastery) continue;
      const classification = classifyConcept(mastery);
      if (classification === 'weak' || classification === 'due-for-review') {
        weakOrDueIds.push(pc.conceptId);
      } else if (classification === 'medium') {
        mediumIds.push(pc.conceptId);
      } else {
        masteredIds.push(pc.conceptId);
      }
    }

    // Compute slot counts
    const weakSlots = Math.ceil(targetCount * 0.6);
    const masteredSlots = Math.floor(targetCount * 0.2);
    const mediumSlots = targetCount - weakSlots - masteredSlots;

    // Fetch all available questions from Firestore
    const allQuestionDocs = await questionStore.getAll();
    const allQuestions = allQuestionDocs.map(questionDocToQuestion);

    // Build a map: conceptId → questions linked to that concept
    const conceptQuestionMap = new Map<string, Question[]>();
    for (const q of allQuestions) {
      for (const cId of q.linkedConcepts) {
        if (!conceptQuestionMap.has(cId)) conceptQuestionMap.set(cId, []);
        conceptQuestionMap.get(cId)!.push(q);
      }
    }

    const selected = new Set<string>(); // track selected question IDs
    const result: Question[] = [];

    // Helper to pick questions linked to given concept IDs
    const pickFromConcepts = (
      conceptIds: string[],
      maxCount: number,
    ): Question[] => {
      const picked: Question[] = [];
      const shuffledConcepts = shuffle([...conceptIds]);
      for (const cId of shuffledConcepts) {
        if (picked.length >= maxCount) break;
        const candidates = conceptQuestionMap.get(cId) ?? [];
        const shuffledCandidates = shuffle([...candidates]);
        for (const q of shuffledCandidates) {
          if (picked.length >= maxCount) break;
          if (!selected.has(q.id)) {
            selected.add(q.id);
            picked.push(q);
          }
        }
      }
      return picked;
    };

    // Fill weak/due-for-review slots first (≥60%)
    result.push(...pickFromConcepts(weakOrDueIds, weakSlots));

    // Fill medium slots (~20%)
    result.push(...pickFromConcepts(mediumIds, mediumSlots));

    // Fill mastered slots (≤20%)
    result.push(...pickFromConcepts(masteredIds, masteredSlots));

    // If we haven't reached targetCount, fill from any remaining questions
    if (result.length < targetCount) {
      const remaining = allQuestions.filter((q) => !selected.has(q.id));
      const shuffledRemaining = shuffle(remaining);
      for (const q of shuffledRemaining) {
        if (result.length >= targetCount) break;
        result.push(q);
        selected.add(q.id);
      }
    }

    // Enforce type spacing and return
    return enforceTypeSpacing(result);
  },

  /**
   * Schedule the next review for a concept based on the answer result.
   *
   * - Correct → base × (1 + mastery/100) hours from now
   * - Incorrect → base × 0.25 hours from now
   *
   * Requirements: 4.4, 4.5
   */
  scheduleNextReview(
    _conceptId: string,
    answerResult: AnswerResult,
    masteryLevel: number,
  ): Date {
    const now = answerResult.timestamp;
    let intervalHours: number;

    if (answerResult.correctness === 'incorrect') {
      intervalHours = BASE_INTERVAL_HOURS * 0.25;
    } else {
      intervalHours = BASE_INTERVAL_HOURS * (1 + masteryLevel / 100);
    }

    return new Date(now.getTime() + intervalHours * 60 * 60 * 1000);
  },

  /**
   * Prioritize concepts for revision based on the student's knowledge model.
   *
   * Reasons:
   * - 'weak': mastery < 50%
   * - 'due-for-review': nextReviewDue is in the past
   * - 'high-weightage': concept is in a high-weightage chapter (mastery 50-80%)
   *
   * Priority score (0-100): higher = more urgent.
   *
   * Requirements: 4.2, 4.3
   */
  prioritizeConcepts(
    studentModel: StudentKnowledgeModel,
  ): PrioritizedConcept[] {
    const result: PrioritizedConcept[] = [];
    const now = new Date();

    for (const [conceptId, mastery] of studentModel.conceptMastery) {
      let reason: PrioritizedConcept['reason'];
      let priority: number;

      const isDue = mastery.nextReviewDue <= now;

      if (mastery.masteryLevel < 50) {
        reason = 'weak';
        // Lower mastery → higher priority. Forgetting rate boosts urgency.
        priority = 100 - mastery.masteryLevel + mastery.forgettingRate * 10;
      } else if (isDue) {
        reason = 'due-for-review';
        // How overdue: more overdue → higher priority
        const overdueHours =
          (now.getTime() - mastery.nextReviewDue.getTime()) / (1000 * 60 * 60);
        priority = Math.min(100, 50 + overdueHours);
      } else {
        reason = 'high-weightage';
        // Medium mastery concepts get moderate priority based on marks weight
        priority = Math.max(0, 50 - mastery.masteryLevel / 2);
      }

      priority = Math.min(100, Math.max(0, priority));

      result.push({ conceptId, priority, reason });
    }

    // Sort by priority descending
    result.sort((a, b) => b.priority - a.priority);

    return result;
  },
};

function clampCount(count?: number): number {
  if (count === undefined) return 10; // default
  return Math.min(MAX_QUESTIONS, Math.max(MIN_QUESTIONS, count));
}
