/**
 * Token-bucket rate limiter for Gemini API calls.
 *
 * Default: 15 requests per minute (Gemini free-tier limit).
 */

export interface RateLimiterOptions {
  /** Maximum tokens (requests) allowed per window. */
  maxTokens?: number;
  /** Window duration in milliseconds (default 60 000 = 1 minute). */
  windowMs?: number;
}

export class RateLimiter {
  private tokens: number;
  private readonly maxTokens: number;
  private readonly windowMs: number;
  private lastRefill: number;

  constructor(options: RateLimiterOptions = {}) {
    this.maxTokens = options.maxTokens ?? 15;
    this.windowMs = options.windowMs ?? 60_000;
    this.tokens = this.maxTokens;
    this.lastRefill = Date.now();
  }

  /** Refill tokens based on elapsed time since last refill. */
  private refill(): void {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    const tokensToAdd = (elapsed / this.windowMs) * this.maxTokens;

    if (tokensToAdd > 0) {
      this.tokens = Math.min(this.maxTokens, this.tokens + tokensToAdd);
      this.lastRefill = now;
    }
  }

  /**
   * Try to acquire a token.
   * @returns `true` if the request is allowed, `false` if rate-limited.
   */
  acquire(): boolean {
    this.refill();
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }

  /**
   * Wait until a token becomes available, then consume it.
   * Resolves immediately if a token is already available.
   */
  async waitForToken(): Promise<void> {
    if (this.acquire()) return;

    const waitMs = ((1 - this.tokens) / this.maxTokens) * this.windowMs;
    await new Promise<void>((resolve) => setTimeout(resolve, Math.ceil(waitMs)));

    // After waiting, refill and consume
    this.refill();
    this.tokens = Math.max(0, this.tokens - 1);
  }

  /** Current number of available tokens (for testing / diagnostics). */
  get availableTokens(): number {
    this.refill();
    return this.tokens;
  }
}

/** Shared singleton for Gemini API calls. */
export const geminiRateLimiter = new RateLimiter({ maxTokens: 15, windowMs: 60_000 });
