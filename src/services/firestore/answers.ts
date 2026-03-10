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
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { AnswerDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'answers';

function toDoc(id: string, data: Record<string, unknown>): AnswerDoc {
  return {
    id,
    sessionId: data.sessionId as string,
    studentId: data.studentId as string,
    questionId: data.questionId as string,
    conceptIds: data.conceptIds as string[],
    answerText: data.answerText as string,
    correctness: data.correctness as AnswerDoc['correctness'],
    score: data.score as number,
    missingKeywords: data.missingKeywords as string[],
    feedbackText: data.feedbackText as string,
    timestamp: (data.timestamp as Timestamp)?.toDate?.() ?? new Date(),
  };
}

export async function getById(id: string): Promise<AnswerDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function getBySessionId(
  sessionId: string
): Promise<AnswerDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('sessionId', '==', sessionId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function getByStudentId(
  studentId: string
): Promise<AnswerDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('studentId', '==', studentId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function create(
  data: Omit<AnswerDoc, 'id'>
): Promise<string> {
  return withRetry(async () => {
    const ref = await addDoc(collection(db, COLLECTION), {
      ...data,
      timestamp: Timestamp.fromDate(data.timestamp),
    });
    return ref.id;
  });
}

export async function update(
  id: string,
  data: Partial<Omit<AnswerDoc, 'id'>>
): Promise<void> {
  return withRetry(async () => {
    const payload: Record<string, unknown> = { ...data };
    if (data.timestamp) payload.timestamp = Timestamp.fromDate(data.timestamp);
    await updateDoc(doc(db, COLLECTION, id), payload as Record<string, never>);
  });
}

export async function remove(id: string): Promise<void> {
  return withRetry(async () => {
    await deleteDoc(doc(db, COLLECTION, id));
  });
}
