import { describe, it, expect } from 'vitest';
import { parseGeminiResponse, computeQualityScore } from './geminiExtractor';

// ─── parseGeminiResponse Tests (Req 17.7) ───────────────────

describe('parseGeminiResponse', () => {
  it('parses valid JSON with all fields', () => {
    const json = JSON.stringify({
      concepts: [{ name: 'Photosynthesis', description: 'Process of making food' }],
      definitions: [{ term: 'Chlorophyll', definition: 'Green pigment' }],
      keywords: ['light', 'carbon dioxide'],
      formulas: [{ name: 'Photosynthesis equation', expression: '6CO2 + 6H2O → C6H12O6 + 6O2' }],
      facts: ['Plants absorb sunlight'],
    });

    const result = parseGeminiResponse(json);
    expect(result.concepts).toHaveLength(1);
    expect(result.concepts[0].name).toBe('Photosynthesis');
    expect(result.definitions).toHaveLength(1);
    expect(result.keywords).toEqual(['light', 'carbon dioxide']);
    expect(result.formulas).toHaveLength(1);
    expect(result.facts).toEqual(['Plants absorb sunlight']);
  });

  it('returns empty content for completely invalid JSON', () => {
    const result = parseGeminiResponse('this is not json at all');
    expect(result.concepts).toEqual([]);
    expect(result.definitions).toEqual([]);
    expect(result.keywords).toEqual([]);
    expect(result.formulas).toEqual([]);
    expect(result.facts).toEqual([]);
  });

  it('returns empty content for JSON array instead of object', () => {
    const result = parseGeminiResponse('[1, 2, 3]');
    expect(result.concepts).toEqual([]);
  });

  it('returns empty content for JSON null', () => {
    const result = parseGeminiResponse('null');
    expect(result.concepts).toEqual([]);
  });

  it('strips markdown code fences before parsing', () => {
    const json = '```json\n{"concepts": [{"name": "A", "description": "B"}], "definitions": [], "keywords": [], "formulas": [], "facts": []}\n```';
    const result = parseGeminiResponse(json);
    expect(result.concepts).toHaveLength(1);
    expect(result.concepts[0].name).toBe('A');
  });

  it('handles missing fields gracefully with empty arrays', () => {
    const result = parseGeminiResponse('{"concepts": [{"name": "X", "description": "Y"}]}');
    expect(result.concepts).toHaveLength(1);
    expect(result.definitions).toEqual([]);
    expect(result.keywords).toEqual([]);
    expect(result.formulas).toEqual([]);
    expect(result.facts).toEqual([]);
  });

  it('filters out malformed concepts (missing required fields)', () => {
    const json = JSON.stringify({
      concepts: [
        { name: 'Valid', description: 'OK' },
        { name: 'MissingDesc' },           // no description
        { description: 'MissingName' },     // no name
        42,                                  // not an object
        null,                                // null
      ],
      definitions: [],
      keywords: [],
      formulas: [],
      facts: [],
    });

    const result = parseGeminiResponse(json);
    expect(result.concepts).toHaveLength(1);
    expect(result.concepts[0].name).toBe('Valid');
  });

  it('filters out malformed definitions', () => {
    const json = JSON.stringify({
      concepts: [],
      definitions: [
        { term: 'Good', definition: 'OK' },
        { term: 'NoDefinition' },
        'not an object',
      ],
      keywords: [],
      formulas: [],
      facts: [],
    });

    const result = parseGeminiResponse(json);
    expect(result.definitions).toHaveLength(1);
  });

  it('filters non-string keywords', () => {
    const json = JSON.stringify({
      concepts: [],
      definitions: [],
      keywords: ['valid', 42, null, 'also-valid'],
      formulas: [],
      facts: [],
    });

    const result = parseGeminiResponse(json);
    expect(result.keywords).toEqual(['valid', 'also-valid']);
  });

  it('filters out malformed formulas', () => {
    const json = JSON.stringify({
      concepts: [],
      definitions: [],
      keywords: [],
      formulas: [
        { name: 'F=ma', expression: 'Force = mass × acceleration' },
        { name: 'NoExpression' },
      ],
      facts: [],
    });

    const result = parseGeminiResponse(json);
    expect(result.formulas).toHaveLength(1);
  });

  it('handles empty string input', () => {
    const result = parseGeminiResponse('');
    expect(result.concepts).toEqual([]);
  });
});

// ─── computeQualityScore Tests (Req 1.5, 1.6) ──────────────

describe('computeQualityScore', () => {
  it('returns 1.0 for content with ≥3 items in all 5 categories', () => {
    const content = {
      concepts: [
        { name: 'A', description: 'a' },
        { name: 'B', description: 'b' },
        { name: 'C', description: 'c' },
      ],
      definitions: [
        { term: 'X', definition: 'x' },
        { term: 'Y', definition: 'y' },
        { term: 'Z', definition: 'z' },
      ],
      keywords: ['k1', 'k2', 'k3'],
      formulas: [
        { name: 'F1', expression: 'e1' },
        { name: 'F2', expression: 'e2' },
        { name: 'F3', expression: 'e3' },
      ],
      facts: ['f1', 'f2', 'f3'],
    };

    const result = computeQualityScore(content);
    expect(result.score).toBe(1.0);
    expect(result.issues).toEqual([]);
  });

  it('returns 0 for completely empty content', () => {
    const content = {
      concepts: [],
      definitions: [],
      keywords: [],
      formulas: [],
      facts: [],
    };

    const result = computeQualityScore(content);
    expect(result.score).toBe(0);
    // Only core categories (concepts, definitions, keywords) log issues
    expect(result.issues).toHaveLength(3);
  });

  it('gives proportional credit for fewer than 3 items', () => {
    const content = {
      concepts: [{ name: 'A', description: 'a' }], // 1/3 * 0.3 = 0.1
      definitions: [],
      keywords: [],
      formulas: [],
      facts: [],
    };

    const result = computeQualityScore(content);
    // 1/3 * 0.3 = 0.1
    expect(result.score).toBeCloseTo(0.1, 2);
    expect(result.issues).toHaveLength(2); // definitions + keywords
  });

  it('logs issues for each empty core category', () => {
    const content = {
      concepts: [{ name: 'A', description: 'a' }],
      definitions: [],
      keywords: ['k1'],
      formulas: [],
      facts: [],
    };

    const result = computeQualityScore(content);
    expect(result.issues).toContain('No definitions extracted');
    // formulas and facts are optional — no issues logged for them
    expect(result.issues).not.toContain('No formulas extracted');
    expect(result.issues).not.toContain('No facts extracted');
    expect(result.issues).not.toContain('No concepts extracted');
    expect(result.issues).not.toContain('No keywords extracted');
  });

  it('caps category contribution at its weight even with many items', () => {
    const content = {
      concepts: Array.from({ length: 20 }, (_, i) => ({ name: `C${i}`, description: `d${i}` })),
      definitions: [],
      keywords: [],
      formulas: [],
      facts: [],
    };

    const result = computeQualityScore(content);
    // Only concepts contribute: capped at weight 0.3
    expect(result.score).toBe(0.3);
  });
});
