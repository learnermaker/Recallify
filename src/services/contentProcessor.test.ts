import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PageImage, ContentMetadata } from '@/types';

// ─── Mocks ──────────────────────────────────────────────────

// Mock pdfjs-dist — simulate extractPagesFromFile behavior by controlling
// getDocument to return a fake PDF with pages that render to blobs.
// Since we're in a node environment (no DOM), we also need to mock
// document.createElement for the canvas rendering path.
const mockGetDocument = vi.fn();
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: (...args: unknown[]) => mockGetDocument(...args),
}));

// Mock storage
const mockUploadPageImage = vi.fn();
const mockListChapterPages = vi.fn();
const mockVerifyStorageConnectivity = vi.fn();
vi.mock('./storage', () => ({
  uploadPageImage: (...args: unknown[]) => mockUploadPageImage(...args),
  listChapterPages: (...args: unknown[]) => mockListChapterPages(...args),
  verifyStorageConnectivity: (...args: unknown[]) => mockVerifyStorageConnectivity(...args),
}));

// Mock chapters firestore
const mockUpdateStatus = vi.fn();
const mockUpdateChapter = vi.fn();
vi.mock('./firestore/chapters', () => ({
  updateStatus: (...args: unknown[]) => mockUpdateStatus(...args),
  update: (...args: unknown[]) => mockUpdateChapter(...args),
}));

// Mock extractedContent firestore
const mockCreateExtractedContent = vi.fn();
vi.mock('./firestore/extractedContent', () => ({
  create: (...args: unknown[]) => mockCreateExtractedContent(...args),
}));

// Mock geminiExtractor
const mockExtractContentFromImages = vi.fn();
const mockComputeQualityScore = vi.fn();
vi.mock('./geminiExtractor', () => ({
  extractContentFromImages: (...args: unknown[]) => mockExtractContentFromImages(...args),
  computeQualityScore: (...args: unknown[]) => mockComputeQualityScore(...args),
}));

import { uploadPDF, extractContent, validateExtraction } from './contentProcessor';

// ─── Helpers ────────────────────────────────────────────────

function makeFakeFile(name = 'test.pdf'): File {
  return new File(['fake-pdf-content'], name, { type: 'application/pdf' });
}

function makePageImage(pageNumber: number): PageImage {
  return {
    pageNumber,
    storagePath: `pdfs/ch-1/pages/page-${String(pageNumber).padStart(3, '0')}.png`,
    downloadUrl: `https://storage.example.com/page-${pageNumber}.png`,
  };
}

/**
 * Set up pdfjs-dist mock to simulate a PDF with the given number of pages.
 * Also mocks `document.createElement` to produce a fake canvas that yields a Blob.
 */
function setupPdfMock(numPages: number) {
  const fakePage = {
    getViewport: () => ({ width: 100, height: 100 }),
    render: () => ({ promise: Promise.resolve() }),
  };

  mockGetDocument.mockReturnValue({
    promise: Promise.resolve({
      numPages,
      getPage: () => Promise.resolve(fakePage),
    }),
  });

  // Mock document.createElement to return a fake canvas
  const mockCanvas = {
    width: 0,
    height: 0,
    getContext: () => ({}),
    toBlob: (cb: (blob: Blob | null) => void) => cb(new Blob(['img'], { type: 'image/png' })),
  };

  // Use globalThis to define document in node environment
  if (typeof globalThis.document === 'undefined') {
    (globalThis as Record<string, unknown>).document = {
      createElement: () => mockCanvas,
    };
  } else {
    vi.spyOn(document, 'createElement').mockReturnValue(mockCanvas as unknown as HTMLElement);
  }
}

// ─── Status Transition Tests (Req 1.5, 1.7) ────────────────

describe('uploadPDF – status transitions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets status to "processing" then "ready" on success', async () => {
    setupPdfMock(1);
    mockListChapterPages.mockResolvedValue([]);
    mockUploadPageImage.mockResolvedValue(makePageImage(1));
    mockUpdateStatus.mockResolvedValue(undefined);
    mockUpdateChapter.mockResolvedValue(undefined);

    const result = await uploadPDF(makeFakeFile(), {
      subjectId: 'sub-1',
      moduleId: 'mod-1',
      chapterId: 'ch-1',
    });

    // First call: set to "processing"
    expect(mockUpdateStatus).toHaveBeenCalledWith('ch-1', 'processing');
    // Then update with "ready" status and page count
    expect(mockUpdateChapter).toHaveBeenCalledWith('ch-1', {
      status: 'ready',
      pageCount: 1,
    });
    expect(result.pdfId).toBe('ch-1');
    expect(result.pageCount).toBe(1);
  });

  it('sets status to "failed" when page extraction throws', async () => {
    mockGetDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: () => Promise.reject(new Error('Corrupt page')),
      }),
    });

    mockUpdateStatus.mockResolvedValue(undefined);
    mockListChapterPages.mockResolvedValue([]);

    await expect(
      uploadPDF(makeFakeFile(), {
        subjectId: 'sub-1',
        moduleId: 'mod-1',
        chapterId: 'ch-1',
      })
    ).rejects.toThrow('Corrupt page');

    // First call: "processing", second call: "failed"
    expect(mockUpdateStatus).toHaveBeenNthCalledWith(1, 'ch-1', 'processing');
    expect(mockUpdateStatus).toHaveBeenNthCalledWith(2, 'ch-1', 'failed');
  });

  it('sets status to "failed" when storage upload throws', async () => {
    setupPdfMock(1);
    mockListChapterPages.mockResolvedValue([]);
    mockUploadPageImage.mockRejectedValue(new Error('Storage unavailable'));
    mockUpdateStatus.mockResolvedValue(undefined);

    await expect(
      uploadPDF(makeFakeFile(), {
        subjectId: 'sub-1',
        moduleId: 'mod-1',
        chapterId: 'ch-1',
      })
    ).rejects.toThrow('Storage unavailable');

    expect(mockUpdateStatus).toHaveBeenNthCalledWith(1, 'ch-1', 'processing');
    expect(mockUpdateStatus).toHaveBeenNthCalledWith(2, 'ch-1', 'failed');
  });
});

// ─── Incremental Content Addition Tests (Req 1.6) ──────────

describe('uploadPDF – incremental content addition', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offsets page numbers when chapter already has pages', async () => {
    setupPdfMock(2);

    // Chapter already has 3 pages
    mockListChapterPages.mockResolvedValue([
      makePageImage(1),
      makePageImage(2),
      makePageImage(3),
    ]);
    mockUploadPageImage.mockImplementation((_chId: string, pageNum: number) =>
      Promise.resolve(makePageImage(pageNum))
    );
    mockUpdateStatus.mockResolvedValue(undefined);
    mockUpdateChapter.mockResolvedValue(undefined);

    const result = await uploadPDF(makeFakeFile(), {
      subjectId: 'sub-1',
      moduleId: 'mod-1',
      chapterId: 'ch-1',
    });

    // New pages should be numbered 4 and 5 (offset=3, pages 1,2 → 4,5)
    expect(mockUploadPageImage).toHaveBeenCalledWith('ch-1', 4, expect.any(Blob));
    expect(mockUploadPageImage).toHaveBeenCalledWith('ch-1', 5, expect.any(Blob));

    // Total page count = existing 3 + new 2 = 5
    expect(mockUpdateChapter).toHaveBeenCalledWith('ch-1', {
      status: 'ready',
      pageCount: 5,
    });
    expect(result.pageCount).toBe(2); // pages extracted from this PDF
  });

  it('starts from page 1 when chapter has no existing pages', async () => {
    setupPdfMock(1);
    mockListChapterPages.mockResolvedValue([]);
    mockUploadPageImage.mockResolvedValue(makePageImage(1));
    mockUpdateStatus.mockResolvedValue(undefined);
    mockUpdateChapter.mockResolvedValue(undefined);

    await uploadPDF(makeFakeFile(), {
      subjectId: 'sub-1',
      moduleId: 'mod-1',
      chapterId: 'ch-1',
    });

    expect(mockUploadPageImage).toHaveBeenCalledWith('ch-1', 1, expect.any(Blob));
    expect(mockUpdateChapter).toHaveBeenCalledWith('ch-1', {
      status: 'ready',
      pageCount: 1,
    });
  });
});

// ─── extractContent Tests (Req 1.3, 17.7) ──────────────────

describe('extractContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('stores extracted content in Firestore when metadata is provided', async () => {
    const fakeContent = {
      concepts: [{ name: 'A', description: 'desc' }],
      definitions: [],
      keywords: ['kw1'],
      formulas: [],
      facts: [],
      sourcePageRef: '1',
    };
    mockExtractContentFromImages.mockResolvedValue(fakeContent);
    mockComputeQualityScore.mockReturnValue({ score: 0.5, issues: [] });
    mockCreateExtractedContent.mockResolvedValue('doc-1');

    const metadata: ContentMetadata = {
      subjectId: 'sub-1',
      moduleId: 'mod-1',
      chapterId: 'ch-1',
    };

    const result = await extractContent([makePageImage(1)], metadata);

    expect(mockCreateExtractedContent).toHaveBeenCalledTimes(1);
    expect(mockCreateExtractedContent).toHaveBeenCalledWith(
      expect.objectContaining({
        chapterId: 'ch-1',
        qualityScore: 0.5,
      })
    );
    expect(result).toBe(fakeContent);
  });

  it('does not store in Firestore when no metadata is provided', async () => {
    const fakeContent = {
      concepts: [],
      definitions: [],
      keywords: [],
      formulas: [],
      facts: [],
      sourcePageRef: '',
    };
    mockExtractContentFromImages.mockResolvedValue(fakeContent);

    await extractContent([makePageImage(1)]);

    expect(mockCreateExtractedContent).not.toHaveBeenCalled();
  });
});

// ─── validateExtraction Tests ───────────────────────────────

describe('validateExtraction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('delegates to computeQualityScore', () => {
    mockComputeQualityScore.mockReturnValue({ score: 0.8, issues: ['No formulas extracted'] });

    const result = validateExtraction({
      concepts: [{ name: 'A', description: 'a' }],
      definitions: [],
      keywords: [],
      formulas: [],
      facts: [],
      sourcePageRef: '1',
    });

    expect(result.score).toBe(0.8);
    expect(result.issues).toContain('No formulas extracted');
    expect(mockComputeQualityScore).toHaveBeenCalledTimes(1);
  });
});
