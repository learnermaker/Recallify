import { describe, it, expect, vi, afterEach } from 'vitest';

// We test the retry module by replacing the delay mechanism.
// Instead of using fake timers (which cause unhandled rejection issues),
// we mock the module's setTimeout-based delay to resolve instantly.

// We'll test the actual withRetry by importing it directly and using
// real async behavior with instant-resolving delays.

// To avoid the setTimeout delay, we create a wrapper that tests the logic.
describe('withRetry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns result on first successful attempt', async () => {
    const { withRetry } = await import('./retry');
    const fn = vi.fn().mockResolvedValue('ok');
    const result = await withRetry(fn);
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries on failure and succeeds on second attempt', async () => {
    // Speed up setTimeout to 0ms
    vi.spyOn(globalThis, 'setTimeout').mockImplementation((cb: () => void) => {
      cb();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    });

    const { withRetry } = await import('./retry');
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValue('ok');

    const result = await withRetry(fn);
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('retries up to maxRetries times then throws last error', async () => {
    vi.spyOn(globalThis, 'setTimeout').mockImplementation((cb: () => void) => {
      cb();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    });

    const { withRetry } = await import('./retry');
    let callCount = 0;
    const fn = vi.fn().mockImplementation(() => {
      callCount++;
      return Promise.reject(new Error(`error-${callCount}`));
    });

    await expect(withRetry(fn, 3)).rejects.toThrow('error-4');
    expect(fn).toHaveBeenCalledTimes(4); // 1 initial + 3 retries
  });

  it('uses exponential backoff delay pattern', async () => {
    const delays: number[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation((cb: () => void, ms?: number) => {
      delays.push(ms ?? 0);
      cb();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    });

    const { withRetry } = await import('./retry');
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error('1'))
      .mockRejectedValueOnce(new Error('2'))
      .mockRejectedValueOnce(new Error('3'))
      .mockResolvedValue('ok');

    await withRetry(fn, 3);

    // Delays should be: 2^0*1000=1000, 2^1*1000=2000, 2^2*1000=4000
    expect(delays).toEqual([1000, 2000, 4000]);
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it('respects custom maxRetries parameter', async () => {
    vi.spyOn(globalThis, 'setTimeout').mockImplementation((cb: () => void) => {
      cb();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    });

    const { withRetry } = await import('./retry');
    const fn = vi.fn().mockRejectedValue(new Error('fail'));

    await expect(withRetry(fn, 1)).rejects.toThrow('fail');
    expect(fn).toHaveBeenCalledTimes(2); // 1 initial + 1 retry
  });

  it('does not retry when maxRetries is 0', async () => {
    const { withRetry } = await import('./retry');
    const fn = vi.fn().mockRejectedValue(new Error('fail'));

    await expect(withRetry(fn, 0)).rejects.toThrow('fail');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
