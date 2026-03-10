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
import type { ExtractedContentDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'extractedContent';

function toDoc(id: string, data: Record<string, unknown>): ExtractedContentDoc {
  return {
    id,
    chapterId: data.chapterId as string,
    pageNumber: data.pageNumber as number,
    concepts: data.concepts as ExtractedContentDoc['concepts'],
    definitions: data.definitions as ExtractedContentDoc['definitions'],
    keywords: data.keywords as string[],
    formulas: data.formulas as ExtractedContentDoc['formulas'],
    facts: data.facts as string[],
    sourcePageRef: data.sourcePageRef as string,
    qualityScore: data.qualityScore as number,
    extractedAt: (data.extractedAt as Timestamp)?.toDate?.() ?? new Date(),
  };
}

export async function getById(
  id: string
): Promise<ExtractedContentDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function getByChapterId(
  chapterId: string
): Promise<ExtractedContentDoc[]> {
  const q = query(
    collection(db, COLLECTION),
    where('chapterId', '==', chapterId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => toDoc(d.id, d.data()));
}

export async function create(
  data: Omit<ExtractedContentDoc, 'id' | 'extractedAt'>
): Promise<string> {
  return withRetry(async () => {
    const ref = await addDoc(collection(db, COLLECTION), {
      ...data,
      extractedAt: Timestamp.now(),
    });
    return ref.id;
  });
}

export async function update(
  id: string,
  data: Partial<Omit<ExtractedContentDoc, 'id' | 'extractedAt'>>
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
