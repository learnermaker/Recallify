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
import type { ModuleDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'modules';

function toDoc(id: string, data: Record<string, unknown>): ModuleDoc {
  return {
    id,
    subjectId: data.subjectId as string,
    name: data.name as string,
    order: data.order as number,
    readinessPercentage: data.readinessPercentage as number,
    source: (data.source as 'manual' | 'auto') ?? 'manual',
    createdAt: (data.createdAt as Timestamp)?.toDate?.() ?? new Date(),
  };
}

export async function getById(id: string): Promise<ModuleDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function getAll(): Promise<ModuleDoc[]> {
  const snap = await getDocs(collection(db, COLLECTION));
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function getBySubjectId(subjectId: string): Promise<ModuleDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('subjectId', '==', subjectId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function create(
  data: Omit<ModuleDoc, 'id' | 'createdAt'>
): Promise<string> {
  return withRetry(async () => {
    const ref = await addDoc(collection(db, COLLECTION), {
      ...data,
      createdAt: Timestamp.now(),
    });
    return ref.id;
  });
}

export async function update(
  id: string,
  data: Partial<Omit<ModuleDoc, 'id' | 'createdAt'>>
): Promise<void> {
  return withRetry(async () => {
    await updateDoc(doc(db, COLLECTION, id), { ...data });
  });
}

export async function remove(id: string): Promise<void> {
  return withRetry(async () => {
    await deleteDoc(doc(db, COLLECTION, id));
  });
}
