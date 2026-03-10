import { describe, it, expect } from 'vitest';
import { isValidApiKeyFormat } from './ApiKeySetup';

describe('isValidApiKeyFormat', () => {
  it('accepts a valid key starting with AI and 39 chars', () => {
    const key = 'AIza' + 'x'.repeat(35); // 39 chars total
    expect(isValidApiKeyFormat(key)).toBe(true);
  });

  it('rejects a key that does not start with AI', () => {
    expect(isValidApiKeyFormat('sk-' + 'x'.repeat(35))).toBe(false);
  });

  it('rejects a key shorter than 30 characters', () => {
    expect(isValidApiKeyFormat('AI' + 'x'.repeat(10))).toBe(false);
  });

  it('rejects a key longer than 60 characters', () => {
    expect(isValidApiKeyFormat('AI' + 'x'.repeat(60))).toBe(false);
  });

  it('trims whitespace before validating', () => {
    const key = '  AIza' + 'x'.repeat(35) + '  ';
    expect(isValidApiKeyFormat(key)).toBe(true);
  });

  it('rejects an empty string', () => {
    expect(isValidApiKeyFormat('')).toBe(false);
  });
});
