import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RateLimiter } from './rateLimiter';

describe('RateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows requests up to maxTokens', () => {
    const limiter = new RateLimiter({ maxTokens: 3, windowMs: 60_000 });
    expect(limiter.acquire()).toBe(true);
    expect(limiter.acquire()).toBe(true);
    expect(limiter.acquire()).toBe(true);
    expect(limiter.acquire()).toBe(false);
  });

  it('refills tokens over time', () => {
    const limiter = new RateLimiter({ maxTokens: 2, windowMs: 10_000 });
    // Exhaust all tokens
    limiter.acquire();
    limiter.acquire();
    expect(limiter.acquire()).toBe(false);

    // Advance half the window → should refill 1 token
    vi.advanceTimersByTime(5_000);
    expect(limiter.acquire()).toBe(true);
    expect(limiter.acquire()).toBe(false);
  });

  it('never exceeds maxTokens after long idle', () => {
    const limiter = new RateLimiter({ maxTokens: 5, windowMs: 1_000 });
    // Advance way past the window
    vi.advanceTimersByTime(100_000);
    expect(limiter.availableTokens).toBeLessThanOrEqual(5);
  });

  it('uses default 15 tokens / 60s when no options given', () => {
    const limiter = new RateLimiter();
    for (let i = 0; i < 15; i++) {
      expect(limiter.acquire()).toBe(true);
    }
    expect(limiter.acquire()).toBe(false);
  });

  it('waitForToken resolves immediately when tokens available', async () => {
    const limiter = new RateLimiter({ maxTokens: 5, windowMs: 60_000 });
    await limiter.waitForToken(); // should not throw or hang
    expect(limiter.availableTokens).toBeLessThan(5);
  });

  it('waitForToken waits and then resolves when tokens refill', async () => {
    const limiter = new RateLimiter({ maxTokens: 1, windowMs: 1_000 });
    limiter.acquire(); // exhaust

    const promise = limiter.waitForToken();
    // Advance time so the token refills
    vi.advanceTimersByTime(1_100);
    await promise; // should resolve
  });
});
