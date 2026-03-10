import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
  listAll,
} from 'firebase/storage';
import { storage } from '@/lib/firebase';
import type { PageImage } from '@/types';
import { withRetry } from './firestore/retry';

/**
 * Build the storage path for a PDF page image.
 * Pattern: /pdfs/{chapterId}/pages/page-{NNN}.png
 */
export function buildPagePath(chapterId: string, pageNumber: number): string {
  const padded = String(pageNumber).padStart(3, '0');
  return `pdfs/${chapterId}/pages/page-${padded}.png`;
}

/**
 * Quick connectivity check — uploads a tiny test blob and deletes it.
 * Surfaces the real Firebase error early instead of waiting for retry timeouts.
 * Times out after 10 seconds to avoid the SDK's long internal retry loop.
 */
export async function verifyStorageConnectivity(): Promise<void> {
  const testRef = ref(storage, '__connectivity_test__');

  const timeoutMs = 10_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    await Promise.race([
      uploadBytes(testRef, new Uint8Array([0]), {
        contentType: 'application/octet-stream',
      }),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () =>
          reject(
            new Error(
              'Firebase Storage is not reachable. Please ensure Storage is enabled in your Firebase Console ' +
                '(Build → Storage → Get Started) and that the bucket name in your .env matches the one in the console.'
            )
          )
        );
      }),
    ]);
    // Clean up test file
    await deleteObject(testRef).catch(() => {});
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('Firebase Storage is not reachable')) {
      throw err;
    }
    const code =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code: string }).code
        : '';
    if (code === 'storage/unauthorized' || code === 'storage/retry-limit-exceeded') {
      throw new Error(
        'Cannot reach Firebase Storage. Please ensure Storage is enabled in your Firebase Console ' +
          '(Build → Storage → Get Started) and that the storage rules allow writes.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Upload a single PDF page image to Firebase Storage.
 */
export async function uploadPageImage(
  chapterId: string,
  pageNumber: number,
  imageData: Blob | Uint8Array
): Promise<PageImage> {
  const storagePath = buildPagePath(chapterId, pageNumber);
  const storageRef = ref(storage, storagePath);

  return withRetry(async () => {
    await uploadBytes(storageRef, imageData, {
      contentType: 'image/png',
    });
    const downloadUrl = await getDownloadURL(storageRef);
    return {
      pageNumber,
      storagePath,
      downloadUrl,
    };
  }, 2); // fewer retries — fail faster
}

/**
 * Upload multiple PDF page images for a chapter.
 */
export async function uploadAllPages(
  chapterId: string,
  pages: { pageNumber: number; imageData: Blob | Uint8Array }[]
): Promise<PageImage[]> {
  const results: PageImage[] = [];
  for (const page of pages) {
    const result = await uploadPageImage(
      chapterId,
      page.pageNumber,
      page.imageData
    );
    results.push(result);
  }
  return results;
}

/**
 * Get the download URL for a specific page image.
 */
export async function getPageImageUrl(
  chapterId: string,
  pageNumber: number
): Promise<string> {
  const storagePath = buildPagePath(chapterId, pageNumber);
  const storageRef = ref(storage, storagePath);
  return getDownloadURL(storageRef);
}

/**
 * List all page images stored for a chapter.
 */
export async function listChapterPages(
  chapterId: string
): Promise<PageImage[]> {
  const folderRef = ref(storage, `pdfs/${chapterId}/pages`);
  const result = await listAll(folderRef);

  const pages: PageImage[] = await Promise.all(
    result.items.map(async (itemRef) => {
      const downloadUrl = await getDownloadURL(itemRef);
      const match = itemRef.name.match(/page-(\d+)\.png$/);
      const pageNumber = match ? parseInt(match[1], 10) : 0;
      return {
        pageNumber,
        storagePath: itemRef.fullPath,
        downloadUrl,
      };
    })
  );

  return pages.sort((a, b) => a.pageNumber - b.pageNumber);
}

/**
 * Delete a single page image from storage.
 */
export async function deletePageImage(
  chapterId: string,
  pageNumber: number
): Promise<void> {
  const storagePath = buildPagePath(chapterId, pageNumber);
  const storageRef = ref(storage, storagePath);
  return withRetry(() => deleteObject(storageRef));
}

/**
 * Delete all page images for a chapter.
 */
export async function deleteChapterPages(chapterId: string): Promise<void> {
  const folderRef = ref(storage, `pdfs/${chapterId}/pages`);
  const result = await listAll(folderRef);
  await Promise.all(
    result.items.map((itemRef) =>
      withRetry(() => deleteObject(itemRef))
    )
  );
}
