import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, storage } from './firebase';

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

function sanitizeSegment(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return cleaned || 'item';
}

export function validateProductImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return `"${file.name}" is not a supported image format. Use JPG, PNG, WebP, or AVIF.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" appears to be empty.`;
  }
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return `"${file.name}" is ${mb} MB. Please keep product images under 5 MB.`;
  }
  return null;
}

function formatStorageError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return 'Upload blocked by Firebase Storage permissions. Enable Storage in your Firebase console and publish storage.rules for your admin account.';
  }
  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
    return 'Firebase Storage is not enabled yet for this project. Open Firebase Console → Build → Storage → Get Started to enable uploads.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage quota reached. Try removing unused files or upgrading your Firebase plan.';
  }
  if (code === 'storage/canceled') {
    return 'Upload was canceled.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Could not upload image. Please try again.';
}

export async function uploadProductImage(
  file: File,
  productSlug: string,
  onProgress?: (percent: number) => void,
): Promise<string> {
  if (!auth.currentUser) {
    throw new Error('Please sign in as admin before uploading product images.');
  }

  const validationError = validateProductImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const folder = sanitizeSegment(productSlug || 'catalog');
  const baseName = sanitizeSegment(file.name.replace(/\.[^.]+$/, ''));
  const ext = MIME_TO_EXT[file.type] || 'jpg';
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const objectPath = `products/${folder}/${unique}-${baseName}.${ext}`;

  const storageRef = ref(storage, objectPath);
  const uploadTask = uploadBytesResumable(storageRef, file, {
    contentType: file.type,
    cacheControl: 'public, max-age=31536000, immutable',
  });

  return new Promise<string>((resolve, reject) => {
    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress?.(pct);
        }
      },
      (error) => {
        reject(new Error(formatStorageError(error)));
      },
      async () => {
        try {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          onProgress?.(100);
          resolve(url);
        } catch (error) {
          reject(new Error(formatStorageError(error)));
        }
      },
    );
  });
}
