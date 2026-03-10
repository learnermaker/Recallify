import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { StudentDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'students';

function toDoc(id: string, data: Record<string, unknown>): StudentDoc {
  return {
    id,
    name: data.name as string,
    enrolledSubjects: data.enrolledSubjects as string[],
    overallReadiness: data.overallReadiness as number,
    lastActiveSession: data.lastActiveSession as string,
    lastActiveChapter: data.lastActiveChapter as string,
    createdAt: (data.createdAt as Timestamp)?.toDate?.() ?? new Date(),
    updatedAt: (data.updatedAt as Timestamp)?.toDate?.() ?? new Date(),
  };
}

export async function getById(id: string): Promise<StudentDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function getAll(): Promise<StudentDoc[]> {
  const snap = await getDocs(collection(db, COLLECTION));
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function getByName(name: string): Promise<StudentDoc | null> {
  const q = query(collection(db, COLLECTION), where('name', '==', name));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const first = snap.docs[0];
  return toDoc(first.id, first.data());
}

export async function create(
  data: Omit<StudentDoc, 'id' | 'createdAt' | 'updatedAt'>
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

/**
 * Create a student document with a specific ID.
 * Uses setDoc instead of addDoc so the document ID is deterministic.
 */
export async function createWithId(
  id: string,
  data: Omit<StudentDoc, 'id' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  return withRetry(async () => {
    const now = Timestamp.now();
    await setDoc(doc(db, COLLECTION, id), {
      ...data,
      createdAt: now,
      updatedAt: now,
    });
  });
}

/**
 * Get a student by ID, or create a default one if it doesn't exist.
 * Useful for the hardcoded 'default-student' flow.
 */
export async function getOrCreate(
  id: string,
  defaults: Omit<StudentDoc, 'id' | 'createdAt' | 'updatedAt'>
): Promise<StudentDoc> {
  const existing = await getById(id);
  if (existing) return existing;

  await createWithId(id, defaults);
  // Read it back to get the full doc with timestamps
  const created = await getById(id);
  if (!created) throw new Error(`Failed to create student: ${id}`);
  return created;
}

export async function update(
  id: string,
  data: Partial<Omit<StudentDoc, 'id' | 'createdAt'>>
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
