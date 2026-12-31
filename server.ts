import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import {
  PesapalApiError,
  arePesapalCredentialsConfigured,
  describePesapalIpnEnvIssue,
  getPesapalIpnList,
  getPesapalMissingSecrets,
  getPesapalMode,
  getPesapalTransactionStatus,
  isValidPesapalIpnId,
  normalizePesapalIpnId,
  registerPesapalIpn,
  submitPesapalOrder,
} from './lib/pesapal.ts';
import {
  RepositoryError,
  adjustInventoryAdmin,
  archiveProductAdmin,
  checkAdminDocExists,
  clearPendingCheckoutHold,
  createProductAdmin,
  getActiveProductsByIds,
  getActiveStockReservationTotals,
  getDatabaseStatus,
  getPromoCodeByExactCode,
  getPublicDeliveryZone,
  getPublicProductBySlug,
  listAllProductsAdmin,
  listCategories,
  listInventoryLogsAdmin,
  listPublicProducts,
  recordPendingCheckoutHold,
  seedProductsDatabaseAdmin,
  updateProductAdmin,
} from './lib/db.ts';
import { BOOTSTRAP_ADMIN_EMAIL } from './src/lib/authUtils.ts';
import { evaluatePromoCode, normalizePromoCode } from './src/lib/promo.ts';
import { getProductVariantConfig, resolveSelectedVariant } from './src/lib/variants.ts';
import {
  DEFAULT_CANONICAL_ORIGIN,
  DEFAULT_OG_IMAGE_ALT,
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  buildProductJsonLd,
  escapeXml,
  formatProductSeoTitle,
  getRouteSeoMeta,
  injectSeoIntoHtml,
  isCrawlerFriendlyImageUrl,
  normalizePathname,
  resolveOgImageUrl,
  toAbsoluteSeoUrl,
  truncateMetaDescription,
} from './src/lib/seoSchema.ts';
import type { Product as StoreProduct } from './src/lib/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase projectId from firebase-applet-config.json if available (for ID token verification)
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
    if (parsed.projectId) firebaseProjectId = parsed.projectId;
  }
} catch {
  // Ignore config read error; token verification will safely reject admin actions if unconfigured
}

function getAllowedAdminEmails(): Set<string> {
  const emails = new Set<string>([BOOTSTRAP_ADMIN_EMAIL.toLowerCase()]);
  const envEmails = process.env.ADMIN_EMAIL || '';
  for (const raw of envEmails.split(',')) {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed) emails.add(trimmed);
  }
  return emails;
}

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

async function verifyAdminToken(req: Request): Promise<
  | { ok: true; email: string; token: string }
  | { ok: false; status: 401 | 403 | 503; error: string; message: string }
> {
  let payload: Record<string, unknown>;
  let token = '';
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return { ok: false, status: 401, error: 'UNAUTHORIZED', message: 'Admin sign-in is required.' };
    }
    token = header.slice('Bearer '.length).trim();
    if (!token || !firebaseProjectId) {
      return { ok: false, status: 401, error: 'UNAUTHORIZED', message: 'Unable to verify admin credentials.' };
    }

    const verified = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });
    payload = verified.payload as Record<string, unknown>;
  } catch {
    return { ok: false, status: 401, error: 'UNAUTHORIZED', message: 'Your session expired. Please sign in again.' };
  }

  const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  if (!emailVerified) {
    return { ok: false, status: 403, error: 'FORBIDDEN', message: 'A verified Google email is required for admin access.' };
  }

  const allowed = getAllowedAdminEmails();
  if (allowed.has(email)) {
    return { ok: true, email, token };
  }

  const uid =
    typeof payload.sub === 'string'
      ? payload.sub
      : typeof payload.user_id === 'string'
        ? payload.user_id
        : '';
  if (!uid) {
    return { ok: false, status: 403, error: 'FORBIDDEN', message: 'This account does not have admin permission.' };
  }

  try {
    const isDelegatedAdmin = await checkAdminDocExists(uid, token);
    if (!isDelegatedAdmin) {
      return { ok: false, status: 403, error: 'FORBIDDEN', message: 'This account does not have admin permission.' };
    }
    return { ok: true, email, token };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'SERVICE_UNAVAILABLE',
      message: 'Unable to verify admin permissions right now. Please try again.',
    };
  }
}

async function verifyAdminBearer(req: Request, res: Response, next: NextFunction): Promise<void> {
  const result = await verifyAdminToken(req);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error, message: result.message });
    return;
  }
  res.locals.adminEmail = result.email;
  res.locals.bearerToken = result.token;
  next();
}

function getRequestId(res: Response): string {
  return String(res.locals.requestId || 'unknown');
}

function toZodFieldErrors(issues: z.ZodIssue[]): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

function sendValidationError(
  res: Response,
  issues: z.ZodIssue[],
  fallbackMessage: string,
): void {
  const fieldErrors = toZodFieldErrors(issues);
  res.status(400).json({
    error: 'VALIDATION_ERROR',
    message: issues[0]?.message || fallbackMessage,
    fieldErrors,
    requestId: getRequestId(res),
  });
}

function handleRepositoryError(res: Response, error: unknown, fallbackMessage: string): void {
  const requestId = getRequestId(res);
  if (error instanceof RepositoryError) {
    res.status(error.statusCode).json({
      error: error.code,
      message: error.message,
      requestId,
    });
    return;
  }
  console.error(`[${requestId}] Repository error:`, error instanceof Error ? error.message : String(error));
  res.status(500).json({
    error: 'REPOSITORY_ERROR',
    message: IS_PROD ? fallbackMessage : error instanceof Error ? error.message : fallbackMessage,
    requestId,
  });
}

const SAFE_LOCAL_IMAGE_RE = /^\/(?:src\/assets\/)?images\/[a-zA-Z0-9_\-]+\.(?:jpg|jpeg|png|webp|avif)$/;

function isSafeImageUrl(val: string): boolean {
  if (!val) return true;
  if (SAFE_LOCAL_IMAGE_RE.test(val)) return true;
  if (/\s/.test(val)) return false;
  try {
    const parsed = new URL(val);
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const SAFE_HOST_RE = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*|\[[0-9a-fA-F:]+\])(?::[1-9]\d{0,4})?$/;

function isTrustedRequestHost(rawHost: string): boolean {
  if (!SAFE_HOST_RE.test(rawHost)) return false;
  if (!IS_PROD) return true;
  const hostname = rawHost.split(':')[0].toLowerCase();
  if (hostname === 'haibahair.co.ke' || hostname === 'www.haibahair.co.ke') return true;
  if (hostname.endsWith('.vercel.app') || hostname.endsWith('.run.app')) return true;
  const vercelProd = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim().toLowerCase();
  const vercelUrl = (process.env.VERCEL_URL || '').trim().toLowerCase();
  if (vercelProd && hostname === vercelProd) return true;
  if (vercelUrl && hostname === vercelUrl) return true;
  return false;
}

function resolveAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && !envUrl.includes('MY_APP_URL')) {
    try {
      const parsed = new URL(envUrl);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password) {
        return parsed.origin;
      }
    } catch {
      // Fall through to validated platform/request host
    }
  }

  const rawProto = (
    (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() ||
    req.protocol ||
    'https'
  ).toLowerCase();
  const proto = IS_PROD ? 'https' : rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';

  const rawHost = (
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    ''
  );
  if (rawHost && isTrustedRequestHost(rawHost)) {
    return `${proto}://${rawHost}`;
  }

  const vercelHost = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '').trim();
  if (vercelHost && SAFE_HOST_RE.test(vercelHost)) {
    return `https://${vercelHost}`;
  }

  return IS_PROD ? 'https://haibahair.co.ke' : `http://localhost:${PORT}`;
}

function createRateLimiter(options: { windowMs: number; maxRequests: number; message: string }) {
  const buckets = new Map<string, number[]>();
  const { windowMs, maxRequests, message } = options;
  let requestCounter = 0;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = req.ip || req.socket.remoteAddress || 'unknown';

    const existing = buckets.get(key) || [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message,
        requestId: getRequestId(res),
      });
      return;
    }

    recent.push(now);
    buckets.set(key, recent);

    // Periodically prune expired buckets to bound memory usage
    requestCounter += 1;
    if (requestCounter % 200 === 0 || buckets.size > 2000) {
      for (const [bucketKey, timestamps] of buckets) {
        const active = timestamps.filter((ts) => ts > cutoff);
        if (active.length === 0) {
          buckets.delete(bucketKey);
        } else {
          buckets.set(bucketKey, active);
        }
      }
    }

    next();
  };
}

let runtimeIpnId: string = '';

function getActiveIpnId(): string {
  const envIpn = normalizePesapalIpnId(process.env.PESAPAL_IPN_ID || '');
  if (isValidPesapalIpnId(envIpn)) return envIpn;
  if (isValidPesapalIpnId(runtimeIpnId)) return normalizePesapalIpnId(runtimeIpnId);
  return '';
}

function getIpnEnvIssue(): string | null {
  return describePesapalIpnEnvIssue(process.env.PESAPAL_IPN_ID || '');
}

function isValidConfiguredAppUrl(): { configured: boolean; isHttps: boolean; isLocalhost: boolean } {
  const raw = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (!raw || raw.includes('MY_APP_URL')) {
    return { configured: false, isHttps: false, isLocalhost: false };
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { configured: false, isHttps: false, isLocalhost: false };
    }
    const host = parsed.hostname.toLowerCase();
    const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    return { configured: true, isHttps: parsed.protocol === 'https:', isLocalhost };
  } catch {
    return { configured: false, isHttps: false, isLocalhost: false };
  }
}

function getProductionEnvDiagnostics(activeIpnId: string) {
  const mode = getPesapalMode();
  const credentialsConfigured = arePesapalCredentialsConfigured();
  const ipnConfigured = Boolean(activeIpnId);
  const missingSecrets = getPesapalMissingSecrets(activeIpnId);
  const appUrlState = isValidConfiguredAppUrl();
  const warnings: string[] = [];

  if (!appUrlState.configured) {
    warnings.push('APP_URL is not set to your public HTTPS domain (for example https://haibahair.co.ke).');
  } else if (!appUrlState.isHttps || appUrlState.isLocalhost) {
    warnings.push('APP_URL should use a public https:// domain in production so Pesapal callbacks and IPNs work reliably.');
  }
  if (mode !== 'LIVE') {
    warnings.push('PESAPAL_BASE_URL is pointing to Sandbox. Switch to https://pay.pesapal.com/v3 for real M-Pesa and card payments.');
  }
  if (!credentialsConfigured) {
    warnings.push('PESAPAL_CONSUMER_KEY and PESAPAL_CONSUMER_SECRET are not configured yet.');
  }
  if (!ipnConfigured) {
    warnings.push('PESAPAL_IPN_ID is missing or invalid. Register your live IPN URL in Admin Settings.');
  }

  return {
    appUrlConfigured: appUrlState.configured && appUrlState.isHttps && !appUrlState.isLocalhost,
    productionReady:
      IS_PROD &&
      mode === 'LIVE' &&
      credentialsConfigured &&
      ipnConfigured &&
      appUrlState.configured &&
      appUrlState.isHttps &&
      !appUrlState.isLocalhost,
    missingSecrets,
    warnings,
    nodeEnv: process.env.NODE_ENV || 'development',
  };
}

function handlePesapalError(res: Response, error: unknown, fallbackMessage: string): void {
  const requestId = getRequestId(res);
  if (error instanceof PesapalApiError) {
    res.status(error.statusCode).json({
      error: error.code,
      message: error.message,
      requestId,
    });
    return;
  }
  console.error(`[${requestId}] Pesapal error:`, error instanceof Error ? error.message : String(error));
  res.status(500).json({
    error: 'PESAPAL_ERROR',
    message: IS_PROD ? fallbackMessage : error instanceof Error ? error.message : fallbackMessage,
    requestId,
  });
}

// Track recent IPN notifications in memory for quick admin inspection
interface IpnEvent {
  orderTrackingId: string;
  merchantReference: string;
  notificationType: string;
  receivedAt: string;
  verifiedStatus?: string;
  paymentMethod?: string;
  verifiedAmount?: number;
  verifiedCurrency?: string;
  confirmationCode?: string;
}
const recentIpnEvents: IpnEvent[] = [];
const ipnStats: {
  lastReceivedAt: string;
  lastErrorAt: string;
  lastErrorMessage: string;
} = {
  lastReceivedAt: '',
  lastErrorAt: '',
  lastErrorMessage: '',
};

const registerIpnSchema = z.object({
  url: z.string().trim().min(1).max(500).optional(),
  notificationType: z.enum(['GET', 'POST']).optional(),
});

const checkoutItemSchema = z.object({
  productId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  sku: z.string().trim().max(80).optional(),
  quantity: z.number().int().min(1).max(1000),
  expectedUnitPriceKes: z.number().finite().min(0).max(10_000_000).optional(),
});

const checkoutSchema = z.object({
  merchantReference: z.string().min(4).max(64).regex(/^[A-Z0-9\-_]+$/),
  deliveryZoneId: z.string().trim().min(1).max(64),
  promoCode: z.string().trim().max(32).optional(),
  items: z.array(checkoutItemSchema).min(1).max(25),
  description: z.string().min(3).max(100),
  customer: z.object({
    fullName: z.string().min(2).max(120),
    email: z.string().email().max(160),
    phone: z.string().regex(/^(?:\+254|254|0)[17][0-9]{8}$/),
    address: z.string().min(5).max(200),
    city: z.string().min(2).max(80).default('Mombasa'),
  }),
});

function computeAuthoritativeUnitPrice(
  product: StoreProduct,
  requestedSku?: string,
): { unitPriceKes: number; matchedSku: string } | null {
  const cleanSku = (requestedSku || product.sku).trim();
  if (!cleanSku || cleanSku === product.sku) {
    return { unitPriceKes: Math.round(product.priceKes), matchedSku: product.sku };
  }
  const config = getProductVariantConfig(product);
  if (!config) return null;

  const secondaryChoices = config.secondaryOptions?.length ? config.secondaryOptions : [undefined];
  for (const primary of config.primaryOptions) {
    for (const secondary of secondaryChoices) {
      const candidate = resolveSelectedVariant(
        product,
        config,
        primary.id,
        secondary?.id || '',
      );
      if (candidate.sku === cleanSku) {
        return { unitPriceKes: candidate.unitPriceKes, matchedSku: candidate.sku };
      }
    }
  }
  return null;
}

const safeImageUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    isSafeImageUrl,
    'Image URL must be https://, http://, /images/<file>.jpg, or /src/assets/images/<file>.jpg.',
  );

const createProductSchema = z.object({
  title: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(140).optional(),
  sku: z
    .string()
    .trim()
    .min(2)
    .max(48)
    .regex(/^[A-Za-z0-9\-_]+$/, 'SKU may only use letters, numbers, hyphens, or underscores.'),
  category: z.string().trim().min(2).max(60),
  tags: z.array(z.string().trim().max(40)).max(10).optional(),
  price: z.number().finite().min(0).max(10_000_000),
  compareAtPrice: z.number().finite().min(0).max(10_000_000).optional(),
  costPriceKes: z.number().finite().min(0).max(10_000_000).optional(),
  stock: z.number().finite().min(0).max(100_000).optional(),
  variantStock: z
    .record(
      z.string().trim().min(1).max(64).regex(/^[A-Z0-9\-_]+$/),
      z.number().int().min(0).max(100_000),
    )
    .refine((m) => Object.keys(m).length <= 40, 'Maximum 40 variant stock SKUs allowed.')
    .optional(),
  lowStockThreshold: z.number().finite().min(0).max(10_000).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).optional(),
  featured: z.boolean().optional(),
  shortDescription: z.string().trim().max(280).optional(),
  description: z.string().trim().max(2000).optional(),
  details: z.string().trim().max(800).optional(),
  images: z.array(safeImageUrlSchema).max(8).optional(),
  relatedProductIds: z.array(z.string().trim().max(128)).max(6).optional(),
  visualKey: z.string().trim().max(40).optional(),
  lengths: z.array(z.string().trim().max(24)).max(12).optional(),
  colors: z.array(z.string().trim().max(48)).max(12).optional(),
  densities: z.array(z.string().trim().max(24)).max(8).optional(),
  texture: z.string().trim().max(60).optional(),
  laceType: z.string().trim().max(60).optional(),
  hairOrigin: z.string().trim().max(80).optional(),
  capSize: z.string().trim().max(60).optional(),
});

const updateProductSchema = createProductSchema.partial();

const adjustInventorySchema = z.object({
  productId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  variantSku: z.string().trim().toUpperCase().max(64).regex(/^[A-Z0-9\-_]*$/).optional(),
  adjustmentType: z.enum(['RESTOCK', 'SALE', 'CORRECTION', 'RETURN', 'DAMAGED', 'GIFT']),
  quantityDelta: z
    .number()
    .int()
    .finite()
    .min(-100_000, 'Adjustment quantity cannot be less than -100,000.')
    .max(100_000, 'Adjustment quantity cannot exceed 100,000.')
    .refine((n) => n !== 0, 'Adjustment quantity cannot be 0.'),
  reason: z.string().trim().max(300).default('Manual inventory adjustment'),
});

const seedProductsSchema = z.object({
  overwriteExisting: z.boolean().optional(),
});

export async function createApp(options: { attachStatic?: boolean } = {}): Promise<express.Express> {
  const { attachStatic = true } = options;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'");
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use('/api', (req, res, next) => {
    const incomingId = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'].trim() : '';
    const safeId = /^[a-zA-Z0-9\-_]{6,32}$/.test(incomingId)
      ? incomingId
      : crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    res.locals.requestId = safeId;
    res.setHeader('X-Request-Id', safeId);
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  const checkoutLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 15,
    message: 'Too many checkout requests. Please wait a minute and try again.',
  });
  const statusLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    message: 'Too many payment status checks. Please wait a moment and try again.',
  });
  const ipnLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 60,
    message: 'Rate limit exceeded.',
  });

  const catalogLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 120,
    message: 'Too many catalog requests. Please slow down and try again.',
  });

  app.get('/api/health', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'haibahair',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/sitemap.xml', catalogLimiter, async (_req, res) => {
    const origin = DEFAULT_CANONICAL_ORIGIN;
    const staticEntries: Array<{
      loc: string;
      lastmod?: string;
      changefreq: string;
      priority: string;
      imageLoc?: string;
      imageTitle?: string;
    }> = [
      { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
      { loc: `${origin}/shipping`, changefreq: 'monthly', priority: '0.6' },
      { loc: `${origin}/returns`, changefreq: 'monthly', priority: '0.6' },
      { loc: `${origin}/track`, changefreq: 'monthly', priority: '0.5' },
      { loc: `${origin}/privacy`, changefreq: 'yearly', priority: '0.4' },
      { loc: `${origin}/terms`, changefreq: 'yearly', priority: '0.4' },
    ];
    let productEntries: typeof staticEntries = [];
    try {
      const result = await listPublicProducts({ limit: 200 });
      productEntries = result.products
        .filter((p) => p.status === 'ACTIVE' && p.slug)
        .map((p) => {
          const primaryImage = p.images?.find((img) => isCrawlerFriendlyImageUrl(img));
          return {
            loc: `${origin}/products/${encodeURIComponent(p.slug)}`,
            ...(p.updatedAt ? { lastmod: p.updatedAt.slice(0, 10) } : {}),
            changefreq: 'weekly',
            priority: '0.8',
            ...(primaryImage
              ? { imageLoc: toAbsoluteSeoUrl(origin, primaryImage), imageTitle: p.title }
              : {}),
          };
        });
    } catch {
      // Fall back to static routes if catalog cannot be reached
    }
    const allEntries = [...staticEntries, ...productEntries];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
      ...allEntries.map((entry) =>
        [
          '  <url>',
          `    <loc>${escapeXml(entry.loc)}</loc>`,
          ...(entry.lastmod ? [`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`] : []),
          `    <changefreq>${entry.changefreq}</changefreq>`,
          `    <priority>${entry.priority}</priority>`,
          ...(entry.imageLoc
            ? [
                '    <image:image>',
                `      <image:loc>${escapeXml(entry.imageLoc)}</image:loc>`,
                ...(entry.imageTitle
                  ? [`      <image:title>${escapeXml(entry.imageTitle)}</image:title>`]
                  : []),
                '    </image:image>',
              ]
            : []),
          '  </url>',
        ].join('\n'),
      ),
      '</urlset>',
    ].join('\n');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  });

  // ---------- Public Storefront Catalog API ----------
  app.get('/api/products', catalogLimiter, async (req, res) => {
    try {
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const featured = req.query.featured === 'true';
      const inStock = req.query.inStock === 'true';
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const page = req.query.page ? Number(req.query.page) : undefined;

      const result = await listPublicProducts({
        category,
        search,
        featured,
        inStock,
        limit: Number.isFinite(limit) ? limit : undefined,
        page: Number.isFinite(page) ? page : undefined,
      });
      res.set('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to load products.');
    }
  });

  app.get('/api/products/:slug', catalogLimiter, async (req, res) => {
    try {
      const slug = String(req.params.slug || '').trim();
      if (!slug || slug.length > 140) {
        res.status(400).json({ error: 'INVALID_SLUG', message: 'Invalid product slug.' });
        return;
      }
      const data = await getPublicProductBySlug(slug);
      if (!data) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Product not found.' });
        return;
      }
      res.set('Cache-Control', 'no-store');
      res.json(data);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to load product details.');
    }
  });

  app.get('/api/categories', catalogLimiter, async (_req, res) => {
    try {
      const data = await listCategories();
      res.set('Cache-Control', 'no-store');
      res.json(data);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to load categories.');
    }
  });

  app.post('/api/promotions/validate', statusLimiter, async (req, res) => {
    const schema = z.object({
      code: z.string().trim().min(2).max(32),
      subtotalKes: z.number().finite().min(0).max(50_000_000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error.issues, 'Enter a valid promo code.');
      return;
    }
    try {
      const cleanCode = normalizePromoCode(parsed.data.code);
      const promo = await getPromoCodeByExactCode(cleanCode);
      const result = evaluatePromoCode(promo, parsed.data.subtotalKes);
      res.set('Cache-Control', 'no-store');
      if (!result.valid) {
        res.status(404).json({ ...result, message: result.reason });
        return;
      }
      res.json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to validate promo code right now.');
    }
  });

  // ---------- Admin Database Status & Seeding API (Protected) ----------
  app.get('/api/admin/database/status', verifyAdminBearer, async (_req, res) => {
    try {
      const bearerToken = String(res.locals.bearerToken || '');
      const status = await getDatabaseStatus(bearerToken);
      res.set('Cache-Control', 'no-store');
      res.json(status);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to read database status.');
    }
  });

  app.post('/api/admin/products/seed', verifyAdminBearer, async (req, res) => {
    const parsed = seedProductsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendValidationError(res, parsed.error.issues, 'Invalid seed request payload.');
      return;
    }

    try {
      const bearerToken = String(res.locals.bearerToken || '');
      const adminEmail = String(res.locals.adminEmail || 'admin');
      const result = await seedProductsDatabaseAdmin(
        bearerToken,
        adminEmail,
        Boolean(parsed.data.overwriteExisting),
      );
      res.json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to seed products database.');
    }
  });

  // ---------- Admin Product CRUD API (Protected) ----------
  app.get('/api/admin/products', verifyAdminBearer, async (req, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const bearerToken = String(res.locals.bearerToken || '');

      const data = await listAllProductsAdmin({ search, category, status }, bearerToken);
      res.set('Cache-Control', 'no-store');
      res.json(data);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to load admin products.');
    }
  });

  app.post('/api/admin/products', verifyAdminBearer, async (req, res) => {
    const parsed = createProductSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error.issues, 'Invalid product payload.');
      return;
    }

    try {
      const bearerToken = String(res.locals.bearerToken || '');
      const adminEmail = String(res.locals.adminEmail || 'admin');
      const result = await createProductAdmin(parsed.data, bearerToken, adminEmail);
      res.status(201).json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to create product.');
    }
  });

  app.patch('/api/admin/products/:id', verifyAdminBearer, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid product ID.' });
      return;
    }

    const parsed = updateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error.issues, 'Invalid product update payload.');
      return;
    }

    try {
      const bearerToken = String(res.locals.bearerToken || '');
      const adminEmail = String(res.locals.adminEmail || 'admin');
      const result = await updateProductAdmin(id, parsed.data, bearerToken, adminEmail);
      res.json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to update product.');
    }
  });

  app.delete('/api/admin/products/:id', verifyAdminBearer, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'INVALID_ID', message: 'Invalid product ID.' });
      return;
    }

    try {
      const bearerToken = String(res.locals.bearerToken || '');
      const adminEmail = String(res.locals.adminEmail || 'admin');
      const result = await archiveProductAdmin(id, bearerToken, adminEmail);
      res.json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to archive product.');
    }
  });

  // ---------- Admin Inventory Control API (Protected) ----------
  app.get('/api/admin/inventory/logs', verifyAdminBearer, async (req, res) => {
    try {
      const bearerToken = String(res.locals.bearerToken || '');
      const productId = typeof req.query.productId === 'string' ? req.query.productId : undefined;
      const limitRaw = req.query.limit ? Number(req.query.limit) : undefined;
      const limit = Number.isFinite(limitRaw) ? limitRaw : undefined;
      const result = await listInventoryLogsAdmin(bearerToken, productId, limit);
      res.set('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to load inventory logs.');
    }
  });

  app.post('/api/admin/inventory/adjust', verifyAdminBearer, async (req, res) => {
    const parsed = adjustInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error.issues, 'Invalid inventory adjustment payload.');
      return;
    }

    try {
      const bearerToken = String(res.locals.bearerToken || '');
      const adminEmail = String(res.locals.adminEmail || 'admin');
      const result = await adjustInventoryAdmin(parsed.data, bearerToken, adminEmail);
      res.json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to adjust inventory.');
    }
  });

  // Safe public gateway readiness indicator (never exposes keys or secrets; detailed diagnostics are admin-only)
  app.get('/api/pesapal/config', async (req, res) => {
    const baseAppUrl = resolveAppBaseUrl(req);
    const activeIpnId = getActiveIpnId();
    const ipnIssue = getIpnEnvIssue();
    const credentialsConfigured = arePesapalCredentialsConfigured();
    const ipnConfigured = Boolean(activeIpnId);
    const authHeader = req.headers.authorization || '';
    const isAdmin = authHeader.startsWith('Bearer ') ? (await verifyAdminToken(req)).ok : false;
    const diagnostics = isAdmin ? getProductionEnvDiagnostics(activeIpnId) : null;
    res.set('Cache-Control', 'no-store');
    if (!isAdmin) {
      res.json({
        mode: getPesapalMode(),
        ready: credentialsConfigured && ipnConfigured,
      });
      return;
    }
    res.json({
      mode: getPesapalMode(),
      credentialsConfigured,
      ipnConfigured,
      ipnFormatValid: !ipnIssue,
      ready: credentialsConfigured && ipnConfigured,
      ...(ipnIssue ? { ipnIssue } : {}),
      ...(diagnostics
        ? {
            missingSecrets: diagnostics.missingSecrets,
            appUrlConfigured: diagnostics.appUrlConfigured,
            productionReady: diagnostics.productionReady,
            envWarnings: diagnostics.warnings,
            nodeEnv: diagnostics.nodeEnv,
          }
        : {}),
      ipnUrl: `${baseAppUrl}/api/pesapal/ipn`,
      callbackUrl: `${baseAppUrl}/checkout/callback`,
    });
  });

  // Admin-only: List all previously registered IPN URLs and ipn_id values
  app.get('/api/pesapal/register-ipn', verifyAdminBearer, async (_req, res) => {
    try {
      const ipns = await getPesapalIpnList();
      res.set('Cache-Control', 'no-store');
      res.json({
        ipns,
        count: ipns.length,
        activeIpnIdConfigured: Boolean(getActiveIpnId()),
      });
    } catch (error) {
      handlePesapalError(res, error, 'Unable to fetch registered IPN URLs from Pesapal.');
    }
  });

  // Admin-only: Register a new IPN URL with Pesapal API 3.0
  app.post('/api/pesapal/register-ipn', verifyAdminBearer, async (req, res) => {
    const parsed = registerIpnSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Provide a valid URL and notificationType ("GET" or "POST").',
      });
      return;
    }

    const baseAppUrl = resolveAppBaseUrl(req);
    const targetUrl = parsed.data.url || `${baseAppUrl}/api/pesapal/ipn`;
    const notificationType = parsed.data.notificationType || 'GET';

    try {
      const registered = await registerPesapalIpn({
        url: targetUrl,
        notificationType,
      });
      runtimeIpnId = registered.ipn_id;

      res.json({
        ipn_id: registered.ipn_id,
        url: registered.url,
        ipn_status_description: registered.ipn_status_description,
        ipn_notification_type: registered.ipn_notification_type,
        created_date: registered.created_date,
        ...(registered.warning ? { warning: registered.warning } : {}),
        note: 'Add this ipn_id to PESAPAL_IPN_ID in Settings -> Secrets so it persists across restarts.',
      });
    } catch (error) {
      handlePesapalError(res, error, 'Unable to register IPN URL with Pesapal.');
    }
  });

  // Create Pesapal SubmitOrderRequest (server computes authoritative order total)
  app.post('/api/pesapal/checkout', checkoutLimiter, async (req, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(
        res,
        parsed.error.issues,
        'Please double-check your customer details, delivery area, and Kenyan phone number (07XX or +254...).',
      );
      return;
    }

    if (!arePesapalCredentialsConfigured()) {
      res.status(503).json({
        error: 'PESAPAL_NOT_CONFIGURED',
        message: 'Pesapal API credentials are not configured yet. Your order has been saved as Pending so you can complete setup in Settings -> Secrets and retry payment.',
      });
      return;
    }

    const ipnId = getActiveIpnId();
    if (!ipnId) {
      const ipnIssue = getIpnEnvIssue();
      res.status(503).json({
        error: 'PESAPAL_IPN_MISSING',
        message:
          ipnIssue ||
          'PESAPAL_IPN_ID is not configured yet. Open Admin -> Settings and register your IPN URL first.',
      });
      return;
    }

    try {
      const zone = await getPublicDeliveryZone(parsed.data.deliveryZoneId);
      if (!zone || !zone.enabled) {
        res.status(400).json({
          error: 'INVALID_DELIVERY_ZONE',
          message: 'The selected delivery zone is unavailable. Please refresh checkout and pick an active zone.',
        });
        return;
      }

      const [productMap, heldTotals] = await Promise.all([
        getActiveProductsByIds(
          parsed.data.items.map((i) => i.productId),
          true,
        ),
        getActiveStockReservationTotals(parsed.data.merchantReference),
      ]);
      const qtyByProduct = new Map<string, number>();
      const qtyByVariantSku = new Map<string, number>();
      const holdItems: Array<{ productId: string; sku: string; quantity: number }> = [];
      let subtotalKes = 0;

      interface CheckoutItemIssuePayload {
        productId: string;
        sku?: string;
        title?: string;
        reason: 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK' | 'PRICE_CHANGED' | 'INVALID_VARIANT';
        availableStock?: number;
        currentPriceKes?: number;
        expectedPriceKes?: number;
        requestedQty?: number;
      }
      const itemIssues: CheckoutItemIssuePayload[] = [];
      let primaryErrorCode = 'CART_ITEMS_CHANGED';

      for (const item of parsed.data.items) {
        const record = productMap.get(item.productId);
        if (!record) {
          itemIssues.push({
            productId: item.productId,
            sku: item.sku,
            reason: 'UNAVAILABLE',
            requestedQty: item.quantity,
          });
          if (primaryErrorCode === 'CART_ITEMS_CHANGED') primaryErrorCode = 'PRODUCT_UNAVAILABLE';
          continue;
        }

        const totalQtyForProduct = (qtyByProduct.get(record.id) || 0) + item.quantity;
        qtyByProduct.set(record.id, totalQtyForProduct);
        const heldForProduct = heldTotals.byProduct.get(record.id) || 0;
        const availableProductStock = Math.max(0, record.stock - heldForProduct);

        if (availableProductStock <= 0) {
          itemIssues.push({
            productId: record.id,
            sku: item.sku || record.sku,
            title: record.title,
            reason: 'OUT_OF_STOCK',
            availableStock: 0,
            requestedQty: totalQtyForProduct,
          });
          if (primaryErrorCode === 'CART_ITEMS_CHANGED') primaryErrorCode = 'INSUFFICIENT_STOCK';
          continue;
        }

        if (totalQtyForProduct > availableProductStock) {
          itemIssues.push({
            productId: record.id,
            sku: item.sku || record.sku,
            title: record.title,
            reason: 'INSUFFICIENT_STOCK',
            availableStock: availableProductStock,
            requestedQty: totalQtyForProduct,
          });
          if (primaryErrorCode === 'CART_ITEMS_CHANGED') primaryErrorCode = 'INSUFFICIENT_STOCK';
        }

        const storeProduct: StoreProduct = {
          id: record.id,
          title: record.title,
          slug: record.slug,
          sku: record.sku,
          category: record.category,
          tags: record.tags,
          priceKes: record.price,
          compareAtKes: record.compareAtPrice || 0,
          stock: record.stock,
          lowStockThreshold: record.lowStockThreshold,
          published: record.status === 'ACTIVE',
          featured: record.featured,
          archived: record.status === 'ARCHIVED',
          shortDescription: record.shortDescription,
          description: record.description,
          details: record.details,
          imageUrl: record.images[0] || '',
          images: record.images,
          pinnedRelatedIds: record.relatedProductIds,
          visualKey: record.visualKey,
          lengths: record.lengths,
          colors: record.colors,
          densities: record.densities,
          texture: record.texture,
          laceType: record.laceType,
          hairOrigin: record.hairOrigin,
          capSize: record.capSize,
        };

        const resolved = computeAuthoritativeUnitPrice(storeProduct, item.sku);
        if (!resolved) {
          itemIssues.push({
            productId: record.id,
            sku: item.sku,
            title: record.title,
            reason: 'INVALID_VARIANT',
            requestedQty: item.quantity,
          });
          if (primaryErrorCode === 'CART_ITEMS_CHANGED') primaryErrorCode = 'INVALID_VARIANT';
          continue;
        }

        const variantSkuKey = `${record.id}::${resolved.matchedSku}`;
        const totalQtyForVariant = (qtyByVariantSku.get(variantSkuKey) || 0) + item.quantity;
        qtyByVariantSku.set(variantSkuKey, totalQtyForVariant);
        const rawVariantStock = record.variantStock && resolved.matchedSku in record.variantStock
          ? record.variantStock[resolved.matchedSku]
          : undefined;
        const heldForVariant = heldTotals.byVariant.get(`${record.id}::${resolved.matchedSku.toUpperCase()}`) || 0;
        const variantQtyCheck = rawVariantStock !== undefined
          ? Math.max(0, rawVariantStock - heldForVariant)
          : undefined;
        if (variantQtyCheck !== undefined && totalQtyForVariant > variantQtyCheck) {
          itemIssues.push({
            productId: record.id,
            sku: resolved.matchedSku,
            title: record.title,
            reason: variantQtyCheck <= 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
            availableStock: Math.max(0, variantQtyCheck),
            requestedQty: totalQtyForVariant,
          });
          if (primaryErrorCode === 'CART_ITEMS_CHANGED') primaryErrorCode = 'INSUFFICIENT_STOCK';
        }

        holdItems.push({
          productId: record.id,
          sku: resolved.matchedSku,
          quantity: item.quantity,
        });

        if (
          item.expectedUnitPriceKes !== undefined &&
          Math.round(item.expectedUnitPriceKes) !== resolved.unitPriceKes
        ) {
          itemIssues.push({
            productId: record.id,
            sku: item.sku || resolved.matchedSku,
            title: record.title,
            reason: 'PRICE_CHANGED',
            expectedPriceKes: Math.round(item.expectedUnitPriceKes),
            currentPriceKes: resolved.unitPriceKes,
            requestedQty: item.quantity,
          });
          if (primaryErrorCode === 'CART_ITEMS_CHANGED') primaryErrorCode = 'PRICE_CHANGED';
        }

        subtotalKes += resolved.unitPriceKes * item.quantity;
      }

      if (itemIssues.length > 0) {
        const first = itemIssues[0];
        let summaryMessage = 'One or more items in your bag changed. Review the highlighted items and update your bag to continue.';
        if (itemIssues.length === 1) {
          const label = first.title ? `"${first.title}"` : 'An item in your bag';
          if (first.reason === 'UNAVAILABLE') {
            summaryMessage = `${label} is no longer available.`;
          } else if (first.reason === 'OUT_OF_STOCK') {
            summaryMessage = `${label} is currently out of stock.`;
          } else if (first.reason === 'INSUFFICIENT_STOCK') {
            summaryMessage = `Only ${first.availableStock ?? 0} unit(s) of ${label} are currently in stock.`;
          } else if (first.reason === 'PRICE_CHANGED') {
            summaryMessage = `The price of ${label} changed from KES ${(first.expectedPriceKes ?? 0).toLocaleString()} to KES ${(first.currentPriceKes ?? 0).toLocaleString()}.`;
          } else if (first.reason === 'INVALID_VARIANT') {
            summaryMessage = `Selected option for ${label} is no longer available.`;
          }
        }
        res.status(409).json({
          error: primaryErrorCode,
          message: summaryMessage,
          productId: first.productId,
          issues: itemIssues,
          requestId: getRequestId(res),
        });
        return;
      }

      let appliedPromoCode = '';
      let discountKes = 0;
      if (parsed.data.promoCode) {
        const normalized = normalizePromoCode(parsed.data.promoCode);
        const promoRecord = await getPromoCodeByExactCode(normalized);
        const evalRes = evaluatePromoCode(promoRecord, subtotalKes);
        if (!evalRes.valid) {
          res.status(400).json({
            error: 'INVALID_PROMO_CODE',
            message: evalRes.reason || 'Promo code is invalid or expired.',
          });
          return;
        }
        appliedPromoCode = evalRes.code;
        discountKes = evalRes.discountKes;
      }

      const authoritativeTotalKes = Math.max(0, subtotalKes - discountKes) + zone.feeKes;
      if (!Number.isFinite(authoritativeTotalKes) || authoritativeTotalKes <= 0) {
        res.status(400).json({
          error: 'INVALID_TOTAL',
          message: 'Calculated order total is invalid.',
        });
        return;
      }

      const baseAppUrl = resolveAppBaseUrl(req);
      recordPendingCheckoutHold(parsed.data.merchantReference, holdItems);
      let result;
      try {
        result = await submitPesapalOrder({
          merchantReference: parsed.data.merchantReference,
          amountKes: authoritativeTotalKes,
          description: parsed.data.description,
          callbackUrl: `${baseAppUrl}/checkout/callback`,
          ipnId,
          customer: parsed.data.customer,
        });
      } catch (submitErr) {
        clearPendingCheckoutHold(parsed.data.merchantReference);
        throw submitErr;
      }

      res.json({
        ...result,
        amountKes: authoritativeTotalKes,
        deliveryFeeKes: zone.feeKes,
        subtotalKes,
        discountKes,
        promoCode: appliedPromoCode,
      });
    } catch (error) {
      handlePesapalError(res, error, 'Unable to reach Pesapal right now.');
    }
  });

  // Verify real payment status directly against Pesapal API 3.0
  app.get('/api/pesapal/status', statusLimiter, async (req, res) => {
    const orderTrackingId = String(req.query.orderTrackingId || '').trim();
    if (!orderTrackingId || !/^[a-zA-Z0-9\-_]{4,128}$/.test(orderTrackingId)) {
      res.status(400).json({
        error: 'INVALID_TRACKING_ID',
        message: 'A valid OrderTrackingId query parameter is required.',
      });
      return;
    }

    try {
      const status = await getPesapalTransactionStatus(orderTrackingId);
      res.set('Cache-Control', 'no-store');
      res.json(status);
    } catch (error) {
      handlePesapalError(res, error, 'Unable to reach Pesapal status service.');
    }
  });

  // Pesapal IPN Webhook receiver (supports GET and POST per Pesapal API 3.0)
  const handleIpn = async (req: Request, res: Response) => {
    const orderTrackingId = String(
      req.query.OrderTrackingId || req.body?.OrderTrackingId || '',
    )
      .trim()
      .slice(0, 128);
    const merchantReference = String(
      req.query.OrderMerchantReference || req.body?.OrderMerchantReference || '',
    )
      .trim()
      .slice(0, 64);
    const notificationType = String(
      req.query.OrderNotificationType || req.body?.OrderNotificationType || 'IPNCHANGE',
    )
      .trim()
      .slice(0, 32);

    // Only persist IPN events verified directly against Pesapal so unauthenticated
    // callers cannot poison or evict legitimate events from recentIpnEvents.
    if (
      orderTrackingId &&
      /^[a-zA-Z0-9\-_]{4,128}$/.test(orderTrackingId) &&
      arePesapalCredentialsConfigured()
    ) {
      try {
        const verified = await getPesapalTransactionStatus(orderTrackingId);
        const nowIso = new Date().toISOString();
        const event: IpnEvent = {
          orderTrackingId,
          merchantReference: verified.merchantReference || merchantReference,
          notificationType,
          receivedAt: nowIso,
          verifiedStatus: verified.paymentStatus,
          paymentMethod: verified.paymentMethod,
          verifiedAmount: verified.amount,
          verifiedCurrency: verified.currency,
          confirmationCode: verified.confirmationCode,
        };

        const existingIdx = recentIpnEvents.findIndex((e) => e.orderTrackingId === orderTrackingId);
        if (existingIdx >= 0) {
          recentIpnEvents.splice(existingIdx, 1);
        }
        recentIpnEvents.unshift(event);
        if (recentIpnEvents.length > 200) recentIpnEvents.pop();
        ipnStats.lastReceivedAt = nowIso;
      } catch (err) {
        ipnStats.lastErrorAt = new Date().toISOString();
        ipnStats.lastErrorMessage = (err instanceof Error ? err.message : 'Verification error').slice(0, 160);
        console.warn('[Pesapal IPN] Could not verify incoming IPN notification:', ipnStats.lastErrorMessage);
      }
    }

    res.status(200).json({
      orderNotificationType: notificationType,
      orderTrackingId,
      orderMerchantReference: merchantReference,
      status: 200,
    });
  };

  app.get('/api/pesapal/ipn', ipnLimiter, handleIpn);
  app.post('/api/pesapal/ipn', ipnLimiter, handleIpn);

  app.get('/api/pesapal/ipn-events', verifyAdminBearer, (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ events: recentIpnEvents, stats: ipnStats });
  });

  // Safe error handler for malformed JSON bodies or unexpected /api errors
  app.use('/api', (err: unknown, _req: express.Request, res: Response, _next: express.NextFunction) => {
    const requestId = getRequestId(res);
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: unknown }).type === 'entity.parse.failed'
    ) {
      res.status(400).json({
        error: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
        requestId,
      });
      return;
    }
    console.error(`[${requestId}] Unhandled API error:`, err instanceof Error ? err.message : String(err));
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: IS_PROD ? 'An unexpected server error occurred.' : err instanceof Error ? err.message : 'Internal server error.',
      requestId,
    });
  });

  if (!attachStatic) {
    return app;
  }

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders(res, filePath) {
          const baseName = path.basename(filePath);
          const isServiceWorkerOrManifest =
            baseName === 'sw.js' ||
            baseName === 'registerSW.js' ||
            baseName === 'manifest.webmanifest' ||
            /^workbox-.*\.js$/i.test(baseName);

          if (isServiceWorkerOrManifest || filePath.endsWith('.html')) {
            if (baseName === 'manifest.webmanifest') {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            }
            res.setHeader(
              'Cache-Control',
              'no-store, no-cache, must-revalidate, proxy-revalidate',
            );
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      }),
    );
    const indexHtmlPath = path.join(distPath, 'index.html');
    const cachedTemplate = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, 'utf-8')
      : '';

    app.get('*', async (req, res) => {
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate',
      );
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      const cleanPath = normalizePathname(req.path || '/');
      if (!cachedTemplate) {
        res.sendFile(indexHtmlPath);
        return;
      }

      const origin = resolveAppBaseUrl(req) || DEFAULT_CANONICAL_ORIGIN;
      const productMatch = /^\/products\/([^/]+)$/.exec(cleanPath);

      if (productMatch) {
        let slug = '';
        try {
          slug = decodeURIComponent(productMatch[1]).trim();
        } catch {
          slug = '';
        }
        if (slug && slug.length <= 140) {
          try {
            const found = await getPublicProductBySlug(slug);
            if (found?.product) {
              const p = found.product;
              const canonicalUrl = buildCanonicalUrl(
                origin,
                `/products/${encodeURIComponent(p.slug)}`,
              );
              const title = formatProductSeoTitle(p.title, p.price);
              const description = truncateMetaDescription(p.shortDescription || p.description || '');
              const ogImageUrl = resolveOgImageUrl(origin, p.images?.[0]);
              const productJsonLd = buildProductJsonLd(origin, {
                title: p.title,
                slug: p.slug,
                sku: p.sku,
                category: p.category,
                shortDescription: p.shortDescription,
                description: p.description,
                priceKes: p.price,
                stockQuantity: p.stock,
                images: p.images,
              });
              const breadcrumbs: Array<{ name: string; path: string }> = [
                { name: 'Home', path: '/' },
              ];
              if (p.category) {
                breadcrumbs.push({
                  name: p.category,
                  path: `/?q=${encodeURIComponent(p.category)}`,
                });
              }
              breadcrumbs.push({
                name: p.title,
                path: `/products/${encodeURIComponent(p.slug)}`,
              });
              const html = injectSeoIntoHtml(cachedTemplate, {
                title,
                description,
                robots: 'index, follow, max-image-preview:large',
                canonicalUrl,
                ogType: 'product',
                ogImageUrl,
                ogImageAlt: `${p.title} — ${p.category || 'Human Hair'} by HaibaHair`,
                productPriceKes: p.price,
                extraJsonLd: [productJsonLd, buildBreadcrumbJsonLd(origin, breadcrumbs)],
              });
              res.status(200).type('html').send(html);
              return;
            }
          } catch {
            // Fall through to default template if catalog lookup fails transiently
          }
        }
      }

      const routeMeta = getRouteSeoMeta(cleanPath);
      if (routeMeta.robots.includes('noindex')) {
        res.setHeader('X-Robots-Tag', routeMeta.robots);
      }
      const canonicalUrl = routeMeta.includeCanonical
        ? buildCanonicalUrl(origin, cleanPath)
        : undefined;
      const html = injectSeoIntoHtml(cachedTemplate, {
        title: routeMeta.title,
        description: routeMeta.description,
        robots: routeMeta.robots,
        canonicalUrl,
        ogImageUrl: resolveOgImageUrl(origin),
        ogImageAlt: DEFAULT_OG_IMAGE_ALT,
        extraJsonLd: routeMeta.breadcrumbLabel
          ? [
              buildBreadcrumbJsonLd(origin, [
                { name: 'Home', path: '/' },
                { name: routeMeta.breadcrumbLabel, path: cleanPath },
              ]),
            ]
          : undefined,
      });
      res.status(200).type('html').send(html);
    });
  }

  return app;
}

async function startServer(): Promise<void> {
  const app = await createApp({ attachStatic: true });
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`HaibaHair server listening on http://localhost:${PORT}`);
    if (IS_PROD) {
      const diag = getProductionEnvDiagnostics(getActiveIpnId());
      if (diag.warnings.length > 0) {
        console.warn('[Production Readiness Checklist]', diag.warnings.join(' | '));
      } else {
        console.log('[Production Readiness Checklist] Live Pesapal and APP_URL configuration complete.');
      }
    }
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down gracefully...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
