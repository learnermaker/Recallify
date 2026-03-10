import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock firebase/firestore
const mockGetDoc = vi.fn();
const mockGetDocs = vi.fn();
const mockAddDoc = vi.fn();
const mockUpdateDoc = vi.fn();
const mockDeleteDoc = vi.fn();
const mockDoc = vi.fn();
const mockCollection = vi.fn();
const mockQuery = vi.fn();
const mockWhere = vi.fn();

vi.mock('firebase/firestore', () => ({
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
  addDoc: (...args: unknown[]) => mockAddDoc(...args),
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  deleteDoc: (...args: unknown[]) => mockDeleteDoc(...args),
  doc: (...args: unknown[]) => mockDoc(...args),
  collection: (...args: unknown[]) => mockCollection(...args),
  query: (...args: unknown[]) => mockQuery(...args),
  where: (...args: unknown[]) => mockWhere(...args),
  Timestamp: {
    now: () => ({ toDate: () => new Date('2025-01-01') }),
    fromDate: (d: Date) => ({ toDate: () => d }),
  },
}));

vi.mock('@/lib/firebase', () => ({
  db: {},
}));

// Mock retry to execute immediately (no delays)
vi.mock('./retry', () => ({
  withRetry: <T>(fn: () => Promise<T>) => fn(),
}));

import { getById, getAll, getByName, create, update, remove } from './students';

function makeSnap(id: string, data: Record<string, unknown>, exists = true) {
  return {
    id,
    exists: () => exists,
    data: () => data,
  };
}

const sampleData = {
  name: 'Aarav',
  enrolledSubjects: ['math', 'science'],
  overallReadiness: 72,
  lastActiveSession: 'sess-1',
  lastActiveChapter: 'ch-1',
  createdAt: { toDate: () => new Date('2025-01-01') },
  updatedAt: { toDate: () => new Date('2025-01-02') },
};

describe('students firestore service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getById', () => {
    it('returns student doc when found', async () => {
      mockGetDoc.mockResolvedValue(makeSnap('s1', sampleData));
      const result = await getById('s1');
      expect(result).not.toBeNull();
      expect(result!.id).toBe('s1');
      expect(result!.name).toBe('Aarav');
      expect(result!.enrolledSubjects).toEqual(['math', 'science']);
    });

    it('returns null when not found', async () => {
      mockGetDoc.mockResolvedValue(makeSnap('s1', {}, false));
      const result = await getById('s1');
      expect(result).toBeNull();
    });
  });

  describe('getAll', () => {
    it('returns all student docs', async () => {
      mockGetDocs.mockResolvedValue({
        docs: [
          makeSnap('s1', sampleData),
          makeSnap('s2', { ...sampleData, name: 'Priya' }),
        ],
      });
      const results = await getAll();
      expect(results).toHaveLength(2);
      expect(results[0].name).toBe('Aarav');
      expect(results[1].name).toBe('Priya');
    });
  });

  describe('getByName', () => {
    it('returns student when found by name', async () => {
      mockGetDocs.mockResolvedValue({
        empty: false,
        docs: [makeSnap('s1', sampleData)],
      });
      const result = await getByName('Aarav');
      expect(result).not.toBeNull();
      expect(result!.name).toBe('Aarav');
    });

    it('returns null when no match', async () => {
      mockGetDocs.mockResolvedValue({ empty: true, docs: [] });
      const result = await getByName('Nobody');
      expect(result).toBeNull();
    });
  });

  describe('create', () => {
    it('creates a student and returns the id', async () => {
      mockAddDoc.mockResolvedValue({ id: 'new-id' });
      const id = await create({
        name: 'Aarav',
        enrolledSubjects: ['math'],
        overallReadiness: 0,
        lastActiveSession: '',
        lastActiveChapter: '',
      });
      expect(id).toBe('new-id');
      expect(mockAddDoc).toHaveBeenCalledTimes(1);
    });
  });

  describe('update', () => {
    it('calls updateDoc with provided fields', async () => {
      mockUpdateDoc.mockResolvedValue(undefined);
      await update('s1', { name: 'Updated' });
      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    });
  });

  describe('remove', () => {
    it('calls deleteDoc', async () => {
      mockDeleteDoc.mockResolvedValue(undefined);
      await remove('s1');
      expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
    });
  });
});
