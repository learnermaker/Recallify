// ─── Content Processing ─────────────────────────────────────

export interface ContentMetadata {
  subjectId: string;
  moduleId: string;
  chapterId: string;
}

export interface Concept {
  name: string;
  description: string;
}

export interface Definition {
  term: string;
  definition: string;
}

export interface Formula {
  name: string;
  expression: string;
}

export type Fact = string;

export interface ExtractedContent {
  concepts: Concept[];
  definitions: Definition[];
  keywords: string[];
  formulas: Formula[];
  facts: Fact[];
  sourcePageRef: string;
}

export interface QualityScore {
  score: number;
  issues: string[];
}

export interface UploadResult {
  pdfId: string;
  pageCount: number;
  storagePaths: string[];
  pageImages: PageImage[];
}

export interface PageImage {
  pageNumber: number;
  storagePath: string;
  downloadUrl: string;
}

// ─── Question Generation ────────────────────────────────────

export type QuestionType =
  | 'short-answer-definition'
  | 'keyword-recall'
  | 'step-wise-process'
  | 'mcq'
  | 'fill-in-blank'
  | 'long-answer';

export interface Question {
  id: string;
  text: string;
  type: QuestionType;
  expectedAnswer: string;
  requiredKeywords: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  marksWeight: number;
  sourceChapterId: string;
  sourcePageRef: string;
  linkedConcepts: string[];
}

export interface GenerationConfig {
  totalQuestions: number;
  typeDistribution: QuestionTypeDistribution;
  difficultyMix: DifficultyMix;
}

export interface QuestionTypeDistribution {
  'short-answer-definition': number;
  'keyword-recall': number;
  'step-wise-process': number;
  'mcq': number;
  'fill-in-blank': number;
  'long-answer': number;
}

export interface DifficultyMix {
  easy: number;
  medium: number;
  hard: number;
}

// ─── Student Knowledge Model ────────────────────────────────

/** No exam date field — scheduling is driven entirely by mastery data. */
export interface StudentProfile {
  name: string;
  enrolledSubjects: string[];
  overallReadiness: number;
  lastActiveSession: string;
  lastActiveChapter: string;
}

export interface ConceptMastery {
  conceptId: string;
  subjectId: string;
  chapterId: string;
  /** 0-100 */
  masteryLevel: number;
  timesAsked: number;
  timesCorrect: number;
  weakKeywords: string[];
  forgettingRate: number;
  learningVelocity: number;
  lastReviewed: Date;
  nextReviewDue: Date;
}

export interface AnswerResult {
  correctness: 'correct' | 'partial' | 'incorrect';
  /** 0.0 to 1.0 */
  score: number;
  missingKeywords: string[];
  timestamp: Date;
}

// ─── Revision Scheduler ─────────────────────────────────────

/** reason does NOT include 'exam-proximity' */
export interface PrioritizedConcept {
  conceptId: string;
  /** 0-100, higher = more urgent */
  priority: number;
  reason: 'weak' | 'due-for-review' | 'high-weightage';
}

// ─── Answer Evaluation ──────────────────────────────────────

export interface EvaluationResult {
  correctness: 'correct' | 'partial' | 'incorrect';
  score: number;
  missingKeywords: string[];
  /** Present for step-wise questions */
  missingSteps?: string[];
  feedbackText: string;
  /** A gentle hint to nudge the student toward the answer */
  hint?: string;
  /** Brief concept explanation when student gets it wrong */
  conceptExplanation?: string;
}

// ─── Session Management ─────────────────────────────────────

export interface Session {
  id: string;
  studentId: string;
  questions: Question[];
  currentQuestionIndex: number;
  answers: Map<string, AnswerResult>;
  startTime: Date;
  status: 'active' | 'completed';
}

export interface SessionSummary {
  totalQuestions: number;
  correctCount: number;
  partialCount: number;
  score: number;
  keywordsToRemember: string[];
  topicsToRevisit: string[];
  encouragingMessage: string;
}

// ─── Gemini Live API ────────────────────────────────────────

export interface GeminiLiveConfig {
  apiKey: string;
  /** e.g. 'gemini-2.5-flash-native-audio-preview-12-2025' */
  model: string;
  systemInstruction: string;
  voiceConfig: {
    voiceName?: string;
    /** e.g. 'en-IN' */
    languageCode: string;
    /** default 0.85 */
    speakingRate?: number;
  };
  tools?: GeminiTool[];
}

export interface GeminiTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

// ─── Firestore Document Types ───────────────────────────────

export interface StudentDoc {
  id: string;
  name: string;
  enrolledSubjects: string[];
  overallReadiness: number;
  lastActiveSession: string;
  lastActiveChapter: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConceptMasteryDoc {
  id: string;
  studentId: string;
  conceptId: string;
  subjectId: string;
  chapterId: string;
  masteryLevel: number;
  timesAsked: number;
  timesCorrect: number;
  weakKeywords: string[];
  forgettingRate: number;
  learningVelocity: number;
  lastReviewed: Date;
  nextReviewDue: Date;
  updatedAt: Date;
}

export interface SubjectDoc {
  id: string;
  name: string;
  order: number;
  readinessPercentage: number;
  /** 'manual' = created by admin, 'auto' = created by smart import */
  source: 'manual' | 'auto';
  createdAt: Date;
}

export interface ModuleDoc {
  id: string;
  subjectId: string;
  name: string;
  order: number;
  readinessPercentage: number;
  /** 'manual' = created by admin, 'auto' = created by smart import */
  source: 'manual' | 'auto';
  createdAt: Date;
}

export interface ChapterDoc {
  id: string;
  moduleId: string;
  subjectId: string;
  name: string;
  order: number;
  status: 'not-uploaded' | 'processing' | 'ready' | 'failed';
  readinessPercentage: number;
  /** 'manual' = created by admin, 'auto' = created by smart import */
  source: 'manual' | 'auto';
  pdfStoragePath?: string;
  pageCount?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExtractedContentDoc {
  id: string;
  chapterId: string;
  pageNumber: number;
  concepts: Concept[];
  definitions: Definition[];
  keywords: string[];
  formulas: Formula[];
  facts: string[];
  sourcePageRef: string;
  qualityScore: number;
  extractedAt: Date;
}

export interface QuestionDoc {
  id: string;
  chapterId: string;
  moduleId: string;
  subjectId: string;
  text: string;
  type: QuestionType;
  expectedAnswer: string;
  requiredKeywords: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  marksWeight: number;
  sourcePageRef: string;
  linkedConcepts: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionDoc {
  id: string;
  studentId: string;
  questionIds: string[];
  currentQuestionIndex: number;
  startTime: Date;
  endTime?: Date;
  status: 'active' | 'completed';
  score?: number;
}

export interface AnswerDoc {
  id: string;
  sessionId: string;
  studentId: string;
  questionId: string;
  conceptIds: string[];
  answerText: string;
  correctness: 'correct' | 'partial' | 'incorrect';
  score: number;
  missingKeywords: string[];
  feedbackText: string;
  timestamp: Date;
}

export interface ConfigDoc {
  id: string;
  value: string;
  updatedAt: Date;
}
