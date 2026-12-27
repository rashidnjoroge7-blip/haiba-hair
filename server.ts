import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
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
  createProductAdmin,
  getActiveProductsByIds,
  getDatabaseStatus,
  getPublicDeliveryZone,
  getPublicProductBySlug,
  listAllProductsAdmin,
  listCategories,
  listInventoryLogsAdmin,
  listPublicProducts,
  seedProductsDatabaseAdmin,
  updateProductAdmin,
} from './lib/db.ts';
import { getProductVariantConfig, resolveSelectedVariant } from './src/lib/variants.ts';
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
  const emails = new Set<string>(['rashidnjoroge7@gmail.com']);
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

async function verifyAdminBearer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Admin sign-in is required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token || !firebaseProjectId) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Unable to verify admin credentials.' });
      return;
    }

    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });

    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    const emailVerified = payload.email_verified === true;
    const allowed = getAllowedAdminEmails();

    if (!emailVerified || !allowed.has(email)) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'This account does not have admin permission.' });
      return;
    }

    res.locals.adminEmail = email;
    res.locals.bearerToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Your session expired. Please sign in again.' });
  }
}

function handleRepositoryError(res: Response, error: unknown, fallbackMessage: string): void {
  if (error instanceof RepositoryError) {
    res.status(error.statusCode).json({
      error: error.code,
      message: error.message,
    });
    return;
  }
  res.status(500).json({
    error: 'REPOSITORY_ERROR',
    message: error instanceof Error ? error.message : fallbackMessage,
  });
}

const SAFE_LOCAL_IMAGE_RE = /^\/(?:src\/assets\/)?images\/[a-zA-Z0-9_\-]+\.(?:jpg|jpeg|png|webp|avif)$/;

function isSafeImageUrl(val: string): boolean {
  if (!val) return true;
  if (SAFE_LOCAL_IMAGE_RE.test(val)) return true;
  if (/\s/.test(val)) return false;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function resolveAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl;
  }
  const proto =
    (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() ||
    req.protocol ||
    'https';
  const host =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    `localhost:${PORT}`;
  return `${proto}://${host}`;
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

function handlePesapalError(res: Response, error: unknown, fallbackMessage: string): void {
  if (error instanceof PesapalApiError) {
    res.status(error.statusCode).json({
      error: error.code,
      message: error.message,
    });
    return;
  }
  res.status(500).json({
    error: 'PESAPAL_ERROR',
    message: error instanceof Error ? error.message : fallbackMessage,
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

const registerIpnSchema = z.object({
  url: z.string().trim().min(1).max(500).optional(),
  notificationType: z.enum(['GET', 'POST']).optional(),
});

const checkoutItemSchema = z.object({
  productId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  sku: z.string().trim().max(80).optional(),
  quantity: z.number().int().min(1).max(50),
});

const checkoutSchema = z.object({
  merchantReference: z.string().min(4).max(64).regex(/^[A-Z0-9\-_]+$/),
  deliveryZoneId: z.string().trim().min(1).max(64),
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
  stock: z.number().finite().min(0).max(100_000).optional(),
  lowStockThreshold: z.number().finite().min(0).max(10_000).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).optional(),
  featured: z.boolean().optional(),
  shortDescription: z.string().trim().max(280).optional(),
  description: z.string().trim().max(2000).optional(),
  details: z.string().trim().max(800).optional(),
  images: z.array(safeImageUrlSchema).max(8).optional(),
  relatedProductIds: z.array(z.string().trim().max(128)).max(4).optional(),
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
  adjustmentType: z.enum(['RESTOCK', 'SALE', 'CORRECTION', 'RETURN']),
  quantityDelta: z.number().int().finite().refine((n) => n !== 0, 'Adjustment quantity cannot be 0.'),
  reason: z.string().trim().max(300).default('Manual inventory adjustment'),
});

const seedProductsSchema = z.object({
  overwriteExisting: z.boolean().optional(),
});

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'haibahair' });
  });

  // ---------- Public Storefront Catalog API ----------
  app.get('/api/products', async (req, res) => {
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

  app.get('/api/products/:slug', async (req, res) => {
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

  app.get('/api/categories', async (_req, res) => {
    try {
      const data = await listCategories();
      res.set('Cache-Control', 'no-store');
      res.json(data);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to load categories.');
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
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Invalid seed request payload.',
      });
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
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid product payload.',
      });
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
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid product update payload.',
      });
      return;
    }

    try {
      const bearerToken = String(res.locals.bearerToken || '');
      const result = await updateProductAdmin(id, parsed.data, bearerToken);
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
      const result = await archiveProductAdmin(id, bearerToken);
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
      const result = await listInventoryLogsAdmin(bearerToken, productId);
      res.set('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      handleRepositoryError(res, error, 'Unable to load inventory logs.');
    }
  });

  app.post('/api/admin/inventory/adjust', verifyAdminBearer, async (req, res) => {
    const parsed = adjustInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid inventory adjustment payload.',
      });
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

  // Safe public gateway readiness indicator (never exposes keys or secrets)
  app.get('/api/pesapal/config', (req, res) => {
    const baseAppUrl = resolveAppBaseUrl(req);
    const activeIpnId = getActiveIpnId();
    const ipnIssue = getIpnEnvIssue();
    const credentialsConfigured = arePesapalCredentialsConfigured();
    const ipnConfigured = Boolean(activeIpnId);
    const missingSecrets = getPesapalMissingSecrets(activeIpnId);
    res.set('Cache-Control', 'no-store');
    res.json({
      mode: getPesapalMode(),
      credentialsConfigured,
      ipnConfigured,
      ipnFormatValid: !ipnIssue,
      ...(ipnIssue ? { ipnIssue } : {}),
      ready: credentialsConfigured && ipnConfigured,
      missingSecrets,
      ipnUrl: `${baseAppUrl}/api/pesapal/ipn`,
      callbackUrl: `${baseAppUrl}/checkout/callback`,
    });
  });

  // Admin-only: List all previously registered IPN URLs and ipn_id values
  app.get('/api/pesapal/register-ipn', verifyAdminBearer, async (_req, res) => {
    try {
      const ipns = await getPesapalIpnList();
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
  app.post('/api/pesapal/checkout', async (req, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Please double-check your customer details, delivery area, and Kenyan phone number (07XX or +254...).',
      });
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

      const productMap = await getActiveProductsByIds(parsed.data.items.map((i) => i.productId));
      const qtyByProduct = new Map<string, number>();
      let subtotalKes = 0;

      for (const item of parsed.data.items) {
        const record = productMap.get(item.productId);
        if (!record) {
          res.status(400).json({
            error: 'PRODUCT_UNAVAILABLE',
            message: 'One or more items in your bag are no longer available. Please review your bag.',
          });
          return;
        }
        const totalQtyForProduct = (qtyByProduct.get(record.id) || 0) + item.quantity;
        if (totalQtyForProduct > record.stock) {
          res.status(409).json({
            error: 'INSUFFICIENT_STOCK',
            message: `Only ${record.stock} unit(s) of "${record.title}" are currently in stock.`,
          });
          return;
        }
        qtyByProduct.set(record.id, totalQtyForProduct);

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
          description: record.description,
          details: record.details,
          imageUrl: record.images[0] || '',
          pinnedRelatedIds: record.relatedProductIds,
          visualKey: record.visualKey,
        };

        const resolved = computeAuthoritativeUnitPrice(storeProduct, item.sku);
        if (!resolved) {
          res.status(400).json({
            error: 'INVALID_VARIANT',
            message: `Selected option for "${record.title}" could not be verified.`,
          });
          return;
        }
        subtotalKes += resolved.unitPriceKes * item.quantity;
      }

      const authoritativeTotalKes = subtotalKes + zone.feeKes;
      if (!Number.isFinite(authoritativeTotalKes) || authoritativeTotalKes <= 0) {
        res.status(400).json({
          error: 'INVALID_TOTAL',
          message: 'Calculated order total is invalid.',
        });
        return;
      }

      const baseAppUrl = resolveAppBaseUrl(req);
      const result = await submitPesapalOrder({
        merchantReference: parsed.data.merchantReference,
        amountKes: authoritativeTotalKes,
        description: parsed.data.description,
        callbackUrl: `${baseAppUrl}/checkout/callback`,
        ipnId,
        customer: parsed.data.customer,
      });

      res.json({
        ...result,
        amountKes: authoritativeTotalKes,
        deliveryFeeKes: zone.feeKes,
        subtotalKes,
      });
    } catch (error) {
      handlePesapalError(res, error, 'Unable to reach Pesapal right now.');
    }
  });

  // Verify real payment status directly against Pesapal API 3.0
  app.get('/api/pesapal/status', async (req, res) => {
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

    if (orderTrackingId) {
      const event: IpnEvent = {
        orderTrackingId,
        merchantReference,
        notificationType,
        receivedAt: new Date().toISOString(),
      };

      // Best-effort server-side status check when credentials are configured
      if (
        arePesapalCredentialsConfigured() &&
        /^[a-zA-Z0-9\-_]{4,128}$/.test(orderTrackingId)
      ) {
        try {
          const verified = await getPesapalTransactionStatus(orderTrackingId);
          event.verifiedStatus = verified.paymentStatus;
          event.paymentMethod = verified.paymentMethod;
          event.verifiedAmount = verified.amount;
          event.verifiedCurrency = verified.currency;
          event.confirmationCode = verified.confirmationCode;
          if (!event.merchantReference && verified.merchantReference) {
            event.merchantReference = verified.merchantReference;
          }
        } catch {
          // Do not block Pesapal IPN acknowledgement if upstream lookup momentarily fails
        }
      }

      recentIpnEvents.unshift(event);
      if (recentIpnEvents.length > 50) recentIpnEvents.pop();
    }

    res.status(200).json({
      orderNotificationType: notificationType,
      orderTrackingId,
      orderMerchantReference: merchantReference,
      status: 200,
    });
  };

  app.get('/api/pesapal/ipn', handleIpn);
  app.post('/api/pesapal/ipn', handleIpn);

  app.get('/api/pesapal/ipn-events', verifyAdminBearer, (_req, res) => {
    res.json({ events: recentIpnEvents });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HaibaHair server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
