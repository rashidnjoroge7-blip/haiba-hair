export type AppErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_REQUIRED'
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'QUOTA_EXCEEDED'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AppErrorOptions {
  code: AppErrorCode;
  status?: number;
  fieldErrors?: Record<string, string>;
  path?: string;
  requestId?: string;
  isRetryable?: boolean;
  cause?: unknown;
}

/** Structured application error shared across API calls, Firestore ops, and form validation. */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status?: number;
  readonly fieldErrors?: Record<string, string>;
  readonly path?: string;
  readonly requestId?: string;
  readonly isRetryable: boolean;

  constructor(message: string, options: AppErrorOptions) {
    super(message);
    this.name = 'AppError';
    this.code = options.code;
    this.status = options.status;
    this.fieldErrors = options.fieldErrors;
    this.path = options.path;
    this.requestId = options.requestId;
    this.isRetryable = Boolean(options.isRetryable);
    if (options.cause !== undefined && 'cause' in this) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function isValidationError(error: unknown): error is AppError {
  return error instanceof AppError && error.code === 'VALIDATION_ERROR';
}

export function getErrorFields(error: unknown): Record<string, string> {
  if (error instanceof AppError && error.fieldErrors) {
    return error.fieldErrors;
  }
  return {};
}

interface ParsedFirestoreErrorJson {
  error?: string;
  operationType?: string;
  path?: string | null;
}

function tryParseFirestoreErrorJson(rawMessage: string): ParsedFirestoreErrorJson | null {
  const trimmed = rawMessage.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed) as ParsedFirestoreErrorJson;
    if (parsed && typeof parsed === 'object' && ('operationType' in parsed || 'path' in parsed)) {
      return parsed;
    }
  } catch {
    // not JSON
  }
  return null;
}

function mapFirebaseMessage(raw: string): { code: AppErrorCode; message: string; retryable: boolean } | null {
  const lower = raw.toLowerCase();

  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return {
      code: 'PERMISSION_DENIED',
      message: 'You do not have permission to perform this action. Please sign in with an authorized admin account and try again.',
      retryable: false,
    };
  }
  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted') || lower.includes('free daily')) {
    return {
      code: 'QUOTA_EXCEEDED',
      message: 'Daily Firestore quota has been reached. It resets tomorrow at midnight Pacific.',
      retryable: false,
    };
  }
  if (
    lower.includes('unauthenticated') ||
    lower.includes('auth/user-token-expired') ||
    lower.includes('auth/id-token-expired') ||
    lower.includes('auth/invalid-user-token') ||
    lower.includes('auth/requires-recent-login')
  ) {
    return {
      code: 'AUTH_REQUIRED',
      message: 'Your session expired. Please sign in again to continue.',
      retryable: false,
    };
  }
  if (lower.includes('client is offline') || lower.includes('unavailable')) {
    return {
      code: 'NETWORK_ERROR',
      message: 'Database is temporarily unreachable. Check your internet connection and try again.',
      retryable: true,
    };
  }
  if (lower.includes('deadline-exceeded') || lower.includes('timed out')) {
    return {
      code: 'TIMEOUT',
      message: 'The request timed out. Please try again.',
      retryable: true,
    };
  }
  if (lower.includes('not-found') || lower.includes('no document to update')) {
    return {
      code: 'NOT_FOUND',
      message: 'The requested record could not be found.',
      retryable: false,
    };
  }
  return null;
}

export function mapHttpStatusToErrorCode(status: number, serverCode?: string): AppErrorCode {
  if (serverCode === 'VALIDATION_ERROR') return 'VALIDATION_ERROR';
  if (serverCode === 'DUPLICATE_SKU' || status === 409) return 'CONFLICT';
  if (status === 400 || status === 422) return 'VALIDATION_ERROR';
  if (status === 401) return 'AUTH_REQUIRED';
  if (status === 403) return 'PERMISSION_DENIED';
  if (status === 404) return 'NOT_FOUND';
  if (status === 408) return 'TIMEOUT';
  if (status === 429) return 'QUOTA_EXCEEDED';
  if (status >= 500) return 'SERVER_ERROR';
  return 'UNKNOWN';
}

export function normalizeAppError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): AppError {
  if (error instanceof AppError) return error;

  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    const firebaseCode = error.code;
    const rawMsg = error instanceof Error ? error.message : String(error);
    const mapped = mapFirebaseMessage(`${firebaseCode} ${rawMsg}`);
    if (mapped) {
      return new AppError(mapped.message, {
        code: mapped.code,
        isRetryable: mapped.retryable,
        cause: error,
      });
    }
  }

  if (error instanceof Error) {
    const parsedFs = tryParseFirestoreErrorJson(error.message);
    if (parsedFs) {
      const inner = String(parsedFs.error || '');
      const mapped = mapFirebaseMessage(inner);
      if (mapped) {
        return new AppError(mapped.message, {
          code: mapped.code,
          path: parsedFs.path || undefined,
          isRetryable: mapped.retryable,
          cause: error,
        });
      }
      return new AppError(fallback, {
        code: 'SERVER_ERROR',
        path: parsedFs.path || undefined,
        cause: error,
      });
    }

    if (error.name === 'AbortError') {
      return new AppError('The request was canceled or timed out.', {
        code: 'TIMEOUT',
        isRetryable: true,
        cause: error,
      });
    }

    if (
      error.name === 'TypeError' &&
      /failed to fetch|networkerror|load failed/i.test(error.message)
    ) {
      return new AppError('Network error — unable to reach the server. Please check your connection.', {
        code: 'NETWORK_ERROR',
        isRetryable: true,
        cause: error,
      });
    }

    const mapped = mapFirebaseMessage(error.message);
    if (mapped) {
      return new AppError(mapped.message, {
        code: mapped.code,
        isRetryable: mapped.retryable,
        cause: error,
      });
    }

    const clean = error.message.trim();
    return new AppError(clean || fallback, {
      code: 'UNKNOWN',
      cause: error,
    });
  }

  return new AppError(fallback, { code: 'UNKNOWN', cause: error });
}

/** Converts any thrown error (including JSON FirestoreErrorInfo) into a safe, plain-language message. */
export function formatUserError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  const normalized = normalizeAppError(error, fallback);
  if (
    normalized.requestId &&
    (normalized.code === 'SERVER_ERROR' ||
      normalized.code === 'UNKNOWN' ||
      normalized.code === 'TIMEOUT')
  ) {
    return `${normalized.message} (Ref: ${normalized.requestId})`;
  }
  return normalized.message;
}

export interface SystemNotice {
  type: 'AUTH_REQUIRED' | 'QUOTA_EXCEEDED';
  message: string;
  at: number;
}

type SystemNoticeListener = (notice: SystemNotice) => void;
const noticeListeners = new Set<SystemNoticeListener>();

/** Subscribe to app-wide AUTH_REQUIRED and QUOTA_EXCEEDED notices. */
export function onSystemNotice(listener: SystemNoticeListener): () => void {
  noticeListeners.add(listener);
  return () => {
    noticeListeners.delete(listener);
  };
}

export function emitSystemNotice(type: SystemNotice['type'], message: string): void {
  const notice: SystemNotice = { type, message, at: Date.now() };
  for (const listener of noticeListeners) {
    try {
      listener(notice);
    } catch {
      // keep notifying remaining listeners
    }
  }
}

/**
 * Inspects any thrown error and emits a dedicated app-wide banner notice when
 * it represents an expired session (`AUTH_REQUIRED`) or daily quota limit (`QUOTA_EXCEEDED`).
 */
export function emitSystemNoticeFromError(error: unknown): AppError {
  const normalized = normalizeAppError(error);
  if (normalized.code === 'AUTH_REQUIRED' || normalized.code === 'QUOTA_EXCEEDED') {
    emitSystemNotice(normalized.code, normalized.message);
  }
  return normalized;
}

