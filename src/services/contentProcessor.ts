import * as pdfjsLib from 'pdfjs-dist';
import type {
  ContentMetadata,
  UploadResult,
  PageImage,
  ExtractedContent,
  QualityScore,
} from '@/types';
import { uploadPageImage, verifyStorageConnectivity } from './storage';
import * as chapters from './firestore/chapters';
import * as extractedContentDb from './firestore/extractedContent';
import { listChapterPages } from './storage';
import {
  extractContentFromImages,
  extractContentFromPDF,
  extractContentFromBase64Images,
  extractContentFromText,
  extractQAPairsFromText,
  computeQualityScore,
} from './geminiExtractor';
import { crawlUrl } from './webScraper';

// Configure pdf.js worker for browser environment (Vite bundles this correctly)
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.mjs',
  import.meta.url
).toString();

/** Default render scale for page-to-image conversion (1.5 ≈ 144 DPI). */
const DEFAULT_RENDER_SCALE = 1.5;

/**
 * Render a single PDF page to a PNG Blob using an off-screen canvas.
 */
async function renderPageToBlob(
  page: pdfjsLib.PDFPageProxy,
  scale = DEFAULT_RENDER_SCALE
): Promise<Blob> {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to get 2D canvas context');

  await page.render({ canvas, canvasContext: ctx, viewport }).promise;

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas toBlob returned null'))),
      'image/png'
    );
  });
}

/**
 * Extract all pages from a PDF File as PNG blobs.
 */
async function extractPagesFromFile(
  file: File
): Promise<{ pageNumber: number; blob: Blob }[]> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pages: { pageNumber: number; blob: Blob }[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const blob = await renderPageToBlob(page);
    pages.push({ pageNumber: i, blob });
  }

  return pages;
}

// ─── ContentProcessor implementation ────────────────────────

/**
 * Upload a PDF, extract its pages as images, and store them in Firebase Storage.
 *
 * Supports incremental content addition: if the chapter already has pages,
 * new pages are numbered starting after the existing ones.
 *
 * Updates chapter status to "processing" at the start, then "ready" on
 * success or "failed" on error.
 */
export async function uploadPDF(
  file: File,
  metadata: ContentMetadata
): Promise<UploadResult> {
  const { chapterId } = metadata;

  // 0. Quick Storage connectivity check — fails fast with a clear message
  await verifyStorageConnectivity();

  // 1. Set chapter status to "processing"
  await chapters.updateStatus(chapterId, 'processing');

  try {
    // 2. Determine page offset for incremental uploads
    let pageOffset = 0;
    try {
      const existingPages = await listChapterPages(chapterId);
      pageOffset = existingPages.length;
    } catch (listErr) {
      console.warn('[ContentProcessor] Could not list existing pages, starting from 0:', listErr);
    }

    // 3. Extract pages from the PDF
    const extractedPages = await extractPagesFromFile(file);

    // 4. Upload each page image to Firebase Storage
    const uploadedPages: PageImage[] = [];
    for (const { pageNumber, blob } of extractedPages) {
      const adjustedPageNumber = pageOffset + pageNumber;
      const pageImage = await uploadPageImage(chapterId, adjustedPageNumber, blob);
      uploadedPages.push(pageImage);
    }

    // 5. Update chapter with new page count and status "ready"
    const totalPageCount = pageOffset + extractedPages.length;
    await chapters.update(chapterId, {
      status: 'ready',
      pageCount: totalPageCount,
    });

    return {
      pdfId: chapterId,
      pageCount: extractedPages.length,
      storagePaths: uploadedPages.map((p) => p.storagePath),
      pageImages: uploadedPages,
    };
  } catch (error) {
    // 6. On failure, set status to "failed" and log the error
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[ContentProcessor] PDF upload failed for chapter ${chapterId}:`, message);

    await chapters.updateStatus(chapterId, 'failed').catch((updateErr) => {
      console.error('[ContentProcessor] Failed to update chapter status to failed:', updateErr);
    });

    throw error;
  }
}

/**
 * List all page images already stored for a chapter.
 */
export async function extractPages(chapterId: string): Promise<PageImage[]> {
  return listChapterPages(chapterId);
}

/**
 * Send page images to Gemini multimodal API for structured content extraction.
 *
 * Extracts ONLY information present in the images (no external info).
 * Validates the response structure and handles malformed responses.
 * Stores extracted content in Firestore tagged with subject/module/chapter.
 * Computes and stores a quality score.
 *
 * @param pageImages - Page images to extract content from
 * @param metadata - Optional subject/module/chapter identifiers for Firestore storage
 * @returns Extracted content with quality score
 */
export async function extractContent(
  pageImages: PageImage[],
  metadata?: ContentMetadata
): Promise<ExtractedContent> {
  const content = await extractContentFromImages(pageImages);

  // Store in Firestore if metadata is provided
  if (metadata) {
    const quality = computeQualityScore(content);

    // Group pages for storage — one document per extraction batch
    const pageNumbers = pageImages.map((p) => p.pageNumber);
    const sourcePageRef = pageNumbers.sort((a, b) => a - b).join(',');

    await extractedContentDb.create({
      chapterId: metadata.chapterId,
      pageNumber: pageNumbers[0] ?? 0,
      concepts: content.concepts,
      definitions: content.definitions,
      keywords: content.keywords,
      formulas: content.formulas,
      facts: content.facts,
      sourcePageRef,
      qualityScore: quality.score,
    });
  }

  return content;
}

/**
 * Render all pages of a PDF to base64-encoded PNG images entirely in-memory.
 * Uses pdf.js for rendering — no Firebase Storage involved.
 */
async function renderPDFToBase64Images(
  file: File,
  onProgress?: (rendered: number, total: number) => void
): Promise<{ base64: string; mimeType: string }[]> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const images: { base64: string; mimeType: string }[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const blob = await renderPageToBlob(page);
    // Convert blob to base64 in-memory
    const buffer = await blob.arrayBuffer();
    const uint8 = new Uint8Array(buffer);
    const CHUNK = 8192;
    let binary = '';
    for (let j = 0; j < uint8.length; j += CHUNK) {
      binary += String.fromCharCode(...uint8.subarray(j, j + CHUNK));
    }
    images.push({ base64: btoa(binary), mimeType: 'image/png' });
    onProgress?.(i, pdf.numPages);
  }

  return images;
}

/**
 * Extract content by sending the raw PDF file directly to Gemini.
 *
 * This bypasses the image-upload-fetch roundtrip entirely, avoiding CORS
 * issues and producing better results since Gemini reads the PDF natively.
 *
 * If the direct PDF approach fails (too large, empty result, or scanned
 * pages that Gemini can't read), automatically falls back to rendering
 * pages as images with pdf.js and sending those to Gemini in batches.
 * Everything stays in-memory — no Firebase Storage, no CORS.
 *
 * Stores extracted content in Firestore if metadata is provided.
 */
export async function extractContentFromFile(
  pdfFile: File,
  metadata?: ContentMetadata,
  onProgress?: (message: string, pct: number) => void
): Promise<ExtractedContent> {
  let content: ExtractedContent;

  try {
    // Try direct PDF approach first
    onProgress?.('Sending PDF to AI for content extraction…', 10);
    content = await extractContentFromPDF(pdfFile);
    console.log('[ContentProcessor] Direct PDF extraction succeeded');
  } catch (directErr) {
    // Fall back to page-by-page image extraction (in-memory, no CORS)
    console.warn('[ContentProcessor] Direct PDF extraction failed, falling back to image-based:', directErr);
    onProgress?.('Rendering pages for AI extraction…', 10);

    const images = await renderPDFToBase64Images(pdfFile, (rendered, total) => {
      const pct = 10 + Math.round((rendered / total) * 40);
      onProgress?.(`Rendered page ${rendered}/${total}…`, pct);
    });

    onProgress?.('Extracting content from page images…', 55);
    content = await extractContentFromBase64Images(images, (processed, total) => {
      const pct = 55 + Math.round((processed / total) * 40);
      onProgress?.(`Extracted ${processed}/${total} pages…`, pct);
    });
    console.log('[ContentProcessor] Image-based extraction completed');
  }

  if (metadata) {
    const quality = computeQualityScore(content);

    await extractedContentDb.create({
      chapterId: metadata.chapterId,
      pageNumber: 0,
      concepts: content.concepts,
      definitions: content.definitions,
      keywords: content.keywords,
      formulas: content.formulas,
      facts: content.facts,
      sourcePageRef: content.sourcePageRef || 'all',
      qualityScore: quality.score,
    });
  }

  return content;
}

/**
 * Validate extracted content quality using the shared quality scoring logic.
 */
export function validateExtraction(content: ExtractedContent): QualityScore {
  return computeQualityScore(content);
}


/**
 * Extract content from a URL by crawling it (and optionally sublinks),
 * sending the text to Gemini for structured extraction, and also
 * detecting any Q&A pairs on the page.
 *
 * Stores extracted content and Q&A pairs in Firestore if metadata is provided.
 */
export async function extractContentFromURL(
  url: string,
  metadata?: ContentMetadata,
  options?: {
    crawlSublinks?: boolean;
    maxPages?: number;
    onProgress?: (message: string, pct: number) => void;
  }
): Promise<{
  content: ExtractedContent;
  qaPairs: Array<{
    text: string;
    type: string;
    expectedAnswer: string;
    requiredKeywords: string[];
    difficulty: string;
    marksWeight: number;
    linkedConcepts: string[];
  }>;
  pagesCrawled: number;
}> {
  const { crawlSublinks = true, maxPages = 8, onProgress } = options ?? {};

  // 1. Crawl the URL (and sublinks if enabled)
  onProgress?.('Fetching web content…', 5);
  const pages = await crawlUrl(url, {
    maxDepth: crawlSublinks ? 1 : 0,
    maxPages,
    onProgress: (p) => {
      const pct = 5 + Math.round((p.fetched / Math.max(p.total, 1)) * 30);
      onProgress?.(`Fetched ${p.fetched} page(s)…`, pct);
    },
  });

  if (pages.length === 0) {
    throw new Error('Could not fetch any content from the URL. The site may be blocking access.');
  }

  // 2. Combine all page text
  const combinedText = pages
    .map((p) => `--- ${p.title} (${p.url}) ---\n${p.text}`)
    .join('\n\n');

  console.log(`[ContentProcessor] Crawled ${pages.length} pages, ${combinedText.length} chars total`);

  // 3. Extract structured content via Gemini
  onProgress?.('Extracting structured content with AI…', 40);
  const content = await extractContentFromText(combinedText, url);

  // 4. Extract Q&A pairs if present
  onProgress?.('Looking for Q&A pairs…', 70);
  const qaPairs = await extractQAPairsFromText(combinedText);
  console.log(`[ContentProcessor] Found ${qaPairs.length} Q&A pairs`);

  // 5. Store in Firestore if metadata provided
  if (metadata) {
    onProgress?.('Saving to database…', 85);
    const quality = computeQualityScore(content);

    await extractedContentDb.create({
      chapterId: metadata.chapterId,
      pageNumber: 0,
      concepts: content.concepts,
      definitions: content.definitions,
      keywords: content.keywords,
      formulas: content.formulas,
      facts: content.facts,
      sourcePageRef: url,
      qualityScore: quality.score,
    });
  }

  onProgress?.('Done', 100);

  return { content, qaPairs, pagesCrawled: pages.length };
}


/**
 * Smart import: crawl a URL, auto-detect hierarchy, create it in Firestore,
 * extract content per chapter, and detect Q&A pairs.
 *
 * This is the "hands-free" mode where the admin just pastes a URL and
 * the system figures out subject/module/chapter structure automatically.
 */
export async function smartImportFromURL(
  url: string,
  options?: {
    crawlSublinks?: boolean;
    maxPages?: number;
    onProgress?: (message: string, pct: number) => void;
  }
): Promise<{
  subjectId: string;
  chaptersProcessed: number;
  questionsFound: number;
  contentExtracted: boolean;
}> {
  const { crawlSublinks = true, maxPages = 12, onProgress } = options ?? {};

  // Dynamic import to avoid circular deps
  const { detectHierarchy, createHierarchyInFirestore } = await import('./hierarchyDetector');

  // 1. Crawl
  onProgress?.('Crawling website…', 5);
  const pages = await crawlUrl(url, {
    maxDepth: crawlSublinks ? 1 : 0,
    maxPages,
    onProgress: (p) => {
      const pct = 5 + Math.round((p.fetched / Math.max(p.total, 1)) * 15);
      onProgress?.(`Fetched ${p.fetched} page(s)…`, pct);
    },
  });

  if (pages.length === 0) {
    throw new Error('Could not fetch any content from the URL.');
  }

  // 2. Detect hierarchy
  onProgress?.('Analyzing content structure with AI…', 25);
  const detected = await detectHierarchy(pages);
  console.log(`[ContentProcessor] Detected: subject="${detected.subject}", ${detected.chapters.length} chapters`);

  // 3. Create hierarchy in Firestore
  onProgress?.('Creating subject hierarchy…', 35);
  const hierarchy = await createHierarchyInFirestore(detected);

  // 4. Extract content per chapter (or all at once if no chapter mapping)
  let totalQA = 0;
  let chaptersProcessed = 0;

  // Build a map of URL → page text for quick lookup
  const pageTextMap = new Map(pages.map((p) => [p.url, p]));

  // Process each detected chapter
  for (const [chapterUrl, { moduleId, chapterId }] of hierarchy.chapterMap) {
    const page = pageTextMap.get(chapterUrl);
    if (!page || page.text.length < 100) continue;

    chaptersProcessed++;
    const pct = 40 + Math.round((chaptersProcessed / Math.max(hierarchy.chapterMap.size, 1)) * 50);
    onProgress?.(`Processing chapter ${chaptersProcessed}/${hierarchy.chapterMap.size}…`, pct);

    try {
      // Extract structured content
      const content = await extractContentFromText(page.text, chapterUrl);
      const quality = computeQualityScore(content);

      await extractedContentDb.create({
        chapterId,
        pageNumber: 0,
        concepts: content.concepts,
        definitions: content.definitions,
        keywords: content.keywords,
        formulas: content.formulas,
        facts: content.facts,
        sourcePageRef: chapterUrl,
        qualityScore: quality.score,
      });

      // Extract Q&A pairs
      const qaPairs = await extractQAPairsFromText(page.text);
      if (qaPairs.length > 0) {
        const questionsDb = await import('./firestore/questions');
        for (const qa of qaPairs) {
          try {
            await questionsDb.create({
              chapterId,
              moduleId,
              subjectId: hierarchy.subjectId,
              text: qa.text,
              type: qa.type as import('@/types').QuestionType,
              expectedAnswer: qa.expectedAnswer,
              requiredKeywords: qa.requiredKeywords ?? [],
              difficulty: (qa.difficulty as 'easy' | 'medium' | 'hard') ?? 'medium',
              marksWeight: qa.marksWeight ?? 2,
              sourcePageRef: chapterUrl,
              linkedConcepts: qa.linkedConcepts ?? [],
            });
            totalQA++;
          } catch (err) {
            console.warn('[ContentProcessor] Failed to save Q&A pair:', err);
          }
        }
      }

      // Update chapter status
      await (await import('./firestore/chapters')).updateStatus(chapterId, 'ready');
    } catch (err) {
      console.warn(`[ContentProcessor] Failed to process chapter ${chapterUrl}:`, err);
    }
  }

  // 5. Process any pages that weren't mapped to specific chapters
  const unmappedPages = pages.filter((p) => !hierarchy.chapterMap.has(p.url) && p.text.length > 100);
  if (unmappedPages.length > 0 && hierarchy.defaultChapterId) {
    onProgress?.('Processing remaining content…', 92);
    const combinedText = unmappedPages.map((p) => p.text).join('\n\n');
    try {
      const content = await extractContentFromText(combinedText, url);
      const quality = computeQualityScore(content);
      await extractedContentDb.create({
        chapterId: hierarchy.defaultChapterId,
        pageNumber: 0,
        concepts: content.concepts,
        definitions: content.definitions,
        keywords: content.keywords,
        formulas: content.formulas,
        facts: content.facts,
        sourcePageRef: url,
        qualityScore: quality.score,
      });
    } catch (err) {
      console.warn('[ContentProcessor] Failed to process unmapped pages:', err);
    }
  }

  onProgress?.('Done', 100);

  return {
    subjectId: hierarchy.subjectId,
    chaptersProcessed,
    questionsFound: totalQA,
    contentExtracted: chaptersProcessed > 0,
  };
}
