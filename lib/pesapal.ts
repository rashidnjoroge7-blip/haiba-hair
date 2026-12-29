export type PesapalNotificationType = 'GET' | 'POST';

export type NormalizedPesapalStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REVERSED';

export interface PesapalIpnEntry {
  ipn_id: string;
  url: string;
  ipn_status_description: string;
  ipn_notification_type?: string;
  created_date: string;
  warning?: string;
}

export interface PesapalTransactionStatus {
  orderTrackingId: string;
  merchantReference: string;
  paymentStatus: NormalizedPesapalStatus;
  paymentMethod: string;
  description: string;
  amount: number;
  currency: string;
  confirmationCode: string;
}

export interface PesapalSubmitOrderInput {
  merchantReference: string;
  amountKes: number;
  description: string;
  callbackUrl: string;
  ipnId: string;
  customer: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
  };
}

export class PesapalApiError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'PESAPAL_ERROR') {
    super(message);
    this.name = 'PesapalApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const ALLOWED_PESAPAL_HOSTS = new Set([
  'cybqa.pesapal.com',
  'pay.pesapal.com',
]);

export function getPesapalBaseUrl(): string {
  const raw = (process.env.PESAPAL_BASE_URL || 'https://cybqa.pesapal.com/pesapalv3')
    .trim()
    .replace(/\/+$/, '');
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol !== 'https:' ||
      !ALLOWED_PESAPAL_HOSTS.has(parsed.hostname) ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    ) {
      return 'https://cybqa.pesapal.com/pesapalv3';
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return 'https://cybqa.pesapal.com/pesapalv3';
  }
}

export function getPesapalMode(): 'SANDBOX' | 'LIVE' {
  return getPesapalBaseUrl().includes('pay.pesapal.com') ? 'LIVE' : 'SANDBOX';
}

export function arePesapalCredentialsConfigured(): boolean {
  return Boolean(
    process.env.PESAPAL_CONSUMER_KEY?.trim() &&
      process.env.PESAPAL_CONSUMER_SECRET?.trim(),
  );
}

const PESAPAL_IPN_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizePesapalIpnId(raw: string): string {
  return raw.trim().replace(/^["']+|["']+$/g, '').trim();
}

export function isValidPesapalIpnId(raw: string): boolean {
  return PESAPAL_IPN_UUID_RE.test(normalizePesapalIpnId(raw));
}

export function describePesapalIpnEnvIssue(rawEnvValue: string): string | null {
  const cleaned = normalizePesapalIpnId(rawEnvValue);
  if (!cleaned) return null;
  if (PESAPAL_IPN_UUID_RE.test(cleaned)) return null;
  if (/^https?:\/\//i.test(cleaned)) {
    return 'PESAPAL_IPN_ID looks like a URL instead of a Pesapal IPN UUID. Use Register IPN URL (or Retrieve Registered IPNs) below and save the returned UUID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).';
  }
  return 'PESAPAL_IPN_ID is not a valid UUID format (expected xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx). Register or retrieve your IPN ID below and update the secret.';
}

export function getPesapalMissingSecrets(activeIpnId: string): string[] {
  const missing: string[] = [];
  if (!process.env.PESAPAL_CONSUMER_KEY?.trim()) missing.push('PESAPAL_CONSUMER_KEY');
  if (!process.env.PESAPAL_CONSUMER_SECRET?.trim()) missing.push('PESAPAL_CONSUMER_SECRET');
  if (!isValidPesapalIpnId(activeIpnId)) missing.push('PESAPAL_IPN_ID');
  return missing;
}

export function isTrustedPesapalRedirectUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      (host === 'pesapal.com' || host.endsWith('.pesapal.com'))
    );
  } catch {
    return false;
  }
}

interface PesapalErrorPayload {
  error_type?: string | null;
  code?: string | null;
  message?: string | null;
}

interface PesapalEnvelope {
  status?: string | number | null;
  error?: PesapalErrorPayload | string | null;
}

/**
 * Validates BOTH the HTTP response status and Pesapal's JSON body envelope
 * (`data.status === "200"` when present and `data.error === null`).
 * Throws a descriptive PesapalApiError if either check fails.
 */
export function assertPesapalOk<T>(
  response: Response,
  data: T,
  action: string,
): T {
  const env = (data && typeof data === 'object' && !Array.isArray(data)
    ? (data as PesapalEnvelope)
    : null);

  const errorField = env?.error ?? null;
  let hasJsonError = false;
  let detail = '';

  if (typeof errorField === 'string') {
    if (errorField.trim()) {
      hasJsonError = true;
      detail = errorField.trim();
    }
  } else if (errorField && typeof errorField === 'object') {
    const errType = typeof errorField.error_type === 'string' ? errorField.error_type.trim() : '';
    const errCode = typeof errorField.code === 'string' ? errorField.code.trim() : '';
    const errMsg = typeof errorField.message === 'string' ? errorField.message.trim() : '';
    if (errType || errCode || errMsg) {
      hasJsonError = true;
      detail = [errCode || errType, errMsg].filter(Boolean).join(': ');
    }
  }

  const statusField = env?.status;
  const hasBadJsonStatus =
    statusField !== undefined &&
    statusField !== null &&
    String(statusField).trim() !== '' &&
    String(statusField).trim() !== '200';

  if (!response.ok || hasJsonError || hasBadJsonStatus) {
    const statusLabel = statusField !== undefined && statusField !== null
      ? `status=${String(statusField)}`
      : `HTTP ${response.status}`;

    throw new PesapalApiError(
      `Pesapal ${action} failed (${statusLabel})${detail ? ` — ${detail}` : '.'}`,
      response.ok ? 502 : response.status,
      'PESAPAL_API_ERROR',
    );
  }

  return data;
}

interface TokenCache {
  token: string;
  expiresAtMs: number;
  baseUrl: string;
}

let tokenCache: TokenCache | null = null;

/**
 * Requests (and briefly caches) a Pesapal API 3.0 Bearer token strictly on the server.
 */
export async function getPesapalToken(): Promise<string> {
  const baseUrl = getPesapalBaseUrl();
  const consumerKey = process.env.PESAPAL_CONSUMER_KEY?.trim();
  const consumerSecret = process.env.PESAPAL_CONSUMER_SECRET?.trim();

  if (!consumerKey || !consumerSecret) {
    throw new PesapalApiError(
      'PESAPAL_CONSUMER_KEY and PESAPAL_CONSUMER_SECRET are not configured on the server.',
      503,
      'PESAPAL_NOT_CONFIGURED',
    );
  }

  if (
    tokenCache &&
    tokenCache.baseUrl === baseUrl &&
    tokenCache.expiresAtMs > Date.now() + 30_000
  ) {
    return tokenCache.token;
  }

  const response = await fetch(`${baseUrl}/api/Auth/RequestToken`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      consumer_key: consumerKey,
      consumer_secret: consumerSecret,
    }),
  });

  const data = (await response.json()) as {
    token?: string;
    expiryDate?: string;
    status?: string;
    error?: PesapalErrorPayload | null;
  };

  assertPesapalOk(response, data, 'authentication');

  if (!data.token) {
    throw new PesapalApiError(
      'Pesapal authentication returned an empty token.',
      502,
      'PESAPAL_EMPTY_TOKEN',
    );
  }

  const parsedExpiry = data.expiryDate ? Date.parse(data.expiryDate) : Date.now() + 4 * 60 * 1000;
  tokenCache = {
    token: data.token,
    expiresAtMs: Number.isNaN(parsedExpiry) ? Date.now() + 4 * 60 * 1000 : parsedExpiry,
    baseUrl,
  };

  return data.token;
}

function isPrivateOrMetadataIpv4(hostname: string): boolean {
  const match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const [a, b] = [Number(match[1]), Number(match[2])];
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 0) return true;
  return false;
}

function isPrivateOrMetadataHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === '0.0.0.0' || host === '::' || host === 'metadata.google.internal' || host === 'metadata') {
    return true;
  }
  if (isPrivateOrMetadataIpv4(host)) return true;

  // Block IPv4-mapped IPv6 addresses (e.g. ::ffff:169.254.169.254, ::ffff:127.0.0.1, ::ffff:a9fe:a9fe)
  if (host.startsWith('::ffff:')) {
    const mapped = host.slice('::ffff:'.length);
    if (mapped === '127.0.0.1' || mapped.startsWith('127.') || isPrivateOrMetadataIpv4(mapped)) {
      return true;
    }
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const high = parseInt(hexMatch[1], 16);
      const low = parseInt(hexMatch[2], 16);
      const a = (high >> 8) & 0xff;
      const b = high & 0xff;
      const c = (low >> 8) & 0xff;
      const d = low & 0xff;
      if (a === 127 || isPrivateOrMetadataIpv4(`${a}.${b}.${c}.${d}`)) {
        return true;
      }
    }
  }

  // Block IPv6 unique local (fc00::/7) and link-local (fe80::/10)
  if (/^(?:fc|fd)[0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) {
    return true;
  }

  return false;
}

/**
 * Validates the target IPN callback URL.
 * Rejects embedded credentials, invalid schemes, private/metadata IPv4 & IPv6 addresses,
 * and localhost in production.
 */
export function validateIpnUrl(rawUrl: string): { normalizedUrl: string; warning?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new PesapalApiError(
      'Please enter a valid IPN URL (for example https://your-domain.com/api/pesapal/ipn).',
      400,
      'INVALID_IPN_URL',
    );
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new PesapalApiError('IPN URL must use the https:// protocol.', 400, 'INVALID_IPN_URL');
  }

  if (parsed.username || parsed.password) {
    throw new PesapalApiError('IPN URL must not contain embedded credentials.', 400, 'INVALID_IPN_URL');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '::1';

  if (isLocalhost && process.env.NODE_ENV === 'production') {
    throw new PesapalApiError(
      'Localhost IPN URLs are not allowed in production. Use your public HTTPS domain.',
      400,
      'INVALID_IPN_URL',
    );
  }

  if (!isLocalhost && isPrivateOrMetadataHost(host)) {
    throw new PesapalApiError(
      'IPN URL cannot point to a private, metadata, or link-local address.',
      400,
      'INVALID_IPN_URL',
    );
  }

  if (!isLocalhost && parsed.protocol !== 'https:') {
    throw new PesapalApiError(
      'Public IPN URLs must use HTTPS so Pesapal can reach your webhook securely.',
      400,
      'INVALID_IPN_URL',
    );
  }

  return {
    normalizedUrl: parsed.toString(),
    warning: isLocalhost
      ? 'Localhost detected: Pesapal cannot send webhooks directly to localhost. Use your public HTTPS app URL when registering a live or sandbox IPN.'
      : undefined,
  };
}

function mapIpnStatusDescription(entry: Record<string, unknown>): string {
  if (typeof entry.ipn_status_description === 'string' && entry.ipn_status_description.trim()) {
    return entry.ipn_status_description.trim();
  }
  if (entry.ipn_status === 1 || entry.ipn_status === '1') return 'Active';
  if (entry.ipn_status === 0 || entry.ipn_status === '0') return 'Inactive';
  return 'Registered';
}

export async function registerPesapalIpn(params: {
  url: string;
  notificationType?: PesapalNotificationType;
}): Promise<PesapalIpnEntry> {
  const notificationType: PesapalNotificationType =
    params.notificationType === 'POST' ? 'POST' : 'GET';
  const { normalizedUrl, warning } = validateIpnUrl(params.url);

  const token = await getPesapalToken();
  const baseUrl = getPesapalBaseUrl();

  const response = await fetch(`${baseUrl}/api/URLSetup/RegisterIPN`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      url: normalizedUrl,
      ipn_notification_type: notificationType,
    }),
  });

  const data = (await response.json()) as {
    ipn_id?: string;
    url?: string;
    ipn_status?: number | string;
    ipn_status_description?: string;
    ipn_notification_type?: string;
    created_date?: string;
    status?: string;
    error?: PesapalErrorPayload | null;
  };

  assertPesapalOk(response, data, 'IPN registration');

  if (!data.ipn_id) {
    throw new PesapalApiError(
      'Pesapal did not return an ipn_id for this registration request.',
      502,
      'PESAPAL_IPN_MISSING_ID',
    );
  }

  return {
    ipn_id: data.ipn_id,
    url: data.url || normalizedUrl,
    ipn_status_description: mapIpnStatusDescription(data as Record<string, unknown>),
    ipn_notification_type: data.ipn_notification_type || notificationType,
    created_date: data.created_date || new Date().toISOString(),
    ...(warning ? { warning } : {}),
  };
}

export async function getPesapalIpnList(): Promise<PesapalIpnEntry[]> {
  const token = await getPesapalToken();
  const baseUrl = getPesapalBaseUrl();

  const response = await fetch(`${baseUrl}/api/URLSetup/GetIpnList`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  const rawData = (await response.json()) as unknown;
  assertPesapalOk(response, rawData, 'IPN list retrieval');

  const list = Array.isArray(rawData) ? rawData : [];
  return list
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => ({
      ipn_id: typeof entry.ipn_id === 'string' ? entry.ipn_id : '',
      url: typeof entry.url === 'string' ? entry.url : '',
      ipn_status_description: mapIpnStatusDescription(entry),
      ipn_notification_type:
        typeof entry.ipn_notification_type === 'string' ? entry.ipn_notification_type : undefined,
      created_date: typeof entry.created_date === 'string' ? entry.created_date : '',
    }))
    .filter((entry) => Boolean(entry.ipn_id));
}

function normalizePesapalStatus(raw: string | undefined): NormalizedPesapalStatus {
  const upper = (raw || '').toUpperCase().trim();
  if (upper === 'COMPLETED') return 'COMPLETED';
  if (upper === 'FAILED' || upper === 'INVALID') return 'FAILED';
  if (upper === 'REVERSED') return 'REVERSED';
  return 'PENDING';
}

export async function submitPesapalOrder(input: PesapalSubmitOrderInput): Promise<{
  redirectUrl: string;
  orderTrackingId: string;
  merchantReference: string;
}> {
  if (!Number.isFinite(input.amountKes) || input.amountKes <= 0) {
    throw new PesapalApiError('Order amount must be greater than 0 KES.', 400, 'INVALID_AMOUNT');
  }
  const normalizedIpnId = normalizePesapalIpnId(input.ipnId);
  if (!isValidPesapalIpnId(normalizedIpnId)) {
    throw new PesapalApiError(
      'PESAPAL_IPN_ID must be a valid Pesapal IPN UUID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx). Register or retrieve your IPN ID in Admin -> Settings.',
      400,
      'INVALID_IPN_ID',
    );
  }

  const token = await getPesapalToken();
  const baseUrl = getPesapalBaseUrl();

  const nameParts = input.customer.fullName.trim().split(/\s+/);
  const firstName = nameParts[0] || 'Customer';
  const lastName = nameParts.slice(1).join(' ') || 'Mombasa';

  const payload = {
    id: input.merchantReference,
    currency: 'KES',
    amount: Number(input.amountKes.toFixed(2)),
    description: input.description.slice(0, 100),
    callback_url: input.callbackUrl,
    notification_id: normalizedIpnId,
    billing_address: {
      email_address: input.customer.email,
      phone_number: input.customer.phone,
      country_code: 'KE',
      first_name: firstName,
      middle_name: '',
      last_name: lastName,
      line_1: input.customer.address.slice(0, 100),
      line_2: '',
      city: input.customer.city,
      state: 'Mombasa',
      postal_code: '80100',
      zip_code: '80100',
    },
  };

  const response = await fetch(`${baseUrl}/api/Transactions/SubmitOrderRequest`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as {
    order_tracking_id?: string;
    merchant_reference?: string;
    redirect_url?: string;
    status?: string;
    error?: PesapalErrorPayload | null;
  };

  assertPesapalOk(response, data, 'order submission');

  if (!data.redirect_url || !data.order_tracking_id) {
    throw new PesapalApiError(
      'Pesapal did not return a hosted checkout redirect URL.',
      502,
      'PESAPAL_SUBMIT_FAILED',
    );
  }

  if (!isTrustedPesapalRedirectUrl(data.redirect_url)) {
    throw new PesapalApiError(
      'Received an unexpected payment redirect address.',
      502,
      'PESAPAL_INVALID_REDIRECT',
    );
  }

  return {
    redirectUrl: data.redirect_url,
    orderTrackingId: data.order_tracking_id,
    merchantReference: data.merchant_reference || input.merchantReference,
  };
}

export async function getPesapalTransactionStatus(
  orderTrackingId: string,
): Promise<PesapalTransactionStatus> {
  const token = await getPesapalToken();
  const baseUrl = getPesapalBaseUrl();

  const response = await fetch(
    `${baseUrl}/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(orderTrackingId)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );

  const data = (await response.json()) as {
    payment_method?: string;
    amount?: number;
    confirmation_code?: string;
    payment_status_description?: string;
    description?: string;
    currency?: string;
    merchant_reference?: string;
    status?: string;
    error?: PesapalErrorPayload | null;
  };

  assertPesapalOk(response, data, 'transaction status lookup');

  return {
    orderTrackingId,
    merchantReference: data.merchant_reference || '',
    paymentStatus: normalizePesapalStatus(data.payment_status_description),
    paymentMethod: data.payment_method || 'Pesapal',
    description: data.description || data.payment_status_description || 'Status verified',
    amount: typeof data.amount === 'number' ? data.amount : 0,
    currency: data.currency || 'KES',
    confirmationCode: data.confirmation_code || '',
  };
}
