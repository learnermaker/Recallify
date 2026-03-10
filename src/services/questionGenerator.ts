import { GoogleGenerativeAI, type GenerativeModel } from '@google/generative-ai';
import type {
  ExtractedContent,
  Question,
  QuestionType,
  GenerationConfig,
  QuestionTypeDistribution,
} from '@/types';
import { getGeminiApiKey } from './geminiExtractor';
import * as questionsDb from './firestore/questions';

const MODEL_NAME = 'gemini-2.5-flash';

let cachedModel: GenerativeModel | null = null;
let cachedApiKey: string | null = null;

/**
 * Default ICSE question type distribution:
 * - 40% Section A short-answer-definition
 * - 20% Section B long-answer
 * - Remaining 40% split across MCQ, fill-in-blank, keyword-recall, step-wise
 */
export const DEFAULT_TYPE_DISTRIBUTION: QuestionTypeDistribution = {
  'short-answer-definition': 0.40,
  'long-answer': 0.20,
  'mcq': 0.10,
  'fill-in-blank': 0.10,
  'keyword-recall': 0.10,
  'step-wise-process': 0.10,
};

export const DEFAULT_GENERATION_CONFIG: GenerationConfig = {
  totalQuestions: 15,
  typeDistribution: DEFAULT_TYPE_DISTRIBUTION,
  difficultyMix: { easy: 0.3, medium: 0.5, hard: 0.2 },
};

/** All valid question types for validation. */
const VALID_QUESTION_TYPES: QuestionType[] = [
  'short-answer-definition',
  'keyword-recall',
  'step-wise-process',
  'mcq',
  'fill-in-blank',
  'long-answer',
];

const VALID_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

/**
 * Get or create a cached Gemini GenerativeModel instance for question generation.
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
 * Subject-specific prompt hints for tailoring question styles per subject.
 * Requirement 20.7: Tailor question styles per subject.
 */
const SUBJECT_STYLE_HINTS: Record<string, string> = {
  mathematics: 'Focus on numerical problems, step-wise solutions, formula applications, and constructions. Include "solve", "prove", "calculate", and "construct" style questions.',
  physics: 'Include diagram-based questions, numerical problems with units, derivations, and experiment-based questions. Emphasize formulas and their applications.',
  chemistry: 'Include chemical equations, balancing reactions, naming compounds, and laboratory-based questions. Focus on reactions, properties, and periodic table patterns.',
  biology: 'Include diagram labeling, function descriptions, process explanations, and classification questions. Focus on life processes, organ systems, and ecology.',
  history: 'Include date-based questions, cause-and-effect, significance of events, and timeline ordering. Focus on key events, treaties, and movements.',
  geography: 'Include map-based questions, climate patterns, resource distribution, and location identification. Focus on physical and human geography concepts.',
  english: 'Include comprehension, grammar, vocabulary, and literary analysis questions. Focus on figures of speech, sentence transformation, and essay-style answers.',
};

/**
 * Build the Gemini prompt for ICSE-aware question generation.
 */
function buildGenerationPrompt(
  content: ExtractedContent,
  config: GenerationConfig,
  subjectHint?: string
): string {
  const typeBreakdown = Object.entries(config.typeDistribution)
    .filter(([, pct]) => pct > 0)
    .map(([type, pct]) => {
      const count = Math.max(1, Math.round(config.totalQuestions * pct));
      return `  - "${type}": ${count} questions (${Math.round(pct * 100)}%)`;
    })
    .join('\n');

  const subjectGuidance = subjectHint
    ? `\nSubject-specific guidance:\n${subjectHint}\n`
    : '';

  return `You are an expert ICSE Class 10 exam question paper setter.
Generate exactly ${config.totalQuestions} questions from the following extracted textbook content.
Use ONLY the provided content as source material — do NOT add external information.

CONTENT:
Concepts: ${JSON.stringify(content.concepts)}
Definitions: ${JSON.stringify(content.definitions)}
Keywords: ${JSON.stringify(content.keywords)}
Formulas: ${JSON.stringify(content.formulas)}
Facts: ${JSON.stringify(content.facts)}

QUESTION TYPE DISTRIBUTION (follow this closely):
${typeBreakdown}

DIFFICULTY MIX:
  - easy: ${Math.round(config.difficultyMix.easy * 100)}%
  - medium: ${Math.round(config.difficultyMix.medium * 100)}%
  - hard: ${Math.round(config.difficultyMix.hard * 100)}%
${subjectGuidance}
RULES:
- Each question must be clear, unambiguous, and exam-appropriate
- Do NOT generate tricky, confusing, or misleading questions
- "short-answer-definition" questions should ask for definitions, meanings, or brief explanations (2-3 marks)
- "long-answer" questions should require detailed explanations with keyword emphasis (5-8 marks)
- "mcq" questions must have exactly 4 options with one correct answer in the expectedAnswer
- "fill-in-blank" questions should have a clear blank indicated by "______"
- "keyword-recall" questions should test recall of specific terms or concepts
- "step-wise-process" questions should require ordered steps in the answer
- requiredKeywords should list the key terms an ICSE examiner would look for
- linkedConcepts should reference concept names from the provided content
- marksWeight: easy=1-2, medium=3-4, hard=5-8

Return a JSON array of question objects with exactly these fields:
[
  {
    "text": "question text",
    "type": "short-answer-definition|keyword-recall|step-wise-process|mcq|fill-in-blank|long-answer",
    "expectedAnswer": "model answer text",
    "requiredKeywords": ["keyword1", "keyword2"],
    "difficulty": "easy|medium|hard",
    "marksWeight": 2,
    "linkedConcepts": ["concept name 1"]
  }
]

Return ONLY valid JSON array, no markdown fences or extra text.`;
}


/**
 * Raw question shape from Gemini before validation.
 */
interface RawQuestion {
  text?: unknown;
  type?: unknown;
  expectedAnswer?: unknown;
  requiredKeywords?: unknown;
  difficulty?: unknown;
  marksWeight?: unknown;
  linkedConcepts?: unknown;
}

/**
 * Parse and validate the Gemini response into Question objects.
 * Filters out any malformed questions.
 */
export function parseQuestionsResponse(
  responseText: string,
  sourceChapterId: string,
  sourcePageRef: string
): Omit<Question, 'id'>[] {
  let cleaned = responseText.trim();

  // Strip markdown code fences if present
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    console.warn('[QuestionGenerator] Failed to parse response as JSON');
    return [];
  }

  if (!Array.isArray(parsed)) {
    console.warn('[QuestionGenerator] Response is not a JSON array');
    return [];
  }

  return (parsed as RawQuestion[])
    .map((raw) => validateRawQuestion(raw, sourceChapterId, sourcePageRef))
    .filter((q): q is Omit<Question, 'id'> => q !== null);
}

/**
 * Validate a single raw question object from Gemini response.
 * Returns null if the question is invalid.
 */
function validateRawQuestion(
  raw: RawQuestion,
  sourceChapterId: string,
  sourcePageRef: string
): Omit<Question, 'id'> | null {
  if (typeof raw !== 'object' || raw === null) return null;

  const text = typeof raw.text === 'string' ? raw.text.trim() : '';
  if (!text) return null;

  const type = typeof raw.type === 'string' ? raw.type as QuestionType : null;
  if (!type || !VALID_QUESTION_TYPES.includes(type)) return null;

  const expectedAnswer = typeof raw.expectedAnswer === 'string' ? raw.expectedAnswer.trim() : '';
  if (!expectedAnswer) return null;

  const requiredKeywords = Array.isArray(raw.requiredKeywords)
    ? (raw.requiredKeywords as unknown[]).filter((k): k is string => typeof k === 'string')
    : [];

  const difficulty = typeof raw.difficulty === 'string' &&
    VALID_DIFFICULTIES.includes(raw.difficulty as typeof VALID_DIFFICULTIES[number])
    ? (raw.difficulty as Question['difficulty'])
    : 'medium';

  const marksWeight = typeof raw.marksWeight === 'number' && raw.marksWeight > 0
    ? raw.marksWeight
    : getDefaultMarksWeight(difficulty);

  const linkedConcepts = Array.isArray(raw.linkedConcepts)
    ? (raw.linkedConcepts as unknown[]).filter((c): c is string => typeof c === 'string')
    : [];

  return {
    text,
    type,
    expectedAnswer,
    requiredKeywords,
    difficulty,
    marksWeight,
    sourceChapterId,
    sourcePageRef,
    linkedConcepts,
  };
}

/**
 * Default marks weight based on difficulty.
 */
function getDefaultMarksWeight(difficulty: Question['difficulty']): number {
  switch (difficulty) {
    case 'easy': return 1;
    case 'medium': return 3;
    case 'hard': return 5;
  }
}


/**
 * Detect subject from chapter/subject ID for subject-specific question styling.
 */
function getSubjectHint(subjectId?: string): string | undefined {
  if (!subjectId) return undefined;
  const lower = subjectId.toLowerCase();
  for (const [key, hint] of Object.entries(SUBJECT_STYLE_HINTS)) {
    if (lower.includes(key)) return hint;
  }
  return undefined;
}

// ─── QuestionGenerator interface implementation ─────────────

/**
 * Generate ICSE-aware questions from extracted content using Gemini API.
 *
 * - Sends extracted content to Gemini with ICSE pattern prompts
 * - Enforces type distribution: 40% short-answer, 20% long-answer, 40% other types
 * - Each question includes all required fields per design spec
 * - Tailors question styles per subject
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 17.3, 19.2, 20.1, 20.2, 20.3, 20.7
 */
export async function generateQuestions(
  content: ExtractedContent,
  config: GenerationConfig = DEFAULT_GENERATION_CONFIG,
  options?: {
    sourceChapterId?: string;
    subjectId?: string;
    moduleId?: string;
  }
): Promise<Question[]> {
  const sourceChapterId = options?.sourceChapterId ?? '';
  const sourcePageRef = content.sourcePageRef;
  const subjectHint = getSubjectHint(options?.subjectId);

  // Skip generation if content is empty
  if (
    content.concepts.length === 0 &&
    content.definitions.length === 0 &&
    content.keywords.length === 0 &&
    content.formulas.length === 0 &&
    content.facts.length === 0
  ) {
    console.warn('[QuestionGenerator] No content to generate questions from');
    return [];
  }

  const model = await getModel();
  const prompt = buildGenerationPrompt(content, config, subjectHint);

  console.log(`[QuestionGenerator] Generating ${config.totalQuestions} questions…`);
  const result = await model.generateContent([{ text: prompt }]);
  const responseText = result.response.text();
  console.log(`[QuestionGenerator] Raw response (first 500 chars):`, responseText.slice(0, 500));

  const questions = parseQuestionsResponse(responseText, sourceChapterId, sourcePageRef);
  console.log(`[QuestionGenerator] Parsed ${questions.length} questions`);

  // Assign unique IDs
  return questions.map((q, i) => ({
    ...q,
    id: `gen_${Date.now()}_${i}`,
  }));
}

/**
 * Regenerate questions for a specific chapter by fetching its extracted content
 * from Firestore and running question generation.
 *
 * Requirements: 2.1, 2.7
 */
export async function regenerateForChapter(
  chapterId: string,
  subjectId?: string,
  moduleId?: string,
  config?: GenerationConfig
): Promise<Question[]> {
  // Dynamic import to avoid circular dependencies
  const extractedContentDb = await import('./firestore/extractedContent');

  const contentDocs = await extractedContentDb.getByChapterId(chapterId);
  if (contentDocs.length === 0) {
    console.warn(`[QuestionGenerator] No extracted content found for chapter ${chapterId}`);
    return [];
  }

  // Merge all extracted content docs into a single ExtractedContent
  const mergedContent = mergeExtractedContent(contentDocs);

  const questions = await generateQuestions(
    mergedContent,
    config ?? DEFAULT_GENERATION_CONFIG,
    { sourceChapterId: chapterId, subjectId, moduleId }
  );

  return questions;
}

/**
 * Merge multiple ExtractedContentDoc records into a single ExtractedContent.
 * Deduplicates keywords.
 */
function mergeExtractedContent(
  docs: Array<{
    concepts: ExtractedContent['concepts'];
    definitions: ExtractedContent['definitions'];
    keywords: string[];
    formulas: ExtractedContent['formulas'];
    facts: string[];
    sourcePageRef: string;
  }>
): ExtractedContent {
  const keywordSet = new Set<string>();
  const allConcepts: ExtractedContent['concepts'] = [];
  const allDefinitions: ExtractedContent['definitions'] = [];
  const allFormulas: ExtractedContent['formulas'] = [];
  const allFacts: string[] = [];
  const pageRefs: string[] = [];

  for (const doc of docs) {
    allConcepts.push(...doc.concepts);
    allDefinitions.push(...doc.definitions);
    doc.keywords.forEach((kw) => keywordSet.add(kw));
    allFormulas.push(...doc.formulas);
    allFacts.push(...doc.facts);
    if (doc.sourcePageRef) pageRefs.push(doc.sourcePageRef);
  }

  return {
    concepts: allConcepts,
    definitions: allDefinitions,
    keywords: [...keywordSet],
    formulas: allFormulas,
    facts: allFacts,
    sourcePageRef: pageRefs.join(','),
  };
}


/**
 * Validate that a question has all required fields and reasonable values.
 *
 * Requirements: 2.4, 2.6
 */
export function validateQuestionQuality(question: Question): boolean {
  if (!question.text || question.text.trim().length === 0) return false;
  if (!question.expectedAnswer || question.expectedAnswer.trim().length === 0) return false;
  if (!VALID_QUESTION_TYPES.includes(question.type)) return false;
  if (!VALID_DIFFICULTIES.includes(question.difficulty)) return false;
  if (question.marksWeight <= 0) return false;
  if (!question.sourceChapterId) return false;

  // Check for tricky/confusing patterns (Requirement 2.6)
  const lowerText = question.text.toLowerCase();
  const confusingPatterns = ['trick question', 'none of the above', 'all of the above'];
  if (confusingPatterns.some((p) => lowerText.includes(p))) return false;

  return true;
}

/**
 * Store generated questions in Firestore.
 *
 * Requirement 2.7: Store all questions in Firestore for instant session loading.
 */
export async function storeQuestions(
  questions: Question[],
  metadata: { chapterId: string; moduleId: string; subjectId: string }
): Promise<string[]> {
  const ids: string[] = [];

  for (const question of questions) {
    const id = await questionsDb.create({
      chapterId: metadata.chapterId,
      moduleId: metadata.moduleId,
      subjectId: metadata.subjectId,
      text: question.text,
      type: question.type,
      expectedAnswer: question.expectedAnswer,
      requiredKeywords: question.requiredKeywords,
      difficulty: question.difficulty,
      marksWeight: question.marksWeight,
      sourcePageRef: question.sourcePageRef,
      linkedConcepts: question.linkedConcepts,
    });
    ids.push(id);
  }

  return ids;
}

/**
 * Full pipeline: generate questions from content and store them in Firestore.
 *
 * This is the main entry point for automatic question generation after
 * content extraction completes.
 *
 * Requirements: 2.1, 2.7
 */
export async function generateAndStoreQuestions(
  content: ExtractedContent,
  metadata: { chapterId: string; moduleId: string; subjectId: string },
  config?: GenerationConfig
): Promise<Question[]> {
  const questions = await generateQuestions(
    content,
    config ?? DEFAULT_GENERATION_CONFIG,
    {
      sourceChapterId: metadata.chapterId,
      subjectId: metadata.subjectId,
      moduleId: metadata.moduleId,
    }
  );

  // Filter out invalid questions
  const validQuestions = questions.filter(validateQuestionQuality);
  console.log(`[QuestionGenerator] ${validQuestions.length}/${questions.length} questions passed quality validation`);

  if (validQuestions.length > 0) {
    await storeQuestions(validQuestions, metadata);
    console.log(`[QuestionGenerator] Stored ${validQuestions.length} questions in Firestore`);
  } else {
    console.warn('[QuestionGenerator] No valid questions to store');
  }

  return validQuestions;
}
