/**
 * Web scraper service for fetching and extracting content from URLs.
 *
 * Uses a multi-tier fallback strategy to bypass browser CORS restrictions:
 *   1. Gemini URL Context tool (server-side fetch, no CORS)
 *   2. Gemini Google Search grounding (searches for the content)
 *   3. Multiple CORS proxies as last resort
 *
 * Each tier is tried in order; the first successful result wins.
 */

import { getGeminiApiKey } from './geminiExtractor';

const GEMINI_MODEL = 'gemini-2.5-flash';

/**
 * Track domains where Tier 1 (URL Context) consistently fails (e.g. RECITATION).
 * After a failure, skip Tier 1 for subsequent pages on the same domain to save time.
 */
const tier1FailedDomains = new Set<string>();

function getDomain(url: string): string {
  try { return new URL(url).hostname; } catch { return ''; }
}

// ─── Tier 1: Gemini URL Context ─────────────────────────────

/**
 * Use Gemini's URL Context tool to fetch and extract content from a URL.
 * Gemini fetches the page server-side — no CORS issues.
 * Uses the x-goog-api-key header as recommended by official docs.
 */
async function fetchViaUrlContext(prompt: string): Promise<string> {
  const apiKey = await getGeminiApiKey();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    tools: [{ url_context: {} }],
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini URL Context API error ${response.status}: ${errText.slice(0, 300)}`);
  }

  const data = await response.json();

  // Log full response structure for debugging
  const candidate = data?.candidates?.[0];
  if (!candidate) {
    console.warn('[WebScraper] URL Context: no candidates in response', JSON.stringify(data).slice(0, 500));
    throw new Error('Gemini URL Context returned no candidates');
  }

  // Check URL retrieval status if available
  const urlMeta = candidate.url_context_metadata?.url_metadata;
  if (Array.isArray(urlMeta)) {
    const failed = urlMeta.filter(
      (m: { url_retrieval_status?: string }) =>
        m.url_retrieval_status && m.url_retrieval_status !== 'URL_RETRIEVAL_STATUS_SUCCESS'
    );
    if (failed.length > 0) {
      console.warn('[WebScraper] URL Context retrieval issues:', JSON.stringify(failed));
    }
  }

  const parts = candidate.content?.parts;
  if (!parts || parts.length === 0) {
    console.warn('[WebScraper] URL Context: empty parts. Candidate:', JSON.stringify(candidate).slice(0, 500));
    throw new Error('Gemini URL Context returned empty response');
  }

  const text = parts
    .map((p: { text?: string }) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini URL Context returned only empty text parts');
  }

  return text;
}

// ─── Tier 2: Gemini Google Search Grounding ─────────────────

/**
 * Use Gemini with Google Search grounding to find and extract content.
 * This works when URL Context fails (e.g. site blocks Gemini's crawler).
 */
async function fetchViaGoogleSearch(prompt: string): Promise<string> {
  const apiKey = await getGeminiApiKey();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini Search API error ${response.status}: ${errText.slice(0, 300)}`);
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!parts || parts.length === 0) {
    throw new Error('Gemini Search returned empty response');
  }

  const text = parts
    .map((p: { text?: string }) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini Search returned only empty text parts');
  }

  return text;
}

// ─── Tier 3: CORS Proxy Fallback ────────────────────────────

const CORS_PROXIES = [
  (url: string) => `https://api.cors.lol/?url=${encodeURIComponent(url)}`,
  (url: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url: string) => `https://corsproxy.io/?url=${encodeURIComponent(url)}`,
];

/**
 * Fetch raw HTML via CORS proxies. Tries each proxy in order.
 */
async function fetchViaCorsProxy(url: string): Promise<string> {
  const errors: string[] = [];

  for (const makeProxyUrl of CORS_PROXIES) {
    const proxyUrl = makeProxyUrl(url);
    try {
      console.log(`[WebScraper] Trying CORS proxy: ${proxyUrl.split('?')[0]}…`);
      const response = await fetch(proxyUrl, {
        signal: AbortSignal.timeout(15000),
        headers: { Accept: 'text/html,application/xhtml+xml,*/*' },
      });
      if (!response.ok) {
        errors.push(`${proxyUrl.split('?')[0]}: HTTP ${response.status}`);
        continue;
      }
      const html = await response.text();
      if (html.length < 200) {
        errors.push(`${proxyUrl.split('?')[0]}: response too short (${html.length} chars)`);
        continue;
      }
      return html;
    } catch (err) {
      errors.push(`${proxyUrl.split('?')[0]}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(`All CORS proxies failed: ${errors.join('; ')}`);
}

// ─── Multi-tier page fetcher ────────────────────────────────

const PAGE_EXTRACT_PROMPT = (url: string) => `Visit this URL and extract its educational content: ${url}

You MUST return a JSON object with these fields:
{
  "title": "the page title or heading",
  "text": "ALL the educational content from the page as plain text. Include every question, answer, solution, definition, formula, and explanation. Do NOT summarize — include the full text.",
  "sublinks": ["URLs on the same domain that link to related chapters/topics/solutions"]
}

IMPORTANT:
- Include ALL educational text content — questions, answers, worked solutions, definitions, formulas, explanations
- Do NOT summarize or shorten the content. Copy the full educational text.
- Remove only navigation menus, ads, cookie banners, and footer links
- For sublinks: only include links to educational content pages (chapters, topics, solutions)
- Return ONLY valid JSON, no markdown code fences`;

interface PageData {
  text: string;
  title: string;
  sublinks: string[];
}

/**
 * Parse a Gemini JSON response into PageData.
 */
function parsePageResponse(responseText: string, fallbackUrl: string): PageData {
  let cleaned = responseText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }

  try {
    const parsed = JSON.parse(cleaned);
    return {
      title: typeof parsed.title === 'string' ? parsed.title : fallbackUrl,
      text: typeof parsed.text === 'string' ? parsed.text : '',
      sublinks: Array.isArray(parsed.sublinks)
        ? parsed.sublinks.filter((l: unknown) => typeof l === 'string')
        : [],
    };
  } catch {
    // If JSON parsing fails, treat the whole response as text content
    console.warn('[WebScraper] Failed to parse response as JSON, using raw text');
    return { title: fallbackUrl, text: responseText, sublinks: [] };
  }
}

/**
 * Fetch a single URL's content using a multi-tier fallback strategy:
 *   1. Gemini URL Context (server-side fetch)
 *   2. Gemini Google Search grounding
 *   3. CORS proxy + Gemini text analysis
 */
async function fetchPage(url: string): Promise<PageData> {
  const prompt = PAGE_EXTRACT_PROMPT(url);

  // Tier 1: Gemini URL Context (skip if domain previously failed)
  const domain = getDomain(url);
  if (!tier1FailedDomains.has(domain)) {
    try {
      console.log(`[WebScraper] Tier 1: URL Context for ${url}`);
      const responseText = await fetchViaUrlContext(prompt);
      const page = parsePageResponse(responseText, url);
      if (page.text.length > 200) {
        console.log(`[WebScraper] Tier 1 succeeded: ${page.text.length} chars`);
        return page;
      }
      console.warn(`[WebScraper] Tier 1 returned thin text (${page.text.length} chars), trying Tier 2…`);
    } catch (err) {
      console.warn('[WebScraper] Tier 1 (URL Context) failed:', err instanceof Error ? err.message : err);
      tier1FailedDomains.add(domain);
      console.log(`[WebScraper] Skipping Tier 1 for future ${domain} requests`);
    }
  } else {
    console.log(`[WebScraper] Skipping Tier 1 for ${domain} (previously failed)`);
  }

  // Tier 2: Gemini Google Search grounding
  try {
    console.log(`[WebScraper] Tier 2: Google Search grounding for ${url}`);
    const searchPrompt = `Find and extract the FULL educational content from this webpage: ${url}

Return a JSON object with:
{
  "title": "the page title",
  "text": "ALL the educational content — include every question, answer, solution, definition, formula, and explanation found on the page. Do NOT summarize.",
  "sublinks": ["URLs on the same domain linking to related chapters/topics/solutions"]
}

IMPORTANT: Include the complete educational text, not a summary. Return ONLY valid JSON.`;

    const responseText = await fetchViaGoogleSearch(searchPrompt);
    const page = parsePageResponse(responseText, url);
    if (page.text.length > 100) {
      console.log(`[WebScraper] Tier 2 succeeded: ${page.text.length} chars`);
      return page;
    }
    console.warn(`[WebScraper] Tier 2 returned thin text (${page.text.length} chars), trying Tier 3…`);
  } catch (err) {
    console.warn('[WebScraper] Tier 2 (Google Search) failed:', err instanceof Error ? err.message : err);
  }

  // Tier 3: CORS proxy + local HTML parsing + Gemini text analysis
  try {
    console.log(`[WebScraper] Tier 3: CORS proxy for ${url}`);
    const html = await fetchViaCorsProxy(url);
    const rawText = htmlToText(html);
    const links = extractLinks(html, url);

    if (rawText.length > 100) {
      // Send the raw text to Gemini for structured extraction (no URL fetching needed)
      const apiKey = await getGeminiApiKey();
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

      const cleanupPrompt = `Here is raw text extracted from a web page at ${url}. 
Clean it up and return a JSON object with:
{
  "title": "the page title",
  "text": "the main educational content only (remove navigation, ads, cookie notices, etc). Keep all important educational information.",
  "sublinks": ["URLs from the page that link to related educational chapters/topics/solutions on the same domain"]
}

Here are the links found on the page (pick only educational ones for sublinks):
${links.slice(0, 50).join('\n')}

Raw text:
${rawText.slice(0, 60000)}

Return ONLY valid JSON, no markdown fences.`;

      try {
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: cleanupPrompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(60000),
        });

        if (resp.ok) {
          const data = await resp.json();
          const geminiText = data?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text ?? '')
            .join('') ?? '';
          const page = parsePageResponse(geminiText, url);
          if (page.text.length > 100) {
            // Use Gemini-selected sublinks, fall back to raw links if none
            if (page.sublinks.length === 0) {
              page.sublinks = links.slice(0, 20);
            }
            console.log(`[WebScraper] Tier 3 succeeded: ${page.text.length} chars, ${page.sublinks.length} sublinks`);
            return page;
          }
        }
      } catch (geminiErr) {
        console.warn('[WebScraper] Tier 3 Gemini cleanup failed:', geminiErr);
      }

      // If Gemini cleanup fails, return raw text with basic title extraction
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      return {
        title: titleMatch?.[1]?.trim() ?? url,
        text: rawText,
        sublinks: links.slice(0, 20),
      };
    }
    console.warn('[WebScraper] Tier 3 CORS proxy returned too little text');
  } catch (err) {
    console.warn('[WebScraper] Tier 3 (CORS proxy) failed:', err instanceof Error ? err.message : err);
  }

  throw new Error(`All fetch methods failed for ${url}. The site may be blocking automated access.`);
}

// ─── Public API ─────────────────────────────────────────────

export interface CrawlResult {
  url: string;
  text: string;
  title: string;
}

export interface CrawlProgress {
  fetched: number;
  total: number;
  currentUrl: string;
}

/**
 * Crawl a URL and optionally its sublinks using a multi-tier fetch strategy.
 *
 * For the initial URL, extracts content + discovers sublinks.
 * For sublinks (depth 1), extracts content from each.
 */
export async function crawlUrl(
  startUrl: string,
  options: {
    maxDepth?: number;
    maxPages?: number;
    onProgress?: (progress: CrawlProgress) => void;
  } = {}
): Promise<CrawlResult[]> {
  const { maxDepth = 1, maxPages = 10, onProgress } = options;
  const visited = new Set<string>();
  const results: CrawlResult[] = [];

  onProgress?.({ fetched: 0, total: 1, currentUrl: startUrl });

  // 1. Fetch the starting URL
  console.log(`[WebScraper] Fetching ${startUrl}…`);
  visited.add(startUrl);

  try {
    const page = await fetchPage(startUrl);

    if (page.text.length > 100) {
      results.push({ url: startUrl, text: page.text, title: page.title });
    }

    onProgress?.({
      fetched: results.length,
      total: Math.min(1 + page.sublinks.length, maxPages),
      currentUrl: startUrl,
    });

    // 2. Crawl sublinks if depth allows
    if (maxDepth > 0 && page.sublinks.length > 0) {
      const linksToFetch = page.sublinks
        .filter((link) => !visited.has(link))
        .slice(0, maxPages - 1);

      for (const link of linksToFetch) {
        if (results.length >= maxPages) break;
        if (visited.has(link)) continue;
        visited.add(link);

        onProgress?.({
          fetched: results.length,
          total: Math.min(results.length + linksToFetch.length - results.length + 1, maxPages),
          currentUrl: link,
        });

        try {
          console.log(`[WebScraper] Fetching sublink: ${link}`);
          const subPage = await fetchPage(link);
          if (subPage.text.length > 100) {
            results.push({ url: link, text: subPage.text, title: subPage.title });
          }
        } catch (err) {
          console.warn(`[WebScraper] Failed to fetch sublink ${link}:`, err);
        }
      }
    }
  } catch (err) {
    console.error(`[WebScraper] Failed to fetch ${startUrl}:`, err);
    throw new Error(
      `Could not fetch content from ${startUrl}. ` +
      (err instanceof Error ? err.message : String(err))
    );
  }

  onProgress?.({ fetched: results.length, total: results.length, currentUrl: 'Done' });

  return results;
}

// ─── Utility exports (kept for backward compat) ─────────────

/**
 * Strip HTML tags and extract readable text content.
 */
export function htmlToText(html: string): string {
  let text = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, '');
  text = text.replace(/<nav[\s\S]*?<\/nav>/gi, '');
  text = text.replace(/<footer[\s\S]*?<\/footer>/gi, '');
  text = text.replace(/<header[\s\S]*?<\/header>/gi, '');
  text = text.replace(/<\/?(p|div|br|h[1-6]|li|tr|blockquote)[^>]*>/gi, '\n');
  text = text.replace(/<[^>]+>/g, ' ');
  text = text.replace(/&amp;/g, '&');
  text = text.replace(/&lt;/g, '<');
  text = text.replace(/&gt;/g, '>');
  text = text.replace(/&quot;/g, '"');
  text = text.replace(/&#39;/g, "'");
  text = text.replace(/&nbsp;/g, ' ');
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/\n\s*\n/g, '\n\n');
  return text.trim();
}

/**
 * Extract same-domain links from HTML content.
 */
export function extractLinks(html: string, baseUrl: string): string[] {
  const base = new URL(baseUrl);
  const linkRegex = /href=["']([^"']+)["']/gi;
  const links = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(html)) !== null) {
    try {
      const resolved = new URL(match[1], baseUrl);
      if (
        resolved.hostname === base.hostname &&
        !resolved.pathname.match(/\.(css|js|png|jpg|jpeg|gif|svg|ico|pdf|zip|mp[34])$/i) &&
        resolved.pathname !== base.pathname
      ) {
        resolved.hash = '';
        links.add(resolved.href);
      }
    } catch {
      // Invalid URL, skip
    }
  }

  return [...links];
}
