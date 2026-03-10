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
import type { SessionDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'sessions';

function toDoc(id: string, data: Record<string, unknown>): SessionDoc {
  return {
    id,
    studentId: data.studentId as string,
    questionIds: data.questionIds as string[],
    currentQuestionIndex: data.currentQuestionIndex as number,
    startTime: (data.startTime as Timestamp)?.toDate?.() ?? new Date(),
    endTime: (data.endTime as Timestamp)?.toDate?.() ?? undefined,
    status: data.status as SessionDoc['status'],
    score: data.score as number | undefined,
  };
}

export async function getById(id: string): Promise<SessionDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function getByStudentId(
  studentId: string
): Promise<SessionDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('studentId', '==', studentId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function getActiveSession(
  studentId: string
): Promise<SessionDoc | null> {
  const q = query(
    collection(db, COLLECTION),
    where('studentId', '==', studentId),
    where('status', '==', 'active')
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const first = snap.docs[0];
  return toDoc(first.id, first.data());
}

export async function create(
  data: Omit<SessionDoc, 'id'>
): Promise<string> {
  return withRetry(async () => {
    const ref = await addDoc(collection(db, COLLECTION), {
      ...data,
      startTime: Timestamp.fromDate(data.startTime),
      endTime: data.endTime ? Timestamp.fromDate(data.endTime) : null,
    });
    return ref.id;
  });
}

export async function update(
  id: string,
  data: Partial<Omit<SessionDoc, 'id'>>
): Promise<void> {
  return withRetry(async () => {
    const payload: Record<string, unknown> = { ...data };
    if (data.startTime) payload.startTime = Timestamp.fromDate(data.startTime);
    if (data.endTime) payload.endTime = Timestamp.fromDate(data.endTime);
    await updateDoc(doc(db, COLLECTION, id), payload as Record<string, never>);
  });
}

export async function remove(id: string): Promise<void> {
  return withRetry(async () => {
    await deleteDoc(doc(db, COLLECTION, id));
  });
}
