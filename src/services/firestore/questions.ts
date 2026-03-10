import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  documentId,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { QuestionDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'questions';

function toDoc(id: string, data: Record<string, unknown>): QuestionDoc {
  return {
    id,
    chapterId: data.chapterId as string,
    moduleId: data.moduleId as string,
    subjectId: data.subjectId as string,
    text: data.text as string,
    type: data.type as QuestionDoc['type'],
    expectedAnswer: data.expectedAnswer as string,
    requiredKeywords: data.requiredKeywords as string[],
    difficulty: data.difficulty as QuestionDoc['difficulty'],
    marksWeight: data.marksWeight as number,
    sourcePageRef: data.sourcePageRef as string,
    linkedConcepts: data.linkedConcepts as string[],
    createdAt: (data.createdAt as Timestamp)?.toDate?.() ?? new Date(),
    updatedAt: (data.updatedAt as Timestamp)?.toDate?.() ?? new Date(),
  };
}

export async function getById(id: string): Promise<QuestionDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function getAll(): Promise<QuestionDoc[]> {
  const snap = await getDocs(collection(db, COLLECTION));
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function getByChapterId(
  chapterId: string
): Promise<QuestionDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('chapterId', '==', chapterId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function getBySubjectId(
  subjectId: string
): Promise<QuestionDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('subjectId', '==', subjectId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

/**
 * Batch read questions by IDs. Splits into chunks of 10
 * to respect Firestore `in` query limit.
 */
export async function getByIds(ids: string[]): Promise<QuestionDoc[]> {
  if (ids.length === 0) return [];

  const results: QuestionDoc[] = [];
  // Firestore 'in' queries support max 10 values
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    const q = query(
      collection(db, COLLECTION),
      where(documentId(), 'in', chunk)
    );
    const snap = await getDocs(q);
    results.push(...snap.docs.map((d) => toDoc(d.id, d.data())));
  }

  return results;
}

export async function create(
  data: Omit<QuestionDoc, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  return withRetry(async () => {
    const now = Timestamp.now();
    const ref = await addDoc(collection(db, COLLECTION), {
      ...data,
      createdAt: now,
      updatedAt: now,
    });
    return ref.id;
  });
}

export async function update(
  id: string,
  data: Partial<Omit<QuestionDoc, 'id' | 'createdAt'>>
): Promise<void> {
  return withRetry(async () => {
    await updateDoc(doc(db, COLLECTION, id), {
      ...data,
      updatedAt: Timestamp.now(),
    });
  });
}

export async function remove(id: string): Promise<void> {
  return withRetry(async () => {
    await deleteDoc(doc(db, COLLECTION, id));
  });
}
