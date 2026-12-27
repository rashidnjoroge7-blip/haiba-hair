import { AppError } from './errors';

export interface FetchRetryOptions {
  /** Per-attempt timeout in milliseconds. Defaults to 12,000 ms. */
  timeoutMs?: number;
  /** Number of automatic retries (applied ONLY to idempotent GET/HEAD requests). Defaults to 2. */
  retries?: number;
  /** Fallback error message when network/timeout retries are exhausted. */
  fallbackMessage?: string;
}

const RETRYABLE_STATUS_CODES = new Set([429, 502, 503, 504]);
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD']);
const BACKOFF_DELAYS_MS = [400, 1000, 2000];

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function isNetworkTypeError(err: unknown): boolean {
  return err instanceof TypeError;
}

/**
 * Extracts a server-issued request ID from either the JSON response payload
 * or the `X-Request-Id` response header.
 */
export function extractRequestId(
  resp: Response,
  body?: unknown,
): string | undefined {
  if (body && typeof body === 'object') {
    const candidate = (body as Record<string, unknown>).requestId;
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim().slice(0, 64);
    }
  }
  const headerVal = resp.headers.get('X-Request-Id');
  if (headerVal && headerVal.trim().length > 0) {
    return headerVal.trim().slice(0, 64);
  }
  return undefined;
}

/**
 * Wraps `fetch` with an AbortController timeout and exponential-backoff retries.
 * Safety rule: automatic retries run ONLY for idempotent GET/HEAD requests so
 * orders, payments, and stock adjustments are never duplicated.
 */
export async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit = {},
  options: FetchRetryOptions = {},
): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const isIdempotent = IDEMPOTENT_METHODS.has(method);
  const timeoutMs = options.timeoutMs ?? 12_000;
  const maxRetries = isIdempotent ? Math.max(0, options.retries ?? 2) : 0;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const externalSignal = init.signal;
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    const timerId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });

      if (
        isIdempotent &&
        attempt < maxRetries &&
        RETRYABLE_STATUS_CODES.has(response.status)
      ) {
        const delay = BACKOFF_DELAYS_MS[attempt] ?? 1500;
        await wait(delay);
        continue;
      }

      return response;
    } catch (err) {
      lastError = err;

      // Never retry if the caller explicitly cancelled the request.
      if (externalSignal?.aborted && !timedOut) {
        throw err;
      }

      const retryable = timedOut || isAbortError(err) || isNetworkTypeError(err);
      if (isIdempotent && retryable && attempt < maxRetries) {
        const delay = BACKOFF_DELAYS_MS[attempt] ?? 1500;
        await wait(delay);
        continue;
      }

      if (timedOut || isAbortError(err)) {
        throw new AppError(
          options.fallbackMessage ??
            'The request took too long to respond. Please try again.',
          {
            code: 'TIMEOUT',
            isRetryable: true,
            cause: err,
          },
        );
      }

      if (isNetworkTypeError(err)) {
        throw new AppError(
          options.fallbackMessage ??
            'Could not reach the server. Please check your internet connection and try again.',
          {
            code: 'NETWORK_ERROR',
            isRetryable: true,
            cause: err,
          },
        );
      }

      throw err;
    } finally {
      clearTimeout(timerId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw new AppError(
    options.fallbackMessage ??
      'Could not reach the server after several attempts. Please try again.',
    {
      code: 'NETWORK_ERROR',
      isRetryable: true,
      cause: lastError,
    },
  );
}
