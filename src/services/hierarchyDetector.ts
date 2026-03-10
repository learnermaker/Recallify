/**
 * Smart hierarchy detection service.
 * Uses Gemini to analyze crawled web pages and automatically detect
 * the subject → module → chapter structure from the content.
 */

import { GoogleGenerativeAI, type GenerativeModel } from '@google/generative-ai';
import { getGeminiApiKey } from './geminiExtractor';
import * as subjectsDb from './firestore/subjects';
import * as modulesDb from './firestore/modules';
import * as chaptersDb from './firestore/chapters';
import type { CrawlResult } from './webScraper';

const MODEL_NAME = 'gemini-2.5-flash';

let cachedModel: GenerativeModel | null = null;
let cachedApiKey: string | null = null;

async function getModel(): Promise<GenerativeModel> {
  const apiKey = await getGeminiApiKey();
  if (cachedModel && cachedApiKey === apiKey) return cachedModel;
  const genAI = new GoogleGenerativeAI(apiKey);
  cachedModel = genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: { responseMimeType: 'application/json' },
  });
  cachedApiKey = apiKey;
  return cachedModel;
}

const HIERARCHY_PROMPT = `You are an expert at analyzing educational content structure.
Given a list of web page titles and URLs from an educational website, determine the content hierarchy.

Return a JSON object with this structure:
{
  "subject": "the subject name (e.g. Physics, Chemistry, History)",
  "chapters": [
    {
      "name": "chapter name",
      "module": "module/unit name if identifiable, or null if not clear",
      "url": "the URL this chapter content came from",
      "order": 1
    }
  ]
}

Rules:
- Identify the subject from the overall content theme
- Each page typically represents one chapter or topic
- If pages clearly belong to different modules/units, group them. Otherwise set module to null
- Use clean, readable names (remove "ICSE Solutions for", "Class 10", etc. prefixes)
- Order chapters logically (by chapter number if visible, otherwise by content flow)
- If a page is an index/overview page with no chapter-specific content, skip it
- Return ONLY valid JSON`;

export interface DetectedHierarchy {
  subject: string;
  chapters: Array<{
    name: string;
    module: string | null;
    url: string;
    order: number;
  }>;
}

/**
 * Use Gemini to detect the subject/module/chapter hierarchy from crawled pages.
 */
export async function detectHierarchy(
  pages: CrawlResult[]
): Promise<DetectedHierarchy> {
  const model = await getModel();

  const pageList = pages.map((p, i) => `${i + 1}. Title: "${p.title}" | URL: ${p.url}`).join('\n');

  const result = await model.generateContent([
    { text: `Here are the pages crawled from an educational website:\n\n${pageList}` },
    { text: HIERARCHY_PROMPT },
  ]);

  const responseText = result.response.text();
  console.log('[HierarchyDetector] Raw response:', responseText.slice(0, 500));

  let cleaned = responseText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }

  try {
    const parsed = JSON.parse(cleaned);
    return {
      subject: typeof parsed.subject === 'string' ? parsed.subject : 'Unknown Subject',
      chapters: Array.isArray(parsed.chapters)
        ? parsed.chapters.filter(
            (ch: Record<string, unknown>) =>
              typeof ch.name === 'string' && typeof ch.url === 'string'
          )
        : [],
    };
  } catch {
    console.warn('[HierarchyDetector] Failed to parse hierarchy response');
    return { subject: 'Unknown Subject', chapters: [] };
  }
}

export interface CreatedHierarchy {
  subjectId: string;
  /** Map from chapter URL → { moduleId, chapterId } */
  chapterMap: Map<string, { moduleId: string; chapterId: string }>;
  /** Default moduleId/chapterId for content that doesn't match a specific URL */
  defaultModuleId: string;
  defaultChapterId: string;
}

/**
 * Create the detected hierarchy in Firestore.
 * Reuses existing subjects/modules/chapters if they already exist (by name match).
 * All auto-created entries get source: 'auto'.
 */
export async function createHierarchyInFirestore(
  detected: DetectedHierarchy
): Promise<CreatedHierarchy> {
  // 1. Find or create subject
  const existingSubjects = await subjectsDb.getAll();
  let subject = existingSubjects.find(
    (s) => s.name.toLowerCase() === detected.subject.toLowerCase()
  );
  let subjectId: string;
  if (subject) {
    subjectId = subject.id;
  } else {
    subjectId = await subjectsDb.create({
      name: detected.subject,
      order: existingSubjects.length + 1,
      readinessPercentage: 0,
      source: 'auto',
    });
  }

  // 2. Group chapters by module
  const moduleGroups = new Map<string, typeof detected.chapters>();
  for (const ch of detected.chapters) {
    const moduleName = ch.module ?? 'General';
    if (!moduleGroups.has(moduleName)) moduleGroups.set(moduleName, []);
    moduleGroups.get(moduleName)!.push(ch);
  }

  // 3. Create modules and chapters
  const existingModules = await modulesDb.getBySubjectId(subjectId);
  const existingChapters = await chaptersDb.getAll();
  const chapterMap = new Map<string, { moduleId: string; chapterId: string }>();
  let defaultModuleId = '';
  let defaultChapterId = '';
  let moduleOrder = existingModules.length;

  for (const [moduleName, chapterList] of moduleGroups) {
    // Find or create module
    let mod = existingModules.find(
      (m) => m.name.toLowerCase() === moduleName.toLowerCase()
    );
    let moduleId: string;
    if (mod) {
      moduleId = mod.id;
    } else {
      moduleOrder++;
      moduleId = await modulesDb.create({
        subjectId,
        name: moduleName,
        order: moduleOrder,
        readinessPercentage: 0,
        source: 'auto',
      });
    }

    if (!defaultModuleId) defaultModuleId = moduleId;

    // Create chapters
    const moduleChapters = existingChapters.filter((c) => c.moduleId === moduleId);
    let chapterOrder = moduleChapters.length;

    for (const ch of chapterList) {
      // Check if chapter already exists
      const existing = moduleChapters.find(
        (c) => c.name.toLowerCase() === ch.name.toLowerCase()
      );
      let chapterId: string;
      if (existing) {
        chapterId = existing.id;
      } else {
        chapterOrder++;
        chapterId = await chaptersDb.create({
          moduleId,
          subjectId,
          name: ch.name,
          order: ch.order || chapterOrder,
          status: 'not-uploaded',
          readinessPercentage: 0,
          source: 'auto',
        });
      }

      chapterMap.set(ch.url, { moduleId, chapterId });
      if (!defaultChapterId) defaultChapterId = chapterId;
    }
  }

  // If no chapters were detected, create a default module + chapter
  if (chapterMap.size === 0) {
    if (!defaultModuleId) {
      defaultModuleId = await modulesDb.create({
        subjectId,
        name: 'General',
        order: 1,
        readinessPercentage: 0,
        source: 'auto',
      });
    }
    defaultChapterId = await chaptersDb.create({
      moduleId: defaultModuleId,
      subjectId,
      name: detected.subject + ' - Imported Content',
      order: 1,
      status: 'not-uploaded',
      readinessPercentage: 0,
      source: 'auto',
    });
  }

  return { subjectId, chapterMap, defaultModuleId, defaultChapterId };
}
