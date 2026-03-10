/**
 * IndexedDB offline caching layer for Recallify.
 *
 * Stores: studentProfile, questions, conceptMastery, syncQueue
 * Database: 'recallify-cache'
 *
 * Requirements: 15.5, 15.6, 15.7
 */

import type {
  StudentProfile,
  QuestionDoc,
  ConceptMasteryDoc,
} from '@/types';

// ─── Database Constants ─────────────────────────────────────

const DB_NAME = 'recallify-cache';
const DB_VERSION = 1;

const STORES = {
  studentProfile: 'studentProfile',
  questions: 'questions',
  conceptMastery: 'conceptMastery',
  syncQueue: 'syncQueue',
} as const;

// ─── Sync Queue Types ───────────────────────────────────────

export interface SyncQueueItem {
  id: string;
  collection: string;
  operation: 'create' | 'update' | 'delete';
  docId: string;
  data?: Record<string, unknown>;
  createdAt: number;
}

// ─── Online/Offline Utilities ───────────────────────────────

let onlineListenersRegistered = false;
const statusCallbacks: Array<(online: boolean) => void> = [];

/** Returns current network connectivity status. */
export function isOnline(): boolean {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

/** Register a callback for online/offline status changes. Returns an unsubscribe function. */
export function onConnectivityChange(
  callback: (online: boolean) => void
): () => void {
  statusCallbacks.push(callback);

  if (!onlineListenersRegistered && typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      statusCallbacks.forEach((cb) => cb(true));
      // Attempt to flush sync queue when back online
      void flushSyncQueue();
    });
    window.addEventListener('offline', () => {
      statusCallbacks.forEach((cb) => cb(false));
    });
    onlineListenersRegistered = true;
  }

  return () => {
    const idx = statusCallbacks.indexOf(callback);
    if (idx !== -1) statusCallbacks.splice(idx, 1);
  };
}

// ─── IndexedDB Helpers ──────────────────────────────────────

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.studentProfile)) {
        db.createObjectStore(STORES.studentProfile, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.questions)) {
        db.createObjectStore(STORES.questions, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.conceptMastery)) {
        db.createObjectStore(STORES.conceptMastery, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.syncQueue)) {
        db.createObjectStore(STORES.syncQueue, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txPut<T>(storeName: string, value: T): Promise<void> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

function txGet<T>(storeName: string, key: string): Promise<T | undefined> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => {
          db.close();
          resolve(req.result as T | undefined);
        };
        req.onerror = () => {
          db.close();
          reject(req.error);
        };
      })
  );
}

function txGetAll<T>(storeName: string): Promise<T[]> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => {
          db.close();
          resolve(req.result as T[]);
        };
        req.onerror = () => {
          db.close();
          reject(req.error);
        };
      })
  );
}

function txDelete(storeName: string, key: string): Promise<void> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

function txClear(storeName: string): Promise<void> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

// ─── Student Profile Cache ──────────────────────────────────

interface CachedStudentProfile extends StudentProfile {
  id: string;
}

/** Cache a student profile for offline access. */
export async function cacheStudentProfile(
  studentId: string,
  profile: StudentProfile
): Promise<void> {
  await txPut<CachedStudentProfile>(STORES.studentProfile, {
    id: studentId,
    ...profile,
  });
}

/** Retrieve a cached student profile. */
export async function getCachedStudentProfile(
  studentId: string
): Promise<StudentProfile | undefined> {
  const cached = await txGet<CachedStudentProfile>(
    STORES.studentProfile,
    studentId
  );
  if (!cached) return undefined;
  const { id: _id, ...profile } = cached;
  return profile;
}

// ─── Question Cache ─────────────────────────────────────────

/** Cache a batch of questions for offline access. */
export async function cacheQuestions(
  questions: QuestionDoc[]
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.questions, 'readwrite');
    const store = tx.objectStore(STORES.questions);
    for (const q of questions) {
      store.put(q);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/** Retrieve a cached question by ID. */
export async function getCachedQuestion(
  questionId: string
): Promise<QuestionDoc | undefined> {
  return txGet<QuestionDoc>(STORES.questions, questionId);
}

/** Retrieve all cached questions. */
export async function getAllCachedQuestions(): Promise<QuestionDoc[]> {
  return txGetAll<QuestionDoc>(STORES.questions);
}

// ─── Concept Mastery Cache ──────────────────────────────────

/** Cache concept mastery records for offline access. */
export async function cacheConceptMastery(
  records: ConceptMasteryDoc[]
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.conceptMastery, 'readwrite');
    const store = tx.objectStore(STORES.conceptMastery);
    for (const r of records) {
      store.put(r);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/** Retrieve a cached concept mastery record by ID. */
export async function getCachedConceptMastery(
  id: string
): Promise<ConceptMasteryDoc | undefined> {
  return txGet<ConceptMasteryDoc>(STORES.conceptMastery, id);
}

/** Retrieve all cached concept mastery records. */
export async function getAllCachedConceptMastery(): Promise<
  ConceptMasteryDoc[]
> {
  return txGetAll<ConceptMasteryDoc>(STORES.conceptMastery);
}

// ─── Sync Queue ─────────────────────────────────────────────

/** Queue a write operation for background sync when offline. */
export async function enqueueSync(
  item: Omit<SyncQueueItem, 'id' | 'createdAt'>
): Promise<void> {
  const entry: SyncQueueItem = {
    ...item,
    id: `${item.collection}_${item.docId}_${Date.now()}`,
    createdAt: Date.now(),
  };
  await txPut<SyncQueueItem>(STORES.syncQueue, entry);
}

/** Get all pending sync queue items, ordered by creation time. */
export async function getPendingSyncItems(): Promise<SyncQueueItem[]> {
  const items = await txGetAll<SyncQueueItem>(STORES.syncQueue);
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

/** Remove a sync queue item after successful sync. */
export async function removeSyncItem(id: string): Promise<void> {
  await txDelete(STORES.syncQueue, id);
}

/** Clear all sync queue items. */
export async function clearSyncQueue(): Promise<void> {
  await txClear(STORES.syncQueue);
}

// ─── Background Sync ────────────────────────────────────────

import * as studentsService from '@/services/firestore/students';
import * as questionsService from '@/services/firestore/questions';
import * as conceptMasteryService from '@/services/firestore/conceptMastery';
import * as sessionsService from '@/services/firestore/sessions';
import * as answersService from '@/services/firestore/answers';

type FirestoreModule = {
  create: (data: Record<string, unknown>) => Promise<string>;
  update: (id: string, data: Record<string, unknown>) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

function getServiceForCollection(collectionName: string): FirestoreModule | null {
  const map: Record<string, FirestoreModule> = {
    students: studentsService as unknown as FirestoreModule,
    questions: questionsService as unknown as FirestoreModule,
    conceptMastery: conceptMasteryService as unknown as FirestoreModule,
    sessions: sessionsService as unknown as FirestoreModule,
    answers: answersService as unknown as FirestoreModule,
  };
  return map[collectionName] ?? null;
}

/**
 * Flush all pending sync queue items to Firestore.
 * Called automatically when connectivity is restored.
 * Items are processed in order; failed items remain in the queue.
 */
export async function flushSyncQueue(): Promise<void> {
  if (!isOnline()) return;

  const items = await getPendingSyncItems();

  for (const item of items) {
    const service = getServiceForCollection(item.collection);
    if (!service) {
      // Unknown collection — remove the stale item
      await removeSyncItem(item.id);
      continue;
    }

    try {
      switch (item.operation) {
        case 'create':
          if (item.data) {
            await service.create(item.data);
          }
          break;
        case 'update':
          if (item.data) {
            await service.update(item.docId, item.data);
          }
          break;
        case 'delete':
          await service.remove(item.docId);
          break;
      }
      await removeSyncItem(item.id);
    } catch {
      // Leave item in queue for next sync attempt
      break;
    }
  }
}

// ─── Cache Clearing ─────────────────────────────────────────

/** Clear all cached data (useful for logout or data reset). */
export async function clearAllCaches(): Promise<void> {
  await Promise.all([
    txClear(STORES.studentProfile),
    txClear(STORES.questions),
    txClear(STORES.conceptMastery),
    txClear(STORES.syncQueue),
  ]);
}
