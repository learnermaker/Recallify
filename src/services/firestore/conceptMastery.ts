import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ConceptMasteryDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'conceptMastery';

function toDoc(id: string, data: Record<string, unknown>): ConceptMasteryDoc {
  return {
    id,
    studentId: data.studentId as string,
    conceptId: data.conceptId as string,
    subjectId: (data.subjectId as string) ?? '',
    chapterId: (data.chapterId as string) ?? '',
    masteryLevel: data.masteryLevel as number,
    timesAsked: data.timesAsked as number,
    timesCorrect: data.timesCorrect as number,
    weakKeywords: data.weakKeywords as string[],
    forgettingRate: data.forgettingRate as number,
    learningVelocity: data.learningVelocity as number,
    lastReviewed: (data.lastReviewed as Timestamp)?.toDate?.() ?? new Date(),
    nextReviewDue: (data.nextReviewDue as Timestamp)?.toDate?.() ?? new Date(),
    updatedAt: (data.updatedAt as Timestamp)?.toDate?.() ?? new Date(),
  };
}

/** Composite ID: {studentId}_{conceptId} */
function compositeId(studentId: string, conceptId: string): string {
  return `${studentId}_${conceptId}`;
}

export async function getById(id: string): Promise<ConceptMasteryDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function getByStudentId(
  studentId: string
): Promise<ConceptMasteryDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('studentId', '==', studentId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function getByStudentAndConcept(
  studentId: string,
  conceptId: string
): Promise<ConceptMasteryDoc | null> {
  return getById(compositeId(studentId, conceptId));
}

export async function create(
  data: Omit<ConceptMasteryDoc, 'id' | 'updatedAt'>
): Promise<string> {
  const id = compositeId(data.studentId, data.conceptId);
  return withRetry(async () => {
    await setDoc(doc(db, COLLECTION, id), {
      ...data,
      lastReviewed: Timestamp.fromDate(data.lastReviewed),
      nextReviewDue: Timestamp.fromDate(data.nextReviewDue),
      updatedAt: Timestamp.now(),
    });
    return id;
  });
}

export async function update(
  id: string,
  data: Partial<Omit<ConceptMasteryDoc, 'id'>>
): Promise<void> {
  return withRetry(async () => {
    const payload: Record<string, unknown> = { ...data, updatedAt: Timestamp.now() };
    if (data.lastReviewed) payload.lastReviewed = Timestamp.fromDate(data.lastReviewed);
    if (data.nextReviewDue) payload.nextReviewDue = Timestamp.fromDate(data.nextReviewDue);
    await updateDoc(doc(db, COLLECTION, id), payload as Record<string, never>);
  });
}

export async function remove(id: string): Promise<void> {
  return withRetry(async () => {
    await deleteDoc(doc(db, COLLECTION, id));
  });
}
