/**
 * Retry utility with exponential backoff for Firestore / Storage operations.
 * Retries up to `maxRetries` times with delays: 1s, 2s, 4s.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      // Don't retry on permission / auth errors — they won't resolve with retries
      const code =
        error && typeof error === 'object' && 'code' in error
          ? (error as { code: string }).code
          : '';
      if (
        code === 'storage/unauthorized' ||
        code === 'permission-denied' ||
        code === 'storage/retry-limit-exceeded'
      ) {
        throw error;
      }

      if (attempt < maxRetries) {
        const delay = Math.pow(2, attempt) * 1000; // 1s, 2s, 4s
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError;
}
