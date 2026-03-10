import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ConfigDoc } from '@/types';
import { withRetry } from './retry';

const COLLECTION = 'config';

function toDoc(id: string, data: Record<string, unknown>): ConfigDoc {
  return {
    id,
    value: data.value as string,
    updatedAt: (data.updatedAt as Timestamp)?.toDate?.() ?? new Date(),
  };
}

export async function getConfig(key: string): Promise<ConfigDoc | null> {
  const snap = await getDoc(doc(db, COLLECTION, key));
  if (!snap.exists()) return null;
  return toDoc(snap.id, snap.data());
}

export async function setConfig(key: string, value: string): Promise<void> {
  return withRetry(async () => {
    await setDoc(doc(db, COLLECTION, key), {
      value,
      updatedAt: Timestamp.now(),
    });
  });
}

export async function remove(key: string): Promise<void> {
  return withRetry(async () => {
    await deleteDoc(doc(db, COLLECTION, key));
  });
}
