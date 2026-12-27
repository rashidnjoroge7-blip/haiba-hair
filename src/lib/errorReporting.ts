import { emitSystemNoticeFromError, formatUserError } from './errors';

const MAX_LOG_LEN = 300;
const DEDUPE_WINDOW_MS = 5_000;

/**
 * Strips auth tokens, API keys, emails, phone numbers, and query strings
 * from error messages before logging or displaying them.
 */
export function sanitizeErrorText(raw: unknown): string {
  let text = '';
  if (raw instanceof Error) {
    text = raw.message || raw.name;
  } else if (typeof raw === 'string') {
    text = raw;
  } else if (raw && typeof raw === 'object' && 'message' in raw) {
    text = String((raw as { message?: unknown }).message ?? '');
  } else {
    text = String(raw ?? 'Unknown error');
  }

  const redacted = text
    // Bearer / JWT / OAuth tokens
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\b/g, '[jwt-redacted]')
    // Common secret/key parameters (URL query params or standalone key=value pairs)
    .replace(/(^|[\s?&;,])((?:key|api[_-]?key|token|access[_-]?token|id[_-]?token|secret|auth)=)[^&\s,;]+/gi, '$1$2[redacted]')
    .replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, '[api-key-redacted]')
    // Customer emails
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email-redacted]')
    // Kenyan & international phone numbers
    .replace(/(?:\+?254|0)[17][\d\s-]{7,11}\d/g, '[phone-redacted]')
    .replace(/\+\d[\d\s()-]{8,16}\d/g, '[phone-redacted]')
    // Trim whitespace & cap length
    .replace(/\s+/g, ' ')
    .trim();

  if (!redacted) return 'Unexpected error';
  return redacted.length > MAX_LOG_LEN ? `${redacted.slice(0, MAX_LOG_LEN)}…` : redacted;
}

function shouldIgnoreNoise(rawReason: unknown): boolean {
  if (rawReason instanceof Error && rawReason.name === 'AbortError') {
    return true;
  }
  const text = rawReason instanceof Error ? rawReason.message : String(rawReason ?? '');
  return (
    /ResizeObserver loop/i.test(text) ||
    /The user aborted a request/i.test(text) ||
    /Script error\.?$/i.test(text) ||
    // Ignore Vite/HMR websocket errors in preview environments
    /WebSocket/i.test(text)
  );
}

/**
 * Installs global `unhandledrejection` and `error` listeners that sanitize
 * tokens/PII before logging and notify the UI without toast storms.
 */
export function installGlobalErrorHandlers(
  onNotify?: (safeMessage: string) => void,
): () => void {
  const recentKeys = new Map<string, number>();

  const emitOnce = (safeLog: string, userMessage: string) => {
    const now = Date.now();
    const lastSeen = recentKeys.get(safeLog);
    if (lastSeen && now - lastSeen < DEDUPE_WINDOW_MS) {
      return;
    }
    recentKeys.set(safeLog, now);
    if (recentKeys.size > 30) {
      for (const [k, t] of recentKeys.entries()) {
        if (now - t >= DEDUPE_WINDOW_MS) recentKeys.delete(k);
      }
    }
    console.error('[HaibaHair]', safeLog);
    if (onNotify) {
      onNotify(userMessage);
    }
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    if (shouldIgnoreNoise(reason)) {
      return;
    }
    event.preventDefault();
    const normalized = emitSystemNoticeFromError(reason);
    const safeLog = `Unhandled rejection: ${sanitizeErrorText(reason)}`;
    // Dedicated AUTH_REQUIRED / QUOTA_EXCEEDED banners handle those states cleanly without generic toast spam.
    if (normalized.code === 'AUTH_REQUIRED' || normalized.code === 'QUOTA_EXCEEDED') {
      emitOnce(safeLog, '');
      return;
    }
    const userMessage = sanitizeErrorText(
      formatUserError(reason, 'Something went wrong in the background. Please try again.'),
    );
    emitOnce(safeLog, userMessage);
  };

  const handleWindowError = (event: ErrorEvent) => {
    const source = event.error || event.message;
    if (shouldIgnoreNoise(source)) {
      return;
    }
    const safeLog = `Runtime error: ${sanitizeErrorText(source)}`;
    emitOnce(safeLog, 'An unexpected error occurred. Please refresh if the view looks stuck.');
  };

  window.addEventListener('unhandledrejection', handleUnhandledRejection);
  window.addEventListener('error', handleWindowError);

  return () => {
    window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    window.removeEventListener('error', handleWindowError);
  };
}
