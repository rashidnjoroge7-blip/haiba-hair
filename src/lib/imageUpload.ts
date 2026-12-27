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

const EXT_TO_MIME: Record<string, (typeof ALLOWED_IMAGE_MIME_TYPES)[number]> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

const UPLOAD_STALL_TIMEOUT_MS = 25_000;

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

function resolveImageMimeType(file: File): string {
  const rawType = file.type.trim().toLowerCase();
  if (rawType === 'image/jpg' || rawType === 'image/pjpeg') return 'image/jpeg';
  if (ALLOWED_IMAGE_MIME_TYPES.includes(rawType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return rawType;
  }
  if (!rawType || rawType === 'application/octet-stream') {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (ext in EXT_TO_MIME) return EXT_TO_MIME[ext];
  }
  return rawType;
}

export function validateProductImageFile(file: File): string | null {
  const mime = resolveImageMimeType(file);
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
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

function extractServerResponse(error: unknown): string {
  if (typeof error !== 'object' || error === null) return '';
  const maybe = error as {
    serverResponse?: unknown;
    customData?: { serverResponse?: unknown };
  };
  if (typeof maybe.serverResponse === 'string') return maybe.serverResponse;
  if (typeof maybe.customData?.serverResponse === 'string') {
    return maybe.customData.serverResponse;
  }
  return '';
}

function formatStorageError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const serverResp = extractServerResponse(error);
  const message = error instanceof Error ? error.message : '';
  const combined = `${code} ${message} ${serverResp}`;

  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return 'Upload blocked by Firebase Storage permissions. Confirm you are signed in as the verified admin account and that storage.rules are published in Firebase Console → Storage → Rules.';
  }
  if (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    code === 'storage/object-not-found' ||
    (code === 'storage/unknown' && /404|not found|bucket/i.test(combined))
  ) {
    return 'Firebase Storage bucket is not enabled yet (404 Not Found). Open Firebase Console → Build → Storage → Get Started, then publish storage.rules. In the meantime, you can paste an https:// image URL or /images/<file>.jpg below.';
  }
  if (code === 'storage/retry-limit-exceeded') {
    return 'Upload timed out connecting to Firebase Storage. Verify Storage is enabled in Firebase Console (Build → Storage → Get Started) and check your internet connection, or paste an https:// image URL below.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage quota reached. Try removing unused files or upgrading your Firebase plan.';
  }
  if (code === 'storage/canceled') {
    return 'Upload was canceled.';
  }
  if (message) {
    return message;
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

  const mimeType = resolveImageMimeType(file);
  const folder = sanitizeSegment(productSlug || 'catalog');
  const baseName = sanitizeSegment(file.name.replace(/\.[^.]+$/, ''));
  const ext = MIME_TO_EXT[mimeType] || 'jpg';
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const objectPath = `products/${folder}/${unique}-${baseName}.${ext}`;

  const storageRef = ref(storage, objectPath);
  const uploadTask = uploadBytesResumable(storageRef, file, {
    contentType: mimeType,
    cacheControl: 'public, max-age=31536000, immutable',
  });

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;

    const clearTimer = () => {
      if (stallTimer !== null) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      clearTimer();
      reject(new Error(msg));
    };

    const armTimer = () => {
      clearTimer();
      stallTimer = setTimeout(() => {
        if (!settled) {
          uploadTask.cancel();
          fail(
            'Upload timed out connecting to Firebase Storage. Verify Storage is enabled in Firebase Console (Build → Storage → Get Started) and publish storage.rules, or paste an https:// image URL below.',
          );
        }
      }, UPLOAD_STALL_TIMEOUT_MS);
    };

    armTimer();

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        armTimer();
        if (snapshot.totalBytes > 0) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress?.(pct);
        }
      },
      (error) => {
        fail(formatStorageError(error));
      },
      async () => {
        clearTimer();
        if (settled) return;
        try {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          if (settled) return;
          settled = true;
          onProgress?.(100);
          resolve(url);
        } catch (error) {
          fail(formatStorageError(error));
        }
      },
    );
  });
}
