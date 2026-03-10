import { GoogleGenerativeAI, type GenerativeModel } from '@google/generative-ai';
import type {
  PageImage,
  ExtractedContent,
  Concept,
  Definition,
  Formula,
  QualityScore,
} from '@/types';
import { getConfig } from './firestore/config';

const MODEL_NAME = 'gemini-2.5-flash';

/**
 * Structured extraction prompt sent to Gemini multimodal API.
 * Instructs the model to extract ONLY information visible in the document.
 */
const EXTRACTION_PROMPT = `You are a precise content extraction assistant for ICSE Class 10 textbooks.
Analyze the provided textbook document/page(s) and extract ONLY the information that is directly visible.
Do NOT add any external information, inferences, or knowledge beyond what is shown.

Return a JSON object with exactly these fields:
{
  "concepts": [{"name": "concept name", "description": "brief description as shown in the text"}],
  "definitions": [{"term": "term", "definition": "exact definition from the text"}],
  "keywords": ["keyword1", "keyword2"],
  "formulas": [{"name": "formula name", "expression": "the formula/equation as written"}],
  "facts": ["fact statement 1", "fact statement 2"]
}

Rules:
- Extract concepts: main topics, principles, or ideas discussed on the page
- Extract definitions: any term that is explicitly defined in the text
- Extract keywords: important subject-specific terms mentioned on the page
- Extract formulas: any mathematical formulas, equations, or chemical equations shown
- Extract facts: specific factual statements, dates, figures, or data points
- If a category has no items on this page, use an empty array
- Keep descriptions concise but accurate to the source material
- Do NOT paraphrase excessively — stay faithful to the original text
- Return ONLY valid JSON, no markdown fences or extra text`;

let cachedModel: GenerativeModel | null = null;
let cachedApiKey: string | null = null;

/**
 * Retrieve the Gemini API key from Firestore config.
 */
export async function getGeminiApiKey(): Promise<string> {
  const configDoc = await getConfig('gemini-api-key');
  if (!configDoc?.value) {
    throw new Error('Gemini API key not configured. Please set it in the admin panel.');
  }
  return configDoc.value;
}

/**
 * Get or create a cached Gemini GenerativeModel instance.
 * Uses responseMimeType to force valid JSON output.
 */
async function getModel(): Promise<GenerativeModel> {
  const apiKey = await getGeminiApiKey();
  if (cachedModel && cachedApiKey === apiKey) return cachedModel;

  const genAI = new GoogleGenerativeAI(apiKey);
  cachedModel = genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: {
      responseMimeType: 'application/json',
    },
  });
  cachedApiKey = apiKey;
  return cachedModel;
}

/**
 * Fetch image bytes from a download URL and return as base64 with MIME type.
 */
async function fetchImageAsBase64(downloadUrl: string): Promise<{ base64: string; mimeType: string }> {
  const response = await fetch(downloadUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch image: ${response.status} ${response.statusText}`);
  }
  const blob = await response.blob();
  const arrayBuffer = await blob.arrayBuffer();
  const uint8Array = new Uint8Array(arrayBuffer);
  const base64 = btoa(String.fromCharCode(...uint8Array));
  const mimeType = blob.type || 'image/png';
  return { base64, mimeType };
}

/**
 * Raw response shape expected from Gemini before validation.
 */
interface RawExtractionResponse {
  concepts?: unknown[];
  definitions?: unknown[];
  keywords?: unknown[];
  formulas?: unknown[];
  facts?: unknown[];
}

/**
 * Parse and validate the Gemini response JSON into ExtractedContent fields.
 * Handles malformed responses gracefully by falling back to empty arrays.
 */
export function parseGeminiResponse(responseText: string): Omit<ExtractedContent, 'sourcePageRef'> {
  let cleaned = responseText.trim();

  // Strip markdown code fences if present
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }

  let parsed: RawExtractionResponse;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    console.warn('[GeminiExtractor] Failed to parse response as JSON, returning empty content');
    return { concepts: [], definitions: [], keywords: [], formulas: [], facts: [] };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    console.warn('[GeminiExtractor] Response is not a JSON object, returning empty content');
    return { concepts: [], definitions: [], keywords: [], formulas: [], facts: [] };
  }

  return {
    concepts: validateConcepts(parsed.concepts),
    definitions: validateDefinitions(parsed.definitions),
    keywords: validateKeywords(parsed.keywords),
    formulas: validateFormulas(parsed.formulas),
    facts: validateFacts(parsed.facts),
  };
}

function validateConcepts(raw: unknown): Concept[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is Concept =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Concept).name === 'string' &&
      typeof (item as Concept).description === 'string'
  );
}

function validateDefinitions(raw: unknown): Definition[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is Definition =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Definition).term === 'string' &&
      typeof (item as Definition).definition === 'string'
  );
}

function validateKeywords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

function validateFormulas(raw: unknown): Formula[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is Formula =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Formula).name === 'string' &&
      typeof (item as Formula).expression === 'string'
  );
}

function validateFacts(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

/**
 * Compute a quality score (0–1) for extracted content.
 *
 * Scoring heuristic:
 * - Core categories (concepts, definitions, keywords) are weighted higher
 * - Optional categories (formulas, facts) contribute but don't penalise when empty
 * - Having ≥3 items in a category gives full credit, fewer gives proportional credit
 */
export function computeQualityScore(content: Omit<ExtractedContent, 'sourcePageRef'>): QualityScore {
  const issues: string[] = [];

  // Core categories — expected in most textbook pages
  const coreCategories = [
    { name: 'concepts', items: content.concepts, weight: 0.3 },
    { name: 'definitions', items: content.definitions, weight: 0.25 },
    { name: 'keywords', items: content.keywords, weight: 0.25 },
  ];

  // Optional categories — may legitimately be empty for many subjects
  const optionalCategories = [
    { name: 'formulas', items: content.formulas, weight: 0.1 },
    { name: 'facts', items: content.facts, weight: 0.1 },
  ];

  let totalScore = 0;

  for (const cat of coreCategories) {
    if (cat.items.length === 0) {
      issues.push(`No ${cat.name} extracted`);
    } else {
      totalScore += Math.min(1, cat.items.length / 3) * cat.weight;
    }
  }

  for (const cat of optionalCategories) {
    if (cat.items.length > 0) {
      totalScore += Math.min(1, cat.items.length / 3) * cat.weight;
    }
    // No issue logged for empty optional categories
  }

  return {
    score: Math.round(totalScore * 100) / 100,
    issues,
  };
}

/**
 * Convert a File/Blob to base64 string.
 */
async function blobToBase64(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer();
  const uint8Array = new Uint8Array(arrayBuffer);
  // Process in chunks to avoid call stack overflow on large files
  const CHUNK_SIZE = 8192;
  let binary = '';
  for (let i = 0; i < uint8Array.length; i += CHUNK_SIZE) {
    const chunk = uint8Array.subarray(i, i + CHUNK_SIZE);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Send a raw PDF file directly to Gemini for content extraction.
 *
 * Gemini 2.5 Flash natively supports application/pdf, so we skip the
 * render-to-image → upload-to-storage → fetch-back roundtrip entirely.
 * This avoids CORS issues and produces better extraction quality since
 * Gemini reads the PDF text layer directly.
 *
 * If the PDF is too large for inline data (>15MB) this will throw,
 * and callers should fall back to the image-based approach.
 */
export async function extractContentFromPDF(
  pdfFile: File
): Promise<ExtractedContent> {
  const MAX_INLINE_SIZE = 15 * 1024 * 1024; // 15MB
  if (pdfFile.size > MAX_INLINE_SIZE) {
    throw new Error(`PDF too large for inline extraction (${(pdfFile.size / 1024 / 1024).toFixed(1)}MB). Will use page-by-page extraction.`);
  }

  const model = await getModel();
  const base64 = await blobToBase64(pdfFile);

  console.log(`[GeminiExtractor] Sending PDF (${(pdfFile.size / 1024 / 1024).toFixed(1)}MB) directly to Gemini…`);

  const result = await model.generateContent([
    {
      inlineData: {
        data: base64,
        mimeType: 'application/pdf',
      },
    },
    { text: EXTRACTION_PROMPT },
  ]);

  const responseText = result.response.text();
  console.log(`[GeminiExtractor] Raw PDF response (first 500 chars):`, responseText.slice(0, 500));

  const parsed = parseGeminiResponse(responseText);

  // Check if extraction actually produced content
  const totalItems = parsed.concepts.length + parsed.definitions.length +
    parsed.keywords.length + parsed.formulas.length + parsed.facts.length;
  if (totalItems === 0) {
    throw new Error('PDF extraction returned empty content — Gemini may not have been able to read the scanned pages.');
  }

  return {
    ...parsed,
    sourcePageRef: 'all',
  };
}

/**
 * Extract content from pre-rendered page images (base64-encoded).
 *
 * This is the fallback for scanned PDFs or large files where sending
 * the raw PDF doesn't work well. Pages are sent in batches to stay
 * within API limits. All data stays in-memory (no Storage, no CORS).
 */
export async function extractContentFromBase64Images(
  images: { base64: string; mimeType: string }[],
  onProgress?: (processed: number, total: number) => void
): Promise<ExtractedContent> {
  if (images.length === 0) {
    return { concepts: [], definitions: [], keywords: [], formulas: [], facts: [], sourcePageRef: '' };
  }

  const model = await getModel();
  const BATCH_SIZE = 3;
  const allConcepts: Concept[] = [];
  const allDefinitions: Definition[] = [];
  const allKeywords: Set<string> = new Set();
  const allFormulas: Formula[] = [];
  const allFacts: string[] = [];

  for (let i = 0; i < images.length; i += BATCH_SIZE) {
    const batch = images.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(images.length / BATCH_SIZE);

    console.log(`[GeminiExtractor] Processing image batch ${batchNum}/${totalBatches} (pages ${i + 1}-${Math.min(i + BATCH_SIZE, images.length)})`);

    const imageParts = batch.map((img) => ({
      inlineData: { data: img.base64, mimeType: img.mimeType },
    }));

    const result = await model.generateContent([
      ...imageParts,
      { text: EXTRACTION_PROMPT },
    ]);

    const responseText = result.response.text();
    console.log(`[GeminiExtractor] Batch ${batchNum} response (first 300 chars):`, responseText.slice(0, 300));

    const parsed = parseGeminiResponse(responseText);
    allConcepts.push(...parsed.concepts);
    allDefinitions.push(...parsed.definitions);
    parsed.keywords.forEach((kw) => allKeywords.add(kw));
    allFormulas.push(...parsed.formulas);
    allFacts.push(...parsed.facts);

    onProgress?.(Math.min(i + BATCH_SIZE, images.length), images.length);
  }

  return {
    concepts: allConcepts,
    definitions: allDefinitions,
    keywords: [...allKeywords],
    formulas: allFormulas,
    facts: allFacts,
    sourcePageRef: `1-${images.length}`,
  };
}

/**
 * Send page images to Gemini multimodal API and extract structured content.
 *
 * Processes images in batches (up to 4 per request) to stay within API limits.
 * Merges results across batches and deduplicates keywords.
 *
 * @deprecated Prefer extractContentFromPDF which sends the PDF directly.
 */
export async function extractContentFromImages(
  pageImages: PageImage[]
): Promise<ExtractedContent> {
  if (pageImages.length === 0) {
    return { concepts: [], definitions: [], keywords: [], formulas: [], facts: [], sourcePageRef: '' };
  }

  const model = await getModel();
  const BATCH_SIZE = 4;
  const allConcepts: Concept[] = [];
  const allDefinitions: Definition[] = [];
  const allKeywords: Set<string> = new Set();
  const allFormulas: Formula[] = [];
  const allFacts: string[] = [];
  const sourcePages: number[] = [];

  for (let i = 0; i < pageImages.length; i += BATCH_SIZE) {
    const batch = pageImages.slice(i, i + BATCH_SIZE);

    // Build multimodal parts: images + text prompt
    const imageParts = await Promise.all(
      batch.map(async (page) => {
        const { base64, mimeType } = await fetchImageAsBase64(page.downloadUrl);
        sourcePages.push(page.pageNumber);
        return {
          inlineData: { data: base64, mimeType },
        };
      })
    );

    const result = await model.generateContent([
      ...imageParts,
      { text: EXTRACTION_PROMPT },
    ]);

    const responseText = result.response.text();
    const parsed = parseGeminiResponse(responseText);

    allConcepts.push(...parsed.concepts);
    allDefinitions.push(...parsed.definitions);
    parsed.keywords.forEach((kw) => allKeywords.add(kw));
    allFormulas.push(...parsed.formulas);
    allFacts.push(...parsed.facts);
  }

  const sourcePageRef = sourcePages.sort((a, b) => a - b).join(',');

  return {
    concepts: allConcepts,
    definitions: allDefinitions,
    keywords: [...allKeywords],
    formulas: allFormulas,
    facts: allFacts,
    sourcePageRef,
  };
}

/**
 * Extract structured content from plain text (e.g. scraped web pages).
 * Sends the text to Gemini with the same extraction prompt used for PDFs.
 */
export async function extractContentFromText(
  text: string,
  sourceRef?: string
): Promise<ExtractedContent> {
  if (!text || text.trim().length < 50) {
    return { concepts: [], definitions: [], keywords: [], formulas: [], facts: [], sourcePageRef: sourceRef ?? '' };
  }

  const model = await getModel();

  // Truncate very long text to stay within token limits (~100k chars ≈ 25k tokens)
  const truncated = text.length > 100000 ? text.slice(0, 100000) + '\n[Content truncated]' : text;

  console.log(`[GeminiExtractor] Extracting content from text (${truncated.length} chars)…`);

  const result = await model.generateContent([
    { text: `Here is the textbook/educational content to extract from:\n\n${truncated}` },
    { text: EXTRACTION_PROMPT },
  ]);

  const responseText = result.response.text();
  console.log(`[GeminiExtractor] Text extraction response (first 500 chars):`, responseText.slice(0, 500));

  const parsed = parseGeminiResponse(responseText);

  return {
    ...parsed,
    sourcePageRef: sourceRef ?? 'web',
  };
}

/**
 * Prompt for extracting Q&A pairs from educational web content.
 */
const QA_EXTRACTION_PROMPT = `You are an expert at identifying question-answer pairs from educational content.
Analyze the provided text and extract any explicit question-answer pairs found.
These could be exercise questions, solved examples, FAQ sections, or practice problems.

Return a JSON array of objects with these fields:
[
  {
    "text": "the question text",
    "type": "short-answer-definition|keyword-recall|step-wise-process|mcq|fill-in-blank|long-answer",
    "expectedAnswer": "the answer text",
    "requiredKeywords": ["key", "terms"],
    "difficulty": "easy|medium|hard",
    "marksWeight": 2,
    "linkedConcepts": ["concept name"]
  }
]

Rules:
- Only extract Q&A pairs that are EXPLICITLY present in the text
- Do NOT generate new questions — only extract existing ones
- If no Q&A pairs are found, return an empty array []
- Classify each question into the most appropriate type
- Return ONLY valid JSON array`;

/**
 * Extract Q&A pairs from text content (e.g. educational websites with solved questions).
 */
export async function extractQAPairsFromText(
  text: string
): Promise<Array<{
  text: string;
  type: string;
  expectedAnswer: string;
  requiredKeywords: string[];
  difficulty: string;
  marksWeight: number;
  linkedConcepts: string[];
}>> {
  if (!text || text.trim().length < 100) return [];

  const model = await getModel();
  const truncated = text.length > 100000 ? text.slice(0, 100000) : text;

  console.log(`[GeminiExtractor] Extracting Q&A pairs from text (${truncated.length} chars)…`);

  const result = await model.generateContent([
    { text: `Here is the educational content:\n\n${truncated}` },
    { text: QA_EXTRACTION_PROMPT },
  ]);

  const responseText = result.response.text();
  let cleaned = responseText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item: Record<string, unknown>) =>
        typeof item.text === 'string' &&
        typeof item.expectedAnswer === 'string' &&
        item.text.length > 0 &&
        item.expectedAnswer.length > 0
    );
  } catch {
    console.warn('[GeminiExtractor] Failed to parse Q&A response');
    return [];
  }
}

