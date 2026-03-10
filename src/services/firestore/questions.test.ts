import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetDoc = vi.fn();
const mockGetDocs = vi.fn();
const mockAddDoc = vi.fn();
const mockUpdateDoc = vi.fn();
const mockDeleteDoc = vi.fn();
const mockDoc = vi.fn();
const mockCollection = vi.fn();
const mockQuery = vi.fn();
const mockWhere = vi.fn();
const mockDocumentId = vi.fn().mockReturnValue('__docId__');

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
  documentId: () => mockDocumentId(),
  Timestamp: {
    now: () => ({ toDate: () => new Date('2025-01-01') }),
    fromDate: (d: Date) => ({ toDate: () => d }),
  },
}));

vi.mock('@/lib/firebase', () => ({
  db: {},
}));

vi.mock('./retry', () => ({
  withRetry: <T>(fn: () => Promise<T>) => fn(),
}));

import { getByIds, getById, create, remove } from './questions';

function makeQuestionSnap(id: string) {
  return {
    id,
    exists: () => true,
    data: () => ({
      chapterId: 'ch-1',
      moduleId: 'mod-1',
      subjectId: 'sub-1',
      text: `Question ${id}`,
      type: 'mcq',
      expectedAnswer: 'answer',
      requiredKeywords: ['key1'],
      difficulty: 'easy',
      marksWeight: 2,
      sourcePageRef: 'page-1',
      linkedConcepts: ['concept-1'],
      createdAt: { toDate: () => new Date('2025-01-01') },
      updatedAt: { toDate: () => new Date('2025-01-01') },
    }),
  };
}

describe('questions firestore service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getById', () => {
    it('returns question when found', async () => {
      mockGetDoc.mockResolvedValue(makeQuestionSnap('q1'));
      const result = await getById('q1');
      expect(result).not.toBeNull();
      expect(result!.id).toBe('q1');
      expect(result!.type).toBe('mcq');
    });

    it('returns null when not found', async () => {
      mockGetDoc.mockResolvedValue({ id: 'q1', exists: () => false, data: () => ({}) });
      const result = await getById('q1');
      expect(result).toBeNull();
    });
  });

  describe('getByIds (batch read)', () => {
    it('returns empty array for empty ids', async () => {
      const result = await getByIds([]);
      expect(result).toEqual([]);
      expect(mockGetDocs).not.toHaveBeenCalled();
    });

    it('fetches questions in a single batch for ≤10 ids', async () => {
      const ids = ['q1', 'q2', 'q3'];
      mockGetDocs.mockResolvedValue({
        docs: ids.map((id) => makeQuestionSnap(id)),
      });

      const result = await getByIds(ids);
      expect(result).toHaveLength(3);
      expect(mockGetDocs).toHaveBeenCalledTimes(1);
      expect(result.map((r) => r.id)).toEqual(['q1', 'q2', 'q3']);
    });

    it('splits into chunks of 10 for >10 ids', async () => {
      const ids = Array.from({ length: 15 }, (_, i) => `q${i}`);

      // First batch: 10 items
      mockGetDocs
        .mockResolvedValueOnce({
          docs: ids.slice(0, 10).map((id) => makeQuestionSnap(id)),
        })
        // Second batch: 5 items
        .mockResolvedValueOnce({
          docs: ids.slice(10).map((id) => makeQuestionSnap(id)),
        });

      const result = await getByIds(ids);
      expect(result).toHaveLength(15);
      expect(mockGetDocs).toHaveBeenCalledTimes(2);
    });
  });

  describe('create', () => {
    it('creates a question and returns the id', async () => {
      mockAddDoc.mockResolvedValue({ id: 'new-q' });
      const id = await create({
        chapterId: 'ch-1',
        moduleId: 'mod-1',
        subjectId: 'sub-1',
        text: 'What is X?',
        type: 'short-answer-definition',
        expectedAnswer: 'X is...',
        requiredKeywords: ['X'],
        difficulty: 'easy',
        marksWeight: 2,
        sourcePageRef: 'page-1',
        linkedConcepts: ['concept-1'],
      });
      expect(id).toBe('new-q');
    });
  });

  describe('remove', () => {
    it('calls deleteDoc', async () => {
      mockDeleteDoc.mockResolvedValue(undefined);
      await remove('q1');
      expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
    });
  });
});
