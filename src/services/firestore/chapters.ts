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
import type { ChapterDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'chapters';

function toDoc(id: string, data: Record<string, unknown>): ChapterDoc {
  return {
    id,
    moduleId: data.moduleId as string,
    subjectId: data.subjectId as string,
    name: data.name as string,
    order: data.order as number,
    status: data.status as ChapterDoc['status'],
    readinessPercentage: data.readinessPercentage as number,
    source: (data.source as 'manual' | 'auto') ?? 'manual',
    pdfStoragePath: data.pdfStoragePath as string | undefined,
    pageCount: data.pageCount as number | undefined,
    createdAt: (data.createdAt as Timestamp)?.toDate?.() ?? new Date(),
    updatedAt: (data.updatedAt as Timestamp)?.toDate?.() ?? new Date(),
  };
}

export async function getById(id: string): Promise<ChapterDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function getAll(): Promise<ChapterDoc[]> {
  const snap = await getDocs(collection(db, COLLECTION));
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function getByModuleId(moduleId: string): Promise<ChapterDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('moduleId', '==', moduleId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function updateStatus(
  id: string,
  status: ChapterDoc['status']
): Promise<void> {
  return withRetry(async () => {
    await updateDoc(doc(db, COLLECTION, id), {
      status,
      updatedAt: Timestamp.now(),
    });
  });
}

export async function create(
  data: Omit<ChapterDoc, 'id' | 'createdAt' | 'updatedAt'>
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
  data: Partial<Omit<ChapterDoc, 'id' | 'createdAt'>>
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
