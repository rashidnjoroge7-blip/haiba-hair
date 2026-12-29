import crypto from 'node:crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  Category,
  DatabaseStatus,
  InventoryAdjustmentType,
  InventoryLogEntry,
  Product,
  ProductStatus,
  ProductUpsertPayload,
  SeedProductsResult,
  StockAdjustmentPayload,
} from '../types/commerce.ts';
import type { PromoCodeRecord } from '../src/lib/promo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CACHE_TTL_MS = 30_000;

export class RepositoryError extends Error {
  statusCode: number;
  code: string;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'RepositoryError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

interface FirebaseAppletCfg {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): { projectId: string; databaseId: string } {
  let projectId = process.env.FIREBASE_PROJECT_ID || '';
  let databaseId = process.env.FIRESTORE_DATABASE_ID || '(default)';
  try {
    const cfgPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletCfg;
      if (parsed.projectId) projectId = parsed.projectId;
      if (parsed.firestoreDatabaseId) databaseId = parsed.firestoreDatabaseId;
    }
  } catch {
    // Fallback to env/memory
  }
  return { projectId, databaseId };
}

const { projectId: FB_PROJECT_ID, databaseId: FB_DATABASE_ID } = loadFirebaseConfig();
const FIRESTORE_BASE = FB_PROJECT_ID
  ? `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FB_PROJECT_ID)}/databases/${encodeURIComponent(FB_DATABASE_ID)}/documents`
  : '';

const ADMIN_DOC_CACHE_TTL_MS = 60_000;
const adminDocCache = new Map<string, { allowed: boolean; expiresAt: number }>();
const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

/**
 * Checks whether a verified Firebase user has a valid role='admin' document in /admins/{uid}.
 * Uses the caller's own verified ID token (allowed by firestore.rules: allow get when auth.uid == uid).
 * Returns true/false for explicit membership status, or throws on transient network/Firestore failure.
 */
export async function checkAdminDocExists(uid: string, bearerToken: string): Promise<boolean> {
  if (!uid || !VALID_DOC_ID_RE.test(uid) || !FIRESTORE_BASE || !bearerToken) {
    return false;
  }
  const now = Date.now();
  const cached = adminDocCache.get(uid);
  if (cached && cached.expiresAt > now) {
    return cached.allowed;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const resp = await fetch(`${FIRESTORE_BASE}/admins/${encodeURIComponent(uid)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${bearerToken}` },
      signal: controller.signal,
    });

    if (resp.status === 404 || resp.status === 403) {
      adminDocCache.set(uid, { allowed: false, expiresAt: now + ADMIN_DOC_CACHE_TTL_MS });
      return false;
    }
    if (!resp.ok) {
      throw new Error(`Firestore admin check failed (${resp.status}).`);
    }

    const body = (await resp.json()) as {
      fields?: { role?: { stringValue?: string } };
    };
    const allowed = body.fields?.role?.stringValue === 'admin';
    adminDocCache.set(uid, { allowed, expiresAt: now + ADMIN_DOC_CACHE_TTL_MS });
    return allowed;
  } finally {
    clearTimeout(timeout);
  }
}

const NOW_ISO = new Date().toISOString();

const STARTER_PRODUCTS: Product[] = [
  {
    id: 'executive-body-wave-wig',
    title: '22" Body Wave HD Lace Unit',
    slug: '22-body-wave-hd-lace-unit',
    sku: 'HH-WIG-001',
    category: 'Lace Wigs',
    tags: ['body-wave', 'hd-lace', 'executive', 'glueless', '22-inch'],
    price: 22500,
    compareAtPrice: 26000,
    stock: 9,
    lowStockThreshold: 4,
    status: 'ACTIVE',
    featured: true,
    shortDescription: 'Signature 180% density 22-inch body wave unit with pre-plucked HD lace.',
    description:
      'Designed for boardroom mornings that flow into evening engagements. Our signature 180% density 22-inch body wave unit uses ultra-thin pre-plucked HD lace that melts seamlessly against deep and warm skin tones with zero heavy adhesive.',
    details: '22 inches · 180% density · 13×4 HD lace · 100% Virgin Human Hair · Heat & color safe',
    images: ['/src/assets/images/product_body_wave_wig_1798048480188.jpg'],
    relatedProductIds: ['silky-straight-bundles', 'sleek-exec-bob', 'hd-lace-closure-5x5'],
    visualKey: 'lace-wig',
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
  },
  {
    id: 'silky-straight-bundles',
    title: 'Silky Straight Virgin Bundles (3-Pack)',
    slug: 'silky-straight-virgin-bundles-3-pack',
    sku: 'HH-BND-002',
    category: 'Bundles',
    tags: ['straight', 'bundles', 'virgin', 'glossy', 'professional'],
    price: 16800,
    compareAtPrice: 19500,
    stock: 14,
    lowStockThreshold: 5,
    status: 'ACTIVE',
    featured: true,
    shortDescription: 'Three 100g double-wefted virgin bundles with mirror-smooth finish.',
    description:
      'Three full-weight 100g double-wefted virgin human hair bundles engineered for minimal shedding and camera-ready mirror shine. Perfect for sleek executive sew-ins or custom wig construction that lasts over 18 months with proper care.',
    details: '3 × 100 g bundles · Natural 1B black · Double-machine weft · Tangle-free cuticles',
    images: ['/src/assets/images/product_virgin_bundles_1798048480025.jpg'],
    relatedProductIds: ['hd-lace-closure-5x5', 'executive-body-wave-wig', 'deep-wave-bundles'],
    visualKey: 'bundles',
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
  },
  {
    id: 'sleek-exec-bob',
    title: '12" Precision Blunt Bob Unit',
    slug: '12-precision-blunt-bob-unit',
    sku: 'HH-BOB-003',
    category: 'Bobs',
    tags: ['bob', 'straight', 'executive', 'glueless', 'everyday'],
    price: 13500,
    compareAtPrice: 15800,
    stock: 4,
    lowStockThreshold: 5,
    status: 'ACTIVE',
    featured: true,
    shortDescription: 'Ready-to-wear glueless precision power bob with HD closure.',
    description:
      'Our bestselling throw-on-and-go power bob cut by master stylists to frame the jawline cleanly. Lightweight cap with adjustable elastic band delivers a sharp, polished silhouette in under two minutes before client calls or flights.',
    details: '12 inches · 150% density · 5×5 closure HD lace · Natural 1B · Ready-to-wear glueless fit',
    images: ['/src/assets/images/product_sleek_bob_1798048479430.jpg'],
    relatedProductIds: ['executive-body-wave-wig', 'silk-argan-serum', 'hd-lace-closure-5x5'],
    visualKey: 'bob',
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
  },
  {
    id: 'deep-wave-bundles',
    title: 'Lustrous Deep Wave Bundles (3-Pack)',
    slug: 'lustrous-deep-wave-bundles-3-pack',
    sku: 'HH-BND-004',
    category: 'Bundles',
    tags: ['deep-wave', 'bundles', 'volume', 'editorial', 'virgin'],
    price: 18900,
    compareAtPrice: 0,
    stock: 7,
    lowStockThreshold: 4,
    status: 'ACTIVE',
    featured: true,
    shortDescription: 'Defined springy deep waves built for coastal humidity and red-carpet volume.',
    description:
      'Defined, springy deep waves that hold effortless red-carpet fullness from coast humidity to high-altitude events. Coiled tightly for balanced bounce, soft movement, and zero stiff crunch when misted with water and serum.',
    details: '3 × 100 g bundles · 18"/20"/22" mix · Natural dark espresso black · Re-usable 18+ months',
    images: ['/src/assets/images/product_deep_wave_bundles_1798048479114.jpg'],
    relatedProductIds: ['hd-lace-closure-5x5', 'executive-body-wave-wig', 'silk-argan-serum'],
    visualKey: 'deep-wave',
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
  },
  {
    id: 'hd-lace-closure-5x5',
    title: '5×5 Invisible HD Lace Closure',
    slug: '5x5-invisible-hd-lace-closure',
    sku: 'HH-CLS-005',
    category: 'Closures',
    tags: ['hd-lace', 'closure', 'straight', 'virgin', 'professional'],
    price: 7900,
    compareAtPrice: 9200,
    stock: 11,
    lowStockThreshold: 4,
    status: 'ACTIVE',
    featured: true,
    shortDescription: 'Ultra-fine Swiss HD lace with airy single-knot parting depth.',
    description:
      'Ultra-fine Swiss HD lace with natural bleached-ready knots and airy single-knot parting depth. Pairs directly with HaibaHair straight or body wave bundles for a seamless scalp illusion under daylight and studio flash.',
    details: '5×5 inch parting · 16 inches · Pre-plucked hairline · 100% Virgin Human Hair',
    images: ['/src/assets/images/haiba_hd_closure_1798049036554.jpg'],
    relatedProductIds: ['silky-straight-bundles', 'deep-wave-bundles', 'silk-argan-serum'],
    visualKey: 'closure',
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
  },
  {
    id: 'silk-argan-serum',
    title: 'Obsidian Silk Finishing Serum',
    slug: 'obsidian-silk-finishing-serum',
    sku: 'HH-CAR-006',
    category: 'Hair Care',
    tags: ['serum', 'care', 'shine', 'professional', 'everyday'],
    price: 2800,
    compareAtPrice: 0,
    stock: 3,
    lowStockThreshold: 5,
    status: 'ACTIVE',
    featured: true,
    shortDescription: 'Featherlight Moroccan argan & baobab heat-protecting hair elixir.',
    description:
      'Featherlight Moroccan argan and baobab finishing elixir formulated specifically for human hair wigs and extensions. Seals frizz in coastal humidity, protects against flat-iron heat, and imparts a crisp satin sheen with zero residue.',
    details: '100 ml · Heat protectant up to 230°C · Silicone-light · Subtle white tea & amber scent',
    images: ['/src/assets/images/haiba_silk_serum_1798049036279.jpg'],
    relatedProductIds: ['executive-body-wave-wig', 'sleek-exec-bob', 'silky-straight-bundles'],
    visualKey: 'serum',
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
  },
];

const STARTER_IMAGE_MAP = new Map(
  STARTER_PRODUCTS.filter((p) => p.images.length > 0).map((p) => [p.id, p.images[0]]),
);

// In-memory repository mirror + short-lived cache invalidated on every mutation
let memoryProducts: Product[] = STARTER_PRODUCTS.map((p) => ({ ...p }));
let memoryLogs: InventoryLogEntry[] = [];
const memoryCostPrices = new Map<string, number>();

function stripPrivateProductFields(p: Product): Product {
  if (p.costPriceKes === undefined) return p;
  const { costPriceKes: _privateCost, ...publicCopy } = p;
  return publicCopy;
}

function sanitizeVariantStock(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 40) break;
    const key = k.trim().toUpperCase();
    if (!/^[A-Z0-9\-_]{1,64}$/.test(key)) continue;
    const qty = Math.round(Number(v));
    if (!Number.isFinite(qty) || qty < 0) continue;
    out[key] = Math.min(100_000, qty);
    count += 1;
  }
  return count > 0 ? out : undefined;
}

function sumVariantStockRaw(map: Record<string, number>): number {
  return Object.values(map).reduce(
    (sum, n) => sum + Math.max(0, Math.round(Number(n) || 0)),
    0,
  );
}

function sumVariantStock(map: Record<string, number>): number {
  return Math.min(100_000, sumVariantStockRaw(map));
}

let lastSyncedPublicAt = 0;
let lastRevalidatedAt = NOW_ISO;
let hasSeenRemoteProducts = false;
let hasSeenRemoteLogs = false;
let firestoreProductsCount = 0;
let firestoreLogsCount = 0;
let usingFallback = true;
let lastFirestoreSyncError = '';
let lastSyncedAt = '';

export function getLastRevalidatedAt(): string {
  return lastRevalidatedAt;
}

export function revalidateCatalogCache(slug?: string): string {
  lastSyncedPublicAt = 0;
  lastRevalidatedAt = new Date().toISOString();
  void slug;
  return lastRevalidatedAt;
}

export function slugifyTitle(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

// ---------- Firestore REST value converters ----------
type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } }
  | { nullValue: null };

interface FsDoc {
  name: string;
  fields?: Record<string, FsValue>;
  createTime?: string;
  updateTime?: string;
}

function fromFsValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map((v) => fromFsValue(v));
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = fromFsValue(v);
    }
    return out;
  }
  if ('nullValue' in val) return null;
  return undefined;
}

function toFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFsValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function docToProduct(doc: FsDoc): Product | null {
  const f = doc.fields;
  if (!f) return null;
  const id = String(fromFsValue(f.id) || doc.name.split('/').pop() || '').trim();
  if (!id) return null;

  const published = Boolean(fromFsValue(f.published));
  const archived = Boolean(fromFsValue(f.archived));
  const status: ProductStatus = archived ? 'ARCHIVED' : published ? 'ACTIVE' : 'DRAFT';

  const rawImageUrl = String(fromFsValue(f.imageUrl) || '').trim();
  const rawImages = fromFsValue(f.images);
  let images: string[] = [];
  if (Array.isArray(rawImages)) {
    images = rawImages.filter((u): u is string => typeof u === 'string' && Boolean(u.trim()));
  }
  if (rawImageUrl && !images.includes(rawImageUrl)) {
    images = [rawImageUrl, ...images];
  }
  if (images.length === 0) {
    const starterImg = STARTER_IMAGE_MAP.get(id);
    if (starterImg) images = [starterImg];
  }

  const description = String(fromFsValue(f.description) || '');
  const shortDescRaw = String(fromFsValue(f.shortDescription) || '');
  const shortDescription = shortDescRaw || description.slice(0, 140);

  const rawTags = fromFsValue(f.tags);
  const tags = Array.isArray(rawTags)
    ? rawTags.filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
    : [];

  const rawRelated = fromFsValue(f.pinnedRelatedIds);
  const relatedProductIds = Array.isArray(rawRelated)
    ? rawRelated.filter((r): r is string => typeof r === 'string' && Boolean(r.trim())).slice(0, 6)
    : [];

  const rawLengths = fromFsValue(f.lengths);
  const lengths = Array.isArray(rawLengths)
    ? rawLengths.filter((x): x is string => typeof x === 'string' && Boolean(x.trim())).slice(0, 12)
    : [];
  const rawColors = fromFsValue(f.colors);
  const colors = Array.isArray(rawColors)
    ? rawColors.filter((x): x is string => typeof x === 'string' && Boolean(x.trim())).slice(0, 12)
    : [];
  const rawDensities = fromFsValue(f.densities);
  const densities = Array.isArray(rawDensities)
    ? rawDensities.filter((x): x is string => typeof x === 'string' && Boolean(x.trim())).slice(0, 8)
    : [];

  const rawVariantStock = sanitizeVariantStock(fromFsValue(f.variantStock));

  return {
    id,
    title: String(fromFsValue(f.title) || id),
    slug: String(fromFsValue(f.slug) || id),
    sku: String(fromFsValue(f.sku) || id.toUpperCase()),
    category: String(fromFsValue(f.category) || 'Lace Wigs'),
    tags,
    price: Math.max(0, Math.round(Number(fromFsValue(f.priceKes)) || 0)),
    compareAtPrice: Math.max(0, Math.round(Number(fromFsValue(f.compareAtKes)) || 0)),
    stock: Math.max(0, Math.round(Number(fromFsValue(f.stock)) || 0)),
    ...(rawVariantStock ? { variantStock: rawVariantStock } : {}),
    lowStockThreshold: Math.max(0, Math.round(Number(fromFsValue(f.lowStockThreshold)) || 5)),
    status,
    featured: Boolean(fromFsValue(f.featured)),
    shortDescription,
    description,
    details: String(fromFsValue(f.details) || ''),
    images,
    relatedProductIds,
    visualKey: String(fromFsValue(f.visualKey) || 'lace-wig'),
    ...(lengths.length ? { lengths } : {}),
    ...(colors.length ? { colors } : {}),
    ...(densities.length ? { densities } : {}),
    ...(typeof fromFsValue(f.texture) === 'string' && String(fromFsValue(f.texture)).trim()
      ? { texture: String(fromFsValue(f.texture)).trim() }
      : {}),
    ...(typeof fromFsValue(f.laceType) === 'string' && String(fromFsValue(f.laceType)).trim()
      ? { laceType: String(fromFsValue(f.laceType)).trim() }
      : {}),
    ...(typeof fromFsValue(f.hairOrigin) === 'string' && String(fromFsValue(f.hairOrigin)).trim()
      ? { hairOrigin: String(fromFsValue(f.hairOrigin)).trim() }
      : {}),
    ...(typeof fromFsValue(f.capSize) === 'string' && String(fromFsValue(f.capSize)).trim()
      ? { capSize: String(fromFsValue(f.capSize)).trim() }
      : {}),
    createdAt: String(fromFsValue(f.createdAt) || doc.createTime || NOW_ISO),
    updatedAt: String(fromFsValue(f.updatedAt) || doc.updateTime || NOW_ISO),
  };
}

function docToInventoryLog(doc: FsDoc): InventoryLogEntry | null {
  const f = doc.fields;
  if (!f) return null;
  const id = String(fromFsValue(f.id) || doc.name.split('/').pop() || '');
  if (!id) return null;
  return {
    id,
    timestamp: String(fromFsValue(f.createdAt) || doc.createTime || NOW_ISO),
    productId: String(fromFsValue(f.productId) || ''),
    productTitle: String(fromFsValue(f.productTitle) || ''),
    sku: String(fromFsValue(f.sku) || ''),
    previousStock: Number(fromFsValue(f.previousStock)) || 0,
    delta: Number(fromFsValue(f.delta)) || 0,
    newStock: Number(fromFsValue(f.newStock)) || 0,
    adjustmentType: (String(fromFsValue(f.adjustmentType) || 'CORRECTION') as InventoryAdjustmentType),
    reason: String(fromFsValue(f.reason) || ''),
    adminUser: String(fromFsValue(f.adminUser) || ''),
  };
}

function productToFsFields(p: Product): Record<string, FsValue> {
  const cleanImages = p.images.map((u) => u.trim()).filter(Boolean).slice(0, 8);
  const cleanVariantStock = sanitizeVariantStock(p.variantStock);
  return {
    id: toFsValue(p.id),
    title: toFsValue(p.title.trim().slice(0, 120)),
    slug: toFsValue(p.slug.trim().slice(0, 140)),
    sku: toFsValue(p.sku.trim().toUpperCase().slice(0, 48)),
    category: toFsValue(p.category.trim().slice(0, 60)),
    tags: toFsValue(p.tags.slice(0, 10).map((t) => t.trim().toLowerCase().slice(0, 40)).filter(Boolean)),
    priceKes: toFsValue(Math.max(0, Math.round(p.price))),
    compareAtKes: toFsValue(Math.max(0, Math.round(p.compareAtPrice))),
    stock: toFsValue(Math.max(0, Math.round(p.stock))),
    ...(cleanVariantStock ? { variantStock: toFsValue(cleanVariantStock) } : {}),
    lowStockThreshold: toFsValue(Math.max(0, Math.round(p.lowStockThreshold))),
    published: toFsValue(p.status === 'ACTIVE'),
    featured: toFsValue(Boolean(p.featured)),
    archived: toFsValue(p.status === 'ARCHIVED'),
    description: toFsValue(p.description.trim().slice(0, 2000)),
    shortDescription: toFsValue(p.shortDescription.trim().slice(0, 280)),
    details: toFsValue(p.details.trim().slice(0, 800)),
    imageUrl: toFsValue((cleanImages[0] || '').slice(0, 500)),
    images: toFsValue(cleanImages),
    pinnedRelatedIds: toFsValue(p.relatedProductIds.slice(0, 6).map((id) => id.trim().slice(0, 128)).filter(Boolean)),
    visualKey: toFsValue((p.visualKey || p.category.toLowerCase()).slice(0, 40)),
    lengths: toFsValue((p.lengths || []).slice(0, 12).map((x) => x.trim().slice(0, 24)).filter(Boolean)),
    colors: toFsValue((p.colors || []).slice(0, 12).map((x) => x.trim().slice(0, 48)).filter(Boolean)),
    densities: toFsValue((p.densities || []).slice(0, 8).map((x) => x.trim().slice(0, 24)).filter(Boolean)),
    texture: toFsValue((p.texture || '').trim().slice(0, 60)),
    laceType: toFsValue((p.laceType || '').trim().slice(0, 60)),
    hairOrigin: toFsValue((p.hairOrigin || '').trim().slice(0, 80)),
    capSize: toFsValue((p.capSize || '').trim().slice(0, 60)),
  };
}

function buildProductCostWrite(productId: string, costPriceKes: number): Record<string, unknown> {
  const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/productCosts/${productId}`;
  return {
    update: {
      name: docName,
      fields: {
        productId: toFsValue(productId),
        costPriceKes: toFsValue(Math.max(0, Math.round(costPriceKes))),
      },
    },
    updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
  };
}

async function syncProductCostsFromFirestore(bearerToken?: string): Promise<void> {
  if (!FIRESTORE_BASE || !bearerToken) return;
  try {
    const resp = await fetch(`${FIRESTORE_BASE}:runQuery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'productCosts' }],
          limit: 200,
        },
      }),
    });
    if (!resp.ok) return;
    const rows = (await resp.json()) as Array<{ document?: FsDoc }>;
    for (const row of rows) {
      const f = row.document?.fields;
      if (!f) continue;
      const productId = String(fromFsValue(f.productId) || row.document?.name.split('/').pop() || '').trim();
      const cost = Number(fromFsValue(f.costPriceKes));
      if (productId && Number.isFinite(cost) && cost >= 0) {
        memoryCostPrices.set(productId, Math.round(cost));
      }
    }
  } catch {
    // Keep last known admin cost prices in memory
  }
}

interface CommitWriteResult {
  ok: boolean;
  error?: string;
  httpStatus?: number;
  errorStatus?: string;
}

function parseFirestoreError(
  status: number,
  rawText: string,
): { message: string; errorStatus?: string } {
  try {
    const parsed = JSON.parse(rawText) as { error?: { message?: string; status?: string } };
    const msg = parsed?.error?.message;
    const errorStatus = parsed?.error?.status;
    if (msg) {
      return { message: `Firestore (${status}): ${msg.slice(0, 220)}`, errorStatus };
    }
    return {
      message: `Firestore write rejected with HTTP ${status}${rawText ? `: ${rawText.slice(0, 180)}` : ''}`,
      errorStatus,
    };
  } catch {
    // Non-JSON response body
  }
  return {
    message: `Firestore write rejected with HTTP ${status}${rawText ? `: ${rawText.slice(0, 180)}` : ''}`,
  };
}

function parseFirestoreErrorText(status: number, rawText: string): string {
  return parseFirestoreError(status, rawText).message;
}

function isConcurrencyConflict(res: CommitWriteResult): boolean {
  return (
    res.errorStatus === 'FAILED_PRECONDITION' ||
    res.errorStatus === 'ABORTED' ||
    res.httpStatus === 409 ||
    res.httpStatus === 412
  );
}

async function getFirestoreProductDoc(
  id: string,
  bearerToken: string,
): Promise<{
  ok: boolean;
  exists: boolean;
  product?: Product;
  updateTime?: string;
  error?: string;
}> {
  if (!FIRESTORE_BASE || !bearerToken) {
    return { ok: false, exists: false, error: 'Firestore or admin token is not configured.' };
  }
  try {
    const resp = await fetch(`${FIRESTORE_BASE}/products/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    if (resp.status === 404) {
      return { ok: true, exists: false };
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { ok: false, exists: false, error: parseFirestoreErrorText(resp.status, text) };
    }
    const doc = (await resp.json()) as FsDoc;
    const product = docToProduct(doc);
    if (!product) {
      return { ok: true, exists: false };
    }
    return { ok: true, exists: true, product, updateTime: doc.updateTime };
  } catch (err) {
    return {
      ok: false,
      exists: false,
      error: err instanceof Error ? `Firestore read error: ${err.message}` : 'Unable to read product.',
    };
  }
}

async function firestoreCommitWrite(
  bearerToken: string,
  writes: Array<Record<string, unknown>>,
): Promise<CommitWriteResult> {
  if (!FIRESTORE_BASE) {
    const error = 'Firestore is not configured (missing projectId in firebase-applet-config.json).';
    lastFirestoreSyncError = error;
    return { ok: false, error };
  }
  if (!bearerToken) {
    const error = 'Admin authentication token is required to write to Firestore.';
    lastFirestoreSyncError = error;
    return { ok: false, error };
  }
  try {
    const resp = await fetch(`${FIRESTORE_BASE}:commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({ writes }),
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      const parsed = parseFirestoreError(resp.status, text);
      console.warn(parsed.message);
      lastFirestoreSyncError = parsed.message;
      return {
        ok: false,
        error: parsed.message,
        httpStatus: resp.status,
        errorStatus: parsed.errorStatus,
      };
    }
    lastFirestoreSyncError = '';
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? `Firestore network error: ${err.message}` : 'Unable to reach Firestore.';
    console.warn(error);
    lastFirestoreSyncError = error;
    return { ok: false, error };
  }
}

async function queryFirestoreProducts(
  bearerToken?: string,
): Promise<{ ok: boolean; products: Product[]; error?: string }> {
  if (!FIRESTORE_BASE) {
    return { ok: false, products: [], error: 'Firestore project configuration is missing.' };
  }
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }

    // Use structured query matching firestore.rules allow list constraints for public reads
    const queryBody = bearerToken
      ? {
          structuredQuery: {
            from: [{ collectionId: 'products' }],
            limit: 200,
          },
        }
      : {
          structuredQuery: {
            from: [{ collectionId: 'products' }],
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
                  {
                    fieldFilter: {
                      field: { fieldPath: 'published' },
                      op: 'EQUAL',
                      value: { booleanValue: true },
                    },
                  },
                  {
                    fieldFilter: {
                      field: { fieldPath: 'archived' },
                      op: 'EQUAL',
                      value: { booleanValue: false },
                    },
                  },
                ],
              },
            },
            limit: 200,
          },
        };

    const resp = await fetch(`${FIRESTORE_BASE}:runQuery`, {
      method: 'POST',
      headers,
      body: JSON.stringify(queryBody),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { ok: false, products: [], error: parseFirestoreErrorText(resp.status, text) };
    }

    const rows = (await resp.json()) as Array<{ document?: FsDoc }>;
    const products = rows
      .map((r) => (r.document ? docToProduct(r.document) : null))
      .filter((p): p is Product => p !== null);

    return { ok: true, products };
  } catch (err) {
    const error = err instanceof Error ? `Firestore query error: ${err.message}` : 'Unable to query Firestore.';
    return { ok: false, products: [], error };
  }
}

async function syncProductsFromFirestore(bearerToken?: string): Promise<void> {
  const result = await queryFirestoreProducts(bearerToken);
  if (!result.ok) {
    if (result.error) lastFirestoreSyncError = result.error;
    return;
  }

  lastFirestoreSyncError = '';
  lastSyncedAt = new Date().toISOString();
  lastSyncedPublicAt = Date.now();

  if (bearerToken) {
    firestoreProductsCount = result.products.length;
  } else if (result.products.length > 0 && result.products.length > firestoreProductsCount) {
    firestoreProductsCount = result.products.length;
  }

  if (result.products.length > 0) {
    hasSeenRemoteProducts = true;
    usingFallback = false;
    if (bearerToken) {
      memoryProducts = result.products;
    } else {
      // Merge public active documents without losing drafts/archived cached for admin
      const nonActive = memoryProducts.filter((p) => p.status !== 'ACTIVE');
      const activeIds = new Set(result.products.map((p) => p.id));
      memoryProducts = [...result.products, ...nonActive.filter((p) => !activeIds.has(p.id))];
    }
  } else if (hasSeenRemoteProducts && bearerToken) {
    // Database previously had documents and was explicitly cleared
    usingFallback = false;
    memoryProducts = [];
  } else if (hasSeenRemoteProducts && !bearerToken) {
    // All active products were archived or drafted; drop stale ACTIVE entries while keeping non-active admin cache
    usingFallback = false;
    memoryProducts = memoryProducts.filter((p) => p.status !== 'ACTIVE');
  } else if (bearerToken) {
    // Authenticated admin query succeeded and confirmed Firestore products collection is empty
    usingFallback = true;
    firestoreProductsCount = 0;
  }
}

async function queryInventoryLogsByProduct(
  bearerToken: string,
  productId: string,
): Promise<{ ok: boolean; logs: InventoryLogEntry[] }> {
  if (!FIRESTORE_BASE || !bearerToken) {
    return { ok: false, logs: [] };
  }
  try {
    // Single-field filter without orderBy avoids requiring a composite Firestore index; sort newest-first in JS
    const resp = await fetch(`${FIRESTORE_BASE}:runQuery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'inventoryLogs' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'productId' },
              op: 'EQUAL',
              value: { stringValue: productId },
            },
          },
          limit: 200,
        },
      }),
    });
    if (!resp.ok) return { ok: false, logs: [] };
    const rows = (await resp.json()) as Array<{ document?: FsDoc }>;
    const parsed = rows
      .map((r) => (r.document ? docToInventoryLog(r.document) : null))
      .filter((entry): entry is InventoryLogEntry => entry !== null)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return { ok: true, logs: parsed };
  } catch {
    return { ok: false, logs: [] };
  }
}

async function syncInventoryLogsFromFirestore(bearerToken?: string, maxLimit = 200): Promise<void> {
  if (!FIRESTORE_BASE || !bearerToken) return;
  const boundedLimit = Math.min(500, Math.max(1, Math.round(maxLimit)));
  try {
    const resp = await fetch(`${FIRESTORE_BASE}:runQuery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'inventoryLogs' }],
          orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
          limit: boundedLimit,
        },
      }),
    });
    if (!resp.ok) return;
    const rows = (await resp.json()) as Array<{ document?: FsDoc }>;
    const parsed = rows
      .map((r) => (r.document ? docToInventoryLog(r.document) : null))
      .filter((entry): entry is InventoryLogEntry => entry !== null);
    hasSeenRemoteLogs = true;
    firestoreLogsCount = parsed.length;
    memoryLogs = parsed;
  } catch {
    // Keep existing in-memory log entries on transient read failure
  }
}

async function ensureFreshPublicCache(): Promise<void> {
  if (Date.now() - lastSyncedPublicAt > CACHE_TTL_MS) {
    await syncProductsFromFirestore();
  }
}

// ---------- Public Storefront Repository Methods ----------
export interface PublicProductFilters {
  category?: string;
  search?: string;
  featured?: boolean;
  inStock?: boolean;
  limit?: number;
  page?: number;
}

export async function listPublicProducts(filters: PublicProductFilters = {}) {
  await ensureFreshPublicCache();
  const q = (filters.search || '').trim().toLowerCase();
  const cat = (filters.category || '').trim().toLowerCase();
  const page = Math.max(1, Math.floor(filters.page || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(filters.limit || 24)));

  const matched = memoryProducts
    .filter((p) => p.status === 'ACTIVE')
    .filter((p) => {
      if (!cat || cat === 'all') return true;
      return p.category.toLowerCase() === cat || slugifyTitle(p.category) === cat;
    })
    .filter((p) => (!filters.featured ? true : p.featured))
    .filter((p) => (!filters.inStock ? true : p.stock > 0))
    .filter((p) => {
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.texture || '').toLowerCase().includes(q) ||
        (p.laceType || '').toLowerCase().includes(q) ||
        (p.hairOrigin || '').toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q)) ||
        (p.colors || []).some((c) => c.toLowerCase().includes(q)) ||
        (p.densities || []).some((d) => d.toLowerCase().includes(q))
      );
    });

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    products: matched.slice(start, start + limit).map(stripPrivateProductFields),
    total,
    page: safePage,
    limit,
    totalPages,
    revalidatedAt: lastRevalidatedAt,
  };
}

export function computeRelatedProducts(current: Product, candidates: Product[], count = 4): Product[] {
  const active = candidates.filter((p) => p.id !== current.id && p.status === 'ACTIVE');
  const pinned: Product[] = [];
  for (const id of current.relatedProductIds || []) {
    const found = active.find((p) => p.id === id);
    if (found && !pinned.some((p) => p.id === found.id)) {
      pinned.push(found);
    }
  }

  const scored = active
    .filter((p) => !pinned.some((x) => x.id === p.id))
    .map((candidate) => {
      let score = 0;
      if (candidate.category === current.category) score += 4;
      for (const tag of candidate.tags) {
        if (current.tags.includes(tag)) score += 2;
      }
      if (candidate.stock > 0) score += 1;
      return { product: candidate, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.product);

  return [...pinned, ...scored].slice(0, count);
}

export async function getPublicProductBySlug(slug: string) {
  await ensureFreshPublicCache();
  const cleanSlug = slug.trim().toLowerCase();
  const product = memoryProducts.find(
    (p) => p.status === 'ACTIVE' && p.slug.toLowerCase() === cleanSlug,
  );
  if (!product) return null;

  return {
    product: stripPrivateProductFields(product),
    relatedProducts: computeRelatedProducts(product, memoryProducts, 4).map(stripPrivateProductFields),
    revalidatedAt: lastRevalidatedAt,
  };
}

export async function listCategories(): Promise<{ categories: Category[]; revalidatedAt: string }> {
  await ensureFreshPublicCache();
  const active = memoryProducts.filter((p) => p.status === 'ACTIVE');
  const map = new Map<string, { name: string; count: number; inStock: number }>();

  for (const p of active) {
    const key = slugifyTitle(p.category) || p.category.toLowerCase();
    const current = map.get(key) || { name: p.category, count: 0, inStock: 0 };
    current.count += 1;
    if (p.stock > 0) current.inStock += 1;
    map.set(key, current);
  }

  const categories: Category[] = Array.from(map.entries())
    .map(([slug, data]) => ({
      slug,
      name: data.name,
      productCount: data.count,
      inStockCount: data.inStock,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { categories, revalidatedAt: lastRevalidatedAt };
}

// ---------- Admin Repository Methods ----------
export async function listAllProductsAdmin(
  filters: { search?: string; category?: string; status?: string } = {},
  bearerToken?: string,
): Promise<{ products: Product[]; revalidatedAt: string }> {
  await Promise.all([
    syncProductsFromFirestore(bearerToken),
    syncProductCostsFromFirestore(bearerToken),
  ]);
  const q = (filters.search || '').trim().toLowerCase();
  const cat = (filters.category || '').trim().toLowerCase();
  const status = (filters.status || '').trim().toUpperCase();

  const products = memoryProducts
    .map((p) => {
      const cost = memoryCostPrices.get(p.id);
      return cost !== undefined ? { ...p, costPriceKes: cost } : p;
    })
    .filter((p) => {
      if (!status || status === 'ALL') return true;
      return p.status === status;
    })
    .filter((p) => {
      if (!cat || cat === 'all') return true;
      return p.category.toLowerCase() === cat || slugifyTitle(p.category) === cat;
    })
    .filter((p) => {
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.texture || '').toLowerCase().includes(q) ||
        (p.laceType || '').toLowerCase().includes(q) ||
        (p.hairOrigin || '').toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q)) ||
        (p.colors || []).some((c) => c.toLowerCase().includes(q)) ||
        (p.densities || []).some((d) => d.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return { products, revalidatedAt: lastRevalidatedAt };
}

function makeUniqueSlug(base: string, excludeId?: string): string {
  const root = slugifyTitle(base) || `product-${Date.now()}`;
  const existing = new Set<string>();
  for (const p of memoryProducts) {
    if (p.id === excludeId) continue;
    existing.add(p.slug.toLowerCase());
    existing.add(p.id.toLowerCase());
  }
  if (!existing.has(root)) return root;
  let counter = 2;
  while (existing.has(`${root}-${counter}`)) {
    counter += 1;
  }
  return `${root}-${counter}`.slice(0, 140);
}

export async function createProductAdmin(
  payload: ProductUpsertPayload,
  bearerToken: string,
  adminUser: string,
): Promise<{ product: Product; persistedToFirestore: boolean; revalidatedAt: string }> {
  await syncProductsFromFirestore(bearerToken);

  const cleanSku = payload.sku.trim().toUpperCase();
  if (memoryProducts.some((p) => p.sku.toUpperCase() === cleanSku)) {
    throw new RepositoryError('DUPLICATE_SKU', `SKU "${cleanSku}" is already in use by another product.`, 409);
  }

  const slug = makeUniqueSlug(payload.slug || payload.title);
  const id = slug.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  const now = new Date().toISOString();

  const images = (payload.images || []).map((u) => u.trim()).filter(Boolean).slice(0, 8);
  const description = (payload.description || '').trim();
  const shortDescription = (payload.shortDescription || '').trim() || description.slice(0, 140);

  const cleanVariantStock = sanitizeVariantStock(payload.variantStock);
  if (cleanVariantStock && sumVariantStockRaw(cleanVariantStock) > 100_000) {
    throw new RepositoryError(
      'STOCK_LIMIT_EXCEEDED',
      'Combined variant stock cannot exceed 100,000 units.',
      400,
    );
  }
  const resolvedStock = cleanVariantStock
    ? sumVariantStock(cleanVariantStock)
    : Math.max(0, Math.round(payload.stock ?? 0));
  const cleanCost =
    payload.costPriceKes !== undefined && Number.isFinite(payload.costPriceKes)
      ? Math.max(0, Math.round(payload.costPriceKes))
      : undefined;

  const product: Product = {
    id,
    title: payload.title.trim(),
    slug,
    sku: cleanSku,
    category: payload.category.trim(),
    tags: (payload.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10),
    price: Math.max(0, Math.round(payload.price)),
    compareAtPrice: Math.max(0, Math.round(payload.compareAtPrice || 0)),
    ...(cleanCost !== undefined ? { costPriceKes: cleanCost } : {}),
    stock: resolvedStock,
    ...(cleanVariantStock ? { variantStock: cleanVariantStock } : {}),
    lowStockThreshold: Math.max(0, Math.round(payload.lowStockThreshold ?? 5)),
    status: payload.status || 'ACTIVE',
    featured: Boolean(payload.featured),
    shortDescription,
    description,
    details: (payload.details || '').trim(),
    images,
    relatedProductIds: (payload.relatedProductIds || []).slice(0, 6),
    visualKey: (payload.visualKey || payload.category.toLowerCase()).slice(0, 40),
    lengths: (payload.lengths || []).map((x) => x.trim().slice(0, 24)).filter(Boolean).slice(0, 12),
    colors: (payload.colors || []).map((x) => x.trim().slice(0, 48)).filter(Boolean).slice(0, 12),
    densities: (payload.densities || []).map((x) => x.trim().slice(0, 24)).filter(Boolean).slice(0, 8),
    texture: (payload.texture || '').trim().slice(0, 60),
    laceType: (payload.laceType || '').trim().slice(0, 60),
    hairOrigin: (payload.hairOrigin || '').trim().slice(0, 80),
    capSize: (payload.capSize || '').trim().slice(0, 60),
    createdAt: now,
    updatedAt: now,
  };

  const openingLog: InventoryLogEntry | null =
    product.stock > 0
      ? {
          id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          timestamp: now,
          productId: product.id,
          productTitle: product.title,
          sku: product.sku,
          previousStock: 0,
          delta: product.stock,
          newStock: product.stock,
          adjustmentType: 'RESTOCK',
          reason: 'Initial stock on product creation',
          adminUser,
        }
      : null;

  let persistedToFirestore = false;
  if (FIRESTORE_BASE && bearerToken) {
    const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/products/${product.id}`;
    const writes: Array<Record<string, unknown>> = [
      {
        update: {
          name: docName,
          fields: productToFsFields(product),
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ];
    if (cleanCost !== undefined) {
      writes.push(buildProductCostWrite(product.id, cleanCost));
    }
    if (openingLog) {
      writes.push(buildInventoryLogWrite(openingLog));
    }
    const writeRes = await firestoreCommitWrite(bearerToken, writes);
    if (!writeRes.ok) {
      if (isConcurrencyConflict(writeRes)) {
        throw new RepositoryError(
          'CONFLICT',
          'A product with this slug/ID already exists. Choose a different slug or title and try again.',
          409,
        );
      }
      throw new RepositoryError(
        'FIRESTORE_WRITE_FAILED',
        writeRes.error || 'Could not save the new product to Firestore.',
        502,
      );
    }
    persistedToFirestore = true;
    hasSeenRemoteProducts = true;
    usingFallback = false;
    firestoreProductsCount += 1;
    if (openingLog) {
      hasSeenRemoteLogs = true;
      firestoreLogsCount += 1;
    }
  }

  if (cleanCost !== undefined) {
    memoryCostPrices.set(product.id, cleanCost);
  }
  memoryProducts = [stripPrivateProductFields(product), ...memoryProducts.filter((p) => p.id !== product.id)];
  if (openingLog) {
    memoryLogs = [openingLog, ...memoryLogs].slice(0, 200);
  }

  const revalidatedAt = revalidateCatalogCache(product.slug);
  return { product, persistedToFirestore, revalidatedAt };
}

export async function updateProductAdmin(
  id: string,
  patch: Partial<ProductUpsertPayload>,
  bearerToken: string,
  adminUser = 'admin',
): Promise<{ product: Product; persistedToFirestore: boolean; revalidatedAt: string }> {
  let remoteDoc: {
    ok: boolean;
    exists: boolean;
    product?: Product;
    updateTime?: string;
    error?: string;
  } | null = null;

  if (FIRESTORE_BASE && bearerToken) {
    remoteDoc = await getFirestoreProductDoc(id, bearerToken);
    if (remoteDoc.ok && remoteDoc.exists && remoteDoc.product) {
      memoryProducts = [
        remoteDoc.product,
        ...memoryProducts.filter((p) => p.id !== id),
      ];
    }
  }

  // Only perform full SKU scan when SKU is being changed
  if (patch.sku !== undefined) {
    await syncProductsFromFirestore(bearerToken);
  }

  const existing = remoteDoc?.exists && remoteDoc.product
    ? remoteDoc.product
    : memoryProducts.find((p) => p.id === id);
  if (!existing) {
    throw new RepositoryError('NOT_FOUND', `Product "${id}" was not found.`, 404);
  }

  const nextSku = patch.sku !== undefined ? patch.sku.trim().toUpperCase() : existing.sku;
  if (
    nextSku !== existing.sku &&
    memoryProducts.some((p) => p.id !== id && p.sku.toUpperCase() === nextSku)
  ) {
    throw new RepositoryError('DUPLICATE_SKU', `SKU "${nextSku}" is already used by another product.`, 409);
  }

  const nextSlug =
    patch.slug !== undefined ? makeUniqueSlug(patch.slug, id) : existing.slug;
  const nextImages =
    patch.images !== undefined
      ? patch.images.map((u) => u.trim()).filter(Boolean).slice(0, 8)
      : existing.images;
  const nextDescription =
    patch.description !== undefined ? patch.description.trim() : existing.description;
  const nextShortDesc =
    patch.shortDescription !== undefined
      ? patch.shortDescription.trim()
      : existing.shortDescription || nextDescription.slice(0, 140);

  const nextVariantStock =
    patch.variantStock !== undefined
      ? sanitizeVariantStock(patch.variantStock)
      : existing.variantStock;
  if (nextVariantStock && sumVariantStockRaw(nextVariantStock) > 100_000) {
    throw new RepositoryError(
      'STOCK_LIMIT_EXCEEDED',
      'Combined variant stock cannot exceed 100,000 units.',
      400,
    );
  }
  if (
    patch.stock !== undefined &&
    patch.variantStock === undefined &&
    existing.variantStock &&
    Object.keys(existing.variantStock).length > 0 &&
    Math.round(patch.stock) !== existing.stock
  ) {
    throw new RepositoryError(
      'VARIANT_REQUIRED',
      'This product tracks stock per variant. Update individual variant counts instead of overall stock.',
      400,
    );
  }
  const nextStock = nextVariantStock
    ? sumVariantStock(nextVariantStock)
    : patch.stock !== undefined
    ? Math.min(100_000, Math.max(0, Math.round(patch.stock)))
    : existing.stock;
  const nextStatus = patch.status !== undefined ? patch.status : existing.status;
  const nextFeatured =
    nextStatus === 'ARCHIVED'
      ? false
      : patch.featured !== undefined
      ? Boolean(patch.featured)
      : existing.featured;
  const nextCost =
    patch.costPriceKes !== undefined && Number.isFinite(patch.costPriceKes)
      ? Math.max(0, Math.round(patch.costPriceKes))
      : memoryCostPrices.get(existing.id);
  const now = new Date().toISOString();

  const updated: Product = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    slug: nextSlug,
    sku: nextSku,
    category: patch.category !== undefined ? patch.category.trim() : existing.category,
    tags:
      patch.tags !== undefined
        ? patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10)
        : existing.tags,
    price: patch.price !== undefined ? Math.max(0, Math.round(patch.price)) : existing.price,
    compareAtPrice:
      patch.compareAtPrice !== undefined
        ? Math.max(0, Math.round(patch.compareAtPrice))
        : existing.compareAtPrice,
    ...(nextCost !== undefined ? { costPriceKes: nextCost } : {}),
    stock: nextStock,
    ...(nextVariantStock ? { variantStock: nextVariantStock } : { variantStock: undefined }),
    lowStockThreshold:
      patch.lowStockThreshold !== undefined
        ? Math.min(10_000, Math.max(0, Math.round(patch.lowStockThreshold)))
        : existing.lowStockThreshold,
    status: nextStatus,
    featured: nextFeatured,
    shortDescription: nextShortDesc,
    description: nextDescription,
    details: patch.details !== undefined ? patch.details.trim() : existing.details,
    images: nextImages,
    relatedProductIds:
      patch.relatedProductIds !== undefined
        ? patch.relatedProductIds.slice(0, 6)
        : existing.relatedProductIds,
    visualKey:
      patch.visualKey !== undefined
        ? patch.visualKey.slice(0, 40)
        : existing.visualKey,
    lengths:
      patch.lengths !== undefined
        ? patch.lengths.map((x) => x.trim().slice(0, 24)).filter(Boolean).slice(0, 12)
        : existing.lengths,
    colors:
      patch.colors !== undefined
        ? patch.colors.map((x) => x.trim().slice(0, 48)).filter(Boolean).slice(0, 12)
        : existing.colors,
    densities:
      patch.densities !== undefined
        ? patch.densities.map((x) => x.trim().slice(0, 24)).filter(Boolean).slice(0, 8)
        : existing.densities,
    texture:
      patch.texture !== undefined ? patch.texture.trim().slice(0, 60) : existing.texture,
    laceType:
      patch.laceType !== undefined ? patch.laceType.trim().slice(0, 60) : existing.laceType,
    hairOrigin:
      patch.hairOrigin !== undefined ? patch.hairOrigin.trim().slice(0, 80) : existing.hairOrigin,
    capSize:
      patch.capSize !== undefined ? patch.capSize.trim().slice(0, 60) : existing.capSize,
    updatedAt: now,
  };

  const stockDelta = updated.stock - existing.stock;
  const stockAuditLog: InventoryLogEntry | null =
    stockDelta !== 0
      ? {
          id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          timestamp: now,
          productId: updated.id,
          productTitle: updated.title,
          sku: updated.sku,
          previousStock: existing.stock,
          delta: stockDelta,
          newStock: updated.stock,
          adjustmentType: 'CORRECTION',
          reason: `Product form stock edit (${existing.stock} → ${updated.stock})`,
          adminUser,
        }
      : null;

  let persistedToFirestore = false;
  if (FIRESTORE_BASE && bearerToken) {
    const existsInRemote = Boolean(remoteDoc?.ok && remoteDoc.exists);
    const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/products/${updated.id}`;
    const writes: Array<Record<string, unknown>> = [];

    if (existsInRemote) {
      const fields = productToFsFields(updated);
      delete fields.id; // immutable ID on update
      if (patch.variantStock !== undefined && !nextVariantStock) {
        // Explicitly clear stale per-variant stock map when tracking is turned off
        fields.variantStock = { mapValue: { fields: {} } };
      }
      const fieldPaths = Object.keys(fields);
      writes.push({
        update: {
          name: docName,
          fields,
        },
        updateMask: { fieldPaths },
        ...(remoteDoc?.updateTime ? { currentDocument: { updateTime: remoteDoc.updateTime } } : {}),
        updateTransforms: [
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });
    } else {
      writes.push({
        update: {
          name: docName,
          fields: productToFsFields(updated),
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });
    }

    if (patch.costPriceKes !== undefined && nextCost !== undefined) {
      writes.push(buildProductCostWrite(updated.id, nextCost));
    }

    if (stockAuditLog) {
      writes.push(buildInventoryLogWrite(stockAuditLog));
    }

    const writeRes = await firestoreCommitWrite(bearerToken, writes);
    if (!writeRes.ok) {
      if (isConcurrencyConflict(writeRes)) {
        throw new RepositoryError(
          'CONFLICT',
          'This product was updated elsewhere while you were editing. Refresh and try again.',
          409,
        );
      }
      throw new RepositoryError(
        'FIRESTORE_WRITE_FAILED',
        writeRes.error || 'Could not update product in Firestore.',
        502,
      );
    }
    persistedToFirestore = true;
    hasSeenRemoteProducts = true;
    usingFallback = false;
    if (stockAuditLog) {
      hasSeenRemoteLogs = true;
      firestoreLogsCount += 1;
    }
  }

  if (patch.costPriceKes !== undefined && nextCost !== undefined) {
    memoryCostPrices.set(updated.id, nextCost);
  }
  memoryProducts = memoryProducts.map((p) => (p.id === id ? stripPrivateProductFields(updated) : p));
  if (stockAuditLog) {
    memoryLogs = [stockAuditLog, ...memoryLogs].slice(0, 200);
  }
  const revalidatedAt = revalidateCatalogCache(updated.slug);
  return { product: updated, persistedToFirestore, revalidatedAt };
}

export async function archiveProductAdmin(
  id: string,
  bearerToken: string,
  adminUser = 'admin',
): Promise<{ product: Product; revalidatedAt: string }> {
  const { product, revalidatedAt } = await updateProductAdmin(
    id,
    { status: 'ARCHIVED', featured: false },
    bearerToken,
    adminUser,
  );
  return { product, revalidatedAt };
}

function buildInventoryLogWrite(entry: InventoryLogEntry): Record<string, unknown> {
  const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/inventoryLogs/${entry.id}`;
  return {
    update: {
      name: docName,
      fields: {
        id: toFsValue(entry.id),
        productId: toFsValue(entry.productId),
        productTitle: toFsValue(entry.productTitle.slice(0, 120)),
        sku: toFsValue(entry.sku.slice(0, 48)),
        previousStock: toFsValue(entry.previousStock),
        delta: toFsValue(entry.delta),
        newStock: toFsValue(entry.newStock),
        adjustmentType: toFsValue(entry.adjustmentType),
        reason: toFsValue(entry.reason.slice(0, 300)),
        adminUser: toFsValue(entry.adminUser.slice(0, 160)),
      },
    },
    updateTransforms: [
      { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
    ],
  };
}

export async function adjustInventoryAdmin(
  payload: StockAdjustmentPayload,
  bearerToken: string,
  adminUser: string,
): Promise<{ product: Product; logEntry: InventoryLogEntry; revalidatedAt: string }> {
  const rawQty = Math.round(payload.quantityDelta);
  if (!Number.isFinite(rawQty) || rawQty === 0) {
    throw new RepositoryError('INVALID_DELTA', 'Quantity adjustment must be a non-zero integer.', 400);
  }
  if (Math.abs(rawQty) > 100_000) {
    throw new RepositoryError('INVALID_DELTA', 'Adjustment quantity cannot exceed 100,000 units.', 400);
  }

  let signedDelta = rawQty;
  if (payload.adjustmentType === 'RESTOCK' || payload.adjustmentType === 'RETURN') {
    signedDelta = Math.abs(rawQty);
  } else if (
    payload.adjustmentType === 'SALE' ||
    payload.adjustmentType === 'DAMAGED' ||
    payload.adjustmentType === 'GIFT'
  ) {
    signedDelta = -Math.abs(rawQty);
  }

  const maxAttempts = FIRESTORE_BASE && bearerToken ? 2 : 1;
  let lastConflictError: string | undefined;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let remoteDoc: {
      ok: boolean;
      exists: boolean;
      product?: Product;
      updateTime?: string;
      error?: string;
    } | null = null;

    if (FIRESTORE_BASE && bearerToken) {
      remoteDoc = await getFirestoreProductDoc(payload.productId, bearerToken);
      if (remoteDoc.ok && remoteDoc.exists && remoteDoc.product) {
        memoryProducts = [
          remoteDoc.product,
          ...memoryProducts.filter((p) => p.id !== payload.productId),
        ];
      }
    }

    const existing = remoteDoc?.exists && remoteDoc.product
      ? remoteDoc.product
      : memoryProducts.find((p) => p.id === payload.productId);
    if (!existing) {
      throw new RepositoryError('NOT_FOUND', `Product "${payload.productId}" was not found.`, 404);
    }

    const tracksVariants = Boolean(
      existing.variantStock && Object.keys(existing.variantStock).length > 0,
    );
    const variantSku = (payload.variantSku || '').trim().toUpperCase();
    const hasVariantTarget = Boolean(
      tracksVariants && variantSku && existing.variantStock && variantSku in existing.variantStock,
    );

    if (tracksVariants && !hasVariantTarget) {
      throw new RepositoryError(
        'VARIANT_REQUIRED',
        variantSku
          ? `Variant SKU "${variantSku}" was not found on ${existing.sku}. Pick an existing variant SKU.`
          : `Product ${existing.sku} tracks stock per variant. Select a specific variant SKU to adjust.`,
        400,
      );
    }

    let previousStock = existing.stock;
    let newStock = previousStock + signedDelta;
    let nextVariantStock = existing.variantStock ? { ...existing.variantStock } : undefined;
    let logSku = existing.sku;

    if (hasVariantTarget && nextVariantStock) {
      previousStock = Math.max(0, Math.round(nextVariantStock[variantSku] ?? 0));
      const nextVarQty = previousStock + signedDelta;
      if (nextVarQty < 0) {
        throw new RepositoryError(
          'NEGATIVE_STOCK',
          `Adjustment would make variant ${variantSku} negative (${previousStock} ${signedDelta} = ${nextVarQty}).`,
          400,
        );
      }
      if (nextVarQty > 100_000) {
        throw new RepositoryError(
          'STOCK_LIMIT_EXCEEDED',
          `Variant ${variantSku} stock cannot exceed 100,000 units.`,
          400,
        );
      }
      nextVariantStock[variantSku] = nextVarQty;
      const nextCombinedTotal = sumVariantStockRaw(nextVariantStock);
      if (nextCombinedTotal > 100_000) {
        throw new RepositoryError(
          'STOCK_LIMIT_EXCEEDED',
          `Adjustment would push combined variant stock above 100,000 units (${nextCombinedTotal}).`,
          400,
        );
      }
      newStock = nextVarQty;
      logSku = variantSku.slice(0, 48);
    } else {
      if (newStock < 0) {
        throw new RepositoryError(
          'NEGATIVE_STOCK',
          `Adjustment would make stock negative (${previousStock} ${signedDelta} = ${newStock}). Current balance is ${previousStock} units.`,
          400,
        );
      }
      if (newStock > 100_000) {
        throw new RepositoryError(
          'STOCK_LIMIT_EXCEEDED',
          `Adjustment would exceed the maximum stock limit of 100,000 units (resulting balance: ${newStock}).`,
          400,
        );
      }
    }

    const totalStock = nextVariantStock ? sumVariantStock(nextVariantStock) : newStock;
    const now = new Date().toISOString();
    const updated: Product = {
      ...existing,
      stock: totalStock,
      ...(nextVariantStock ? { variantStock: nextVariantStock } : {}),
      updatedAt: now,
    };

    const logEntry: InventoryLogEntry = {
      id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: now,
      productId: existing.id,
      productTitle: existing.title,
      sku: logSku,
      previousStock,
      delta: signedDelta,
      newStock,
      adjustmentType: payload.adjustmentType,
      reason: payload.reason.trim().slice(0, 300) || `${payload.adjustmentType} adjustment`,
      adminUser,
    };

    if (FIRESTORE_BASE && bearerToken) {
      const productDocName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/products/${existing.id}`;
      const existsInRemote = Boolean(remoteDoc?.ok && remoteDoc.exists);

      const updateFields: Record<string, FsValue> = {
        stock: toFsValue(totalStock),
        ...(nextVariantStock ? { variantStock: toFsValue(nextVariantStock) } : {}),
      };
      const productWrite = existsInRemote
        ? {
            update: {
              name: productDocName,
              fields: updateFields,
            },
            updateMask: { fieldPaths: Object.keys(updateFields) },
            ...(remoteDoc?.updateTime ? { currentDocument: { updateTime: remoteDoc.updateTime } } : {}),
            updateTransforms: [
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          }
        : {
            update: {
              name: productDocName,
              fields: productToFsFields(updated),
            },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          };

      const writeRes = await firestoreCommitWrite(bearerToken, [
        productWrite,
        buildInventoryLogWrite(logEntry),
      ]);

      if (!writeRes.ok) {
        if (isConcurrencyConflict(writeRes)) {
          lastConflictError = writeRes.error;
          continue;
        }
        throw new RepositoryError(
          'FIRESTORE_WRITE_FAILED',
          writeRes.error || 'Could not save inventory adjustment to Firestore.',
          502,
        );
      }
      hasSeenRemoteProducts = true;
      hasSeenRemoteLogs = true;
      usingFallback = false;
      firestoreLogsCount += 1;
    }

    memoryProducts = memoryProducts.map((p) => (p.id === existing.id ? stripPrivateProductFields(updated) : p));
    memoryLogs = [logEntry, ...memoryLogs].slice(0, 200);
    const revalidatedAt = revalidateCatalogCache(existing.slug);

    return { product: updated, logEntry, revalidatedAt };
  }

  throw new RepositoryError(
    'CONFLICT',
    lastConflictError
      ? 'Stock was modified concurrently. Please refresh and retry the adjustment.'
      : 'Stock was modified by another request. Please try again.',
    409,
  );
}

export async function listInventoryLogsAdmin(
  bearerToken?: string,
  productId?: string,
  limit = 200,
): Promise<{ logs: InventoryLogEntry[] }> {
  const boundedLimit = Math.min(500, Math.max(1, Math.round(limit)));
  if (productId && bearerToken) {
    const scoped = await queryInventoryLogsByProduct(bearerToken, productId);
    if (scoped.ok) {
      return { logs: scoped.logs.slice(0, boundedLimit) };
    }
  }
  await syncInventoryLogsFromFirestore(bearerToken, boundedLimit);
  const logs = productId
    ? memoryLogs.filter((l) => l.productId === productId)
    : hasSeenRemoteLogs
    ? memoryLogs
    : [];
  return { logs: logs.slice(0, boundedLimit) };
}

async function checkSettingsDocExists(): Promise<boolean> {
  if (!FIRESTORE_BASE) return false;
  try {
    const resp = await fetch(`${FIRESTORE_BASE}/settings/storefront`);
    return resp.ok;
  } catch {
    return false;
  }
}

const FALLBACK_DELIVERY_ZONES: Record<string, { id: string; name: string; feeKes: number; enabled: boolean }> = {
  'mombasa-island': { id: 'mombasa-island', name: 'Mombasa Island', feeKes: 250, enabled: true },
  nyali: { id: 'nyali', name: 'Nyali', feeKes: 200, enabled: true },
  bamburi: { id: 'bamburi', name: 'Bamburi', feeKes: 300, enabled: true },
  shanzu: { id: 'shanzu', name: 'Shanzu', feeKes: 400, enabled: true },
  likoni: { id: 'likoni', name: 'Likoni', feeKes: 450, enabled: true },
  changamwe: { id: 'changamwe', name: 'Changamwe', feeKes: 350, enabled: true },
  'outside-mombasa': { id: 'outside-mombasa', name: 'Nairobi & Nationwide — Courier', feeKes: 600, enabled: true },
};

export async function getPublicDeliveryZone(
  zoneId: string,
): Promise<{ id: string; name: string; feeKes: number; enabled: boolean } | null> {
  const cleanId = zoneId.trim();
  if (!cleanId) return null;

  if (FIRESTORE_BASE) {
    try {
      const resp = await fetch(`${FIRESTORE_BASE}/settings/storefront`);
      if (resp.ok) {
        const doc = (await resp.json()) as {
          fields?: {
            deliveryZones?: {
              arrayValue?: {
                values?: Array<{
                  mapValue?: {
                    fields?: {
                      id?: { stringValue?: string };
                      name?: { stringValue?: string };
                      feeKes?: { integerValue?: string; doubleValue?: number };
                      enabled?: { booleanValue?: boolean };
                    };
                  };
                }>;
              };
            };
          };
        };
        const entries = doc.fields?.deliveryZones?.arrayValue?.values || [];
        for (const entry of entries) {
          const f = entry.mapValue?.fields;
          const id = f?.id?.stringValue?.trim();
          if (id === cleanId) {
            const rawFee = f?.feeKes?.integerValue ?? f?.feeKes?.doubleValue ?? 0;
            return {
              id,
              name: f?.name?.stringValue?.trim() || id,
              feeKes: Math.max(0, Math.round(Number(rawFee) || 0)),
              enabled: Boolean(f?.enabled?.booleanValue),
            };
          }
        }
        return null;
      }
    } catch {
      // Fallback to default zone schedule if Firestore settings doc cannot be read
    }
  }

  return FALLBACK_DELIVERY_ZONES[cleanId] || null;
}

export async function getActiveProductsByIds(
  productIds: string[],
  forceFresh = false,
): Promise<Map<string, Product>> {
  if (forceFresh) {
    await syncProductsFromFirestore();
  } else {
    await ensureFreshPublicCache();
  }
  const wanted = new Set(productIds);
  const map = new Map<string, Product>();
  for (const product of memoryProducts) {
    if (product.status === 'ACTIVE' && wanted.has(product.id)) {
      map.set(product.id, stripPrivateProductFields(product));
    }
  }
  return map;
}

export async function getPromoCodeByExactCode(rawCode: string): Promise<PromoCodeRecord | null> {
  const code = rawCode.trim().toUpperCase();
  if (!code || !/^[A-Z0-9\-_]{2,32}$/.test(code) || !FIRESTORE_BASE) return null;
  try {
    const resp = await fetch(`${FIRESTORE_BASE}/promoCodes/${encodeURIComponent(code)}`);
    if (!resp.ok) return null;
    const doc = (await resp.json()) as FsDoc;
    const f = doc.fields;
    if (!f) return null;
    const discountType = String(fromFsValue(f.discountType) || 'FIXED');
    if (discountType !== 'PERCENT' && discountType !== 'FIXED') return null;
    return {
      code: String(fromFsValue(f.code) || code).toUpperCase(),
      discountType,
      value: Number(fromFsValue(f.value)) || 0,
      minOrderKes: Math.max(0, Math.round(Number(fromFsValue(f.minOrderKes)) || 0)),
      maxUses: Math.max(0, Math.round(Number(fromFsValue(f.maxUses)) || 0)),
      usedCount: Math.max(0, Math.round(Number(fromFsValue(f.usedCount)) || 0)),
      expiresAt: String(fromFsValue(f.expiresAt) || ''),
      active: Boolean(fromFsValue(f.active)),
      createdAt: String(fromFsValue(f.createdAt) || ''),
      updatedAt: String(fromFsValue(f.updatedAt) || ''),
    };
  } catch {
    return null;
  }
}

export async function getDatabaseStatus(bearerToken?: string): Promise<DatabaseStatus> {
  let settingsInitialized = false;
  if (bearerToken) {
    const [, , hasSettings] = await Promise.all([
      syncProductsFromFirestore(bearerToken),
      syncInventoryLogsFromFirestore(bearerToken),
      checkSettingsDocExists(),
    ]);
    settingsInitialized = hasSettings;
  } else {
    settingsInitialized = await checkSettingsDocExists();
  }
  return {
    configured: Boolean(FIRESTORE_BASE),
    projectId: FB_PROJECT_ID,
    databaseId: FB_DATABASE_ID,
    collection: 'products',
    firestoreCount: firestoreProductsCount,
    inventoryLogsCount: firestoreLogsCount,
    settingsInitialized,
    usingFallback,
    lastSyncedAt,
    lastError: lastFirestoreSyncError,
  };
}

export async function seedProductsDatabaseAdmin(
  bearerToken: string,
  adminUser: string,
  overwriteExisting = false,
): Promise<SeedProductsResult> {
  if (!FIRESTORE_BASE) {
    throw new RepositoryError(
      'FIRESTORE_NOT_CONFIGURED',
      'Firestore database is not configured in firebase-applet-config.json.',
      503,
    );
  }

  const remoteCheck = await queryFirestoreProducts(bearerToken);
  if (!remoteCheck.ok) {
    throw new RepositoryError(
      'FIRESTORE_READ_FAILED',
      remoteCheck.error || 'Could not inspect the Firestore products collection.',
      502,
    );
  }

  const existingById = new Map(remoteCheck.products.map((p) => [p.id, p]));
  const productWrites: Array<Record<string, unknown>> = [];
  const logWrites: Array<Record<string, unknown>> = [];
  let seededCount = 0;
  let updatedCount = 0;
  let alreadyExisted = 0;

  const baseTs = Date.now();
  for (let i = 0; i < STARTER_PRODUCTS.length; i += 1) {
    const product = STARTER_PRODUCTS[i];
    const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/products/${product.id}`;
    const existingRemote = existingById.get(product.id);

    if (existingRemote) {
      alreadyExisted += 1;
      if (!overwriteExisting) continue;

      const fields = productToFsFields(product);
      delete fields.id; // immutable on update
      const fieldPaths = Object.keys(fields);
      productWrites.push({
        update: {
          name: docName,
          fields,
        },
        updateMask: { fieldPaths },
        updateTransforms: [
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });
      updatedCount += 1;

      const delta = product.stock - existingRemote.stock;
      if (delta !== 0) {
        logWrites.push(
          buildInventoryLogWrite({
            id: `log-seed-${baseTs}-${i}`,
            timestamp: new Date().toISOString(),
            productId: product.id,
            productTitle: product.title,
            sku: product.sku,
            previousStock: existingRemote.stock,
            delta,
            newStock: product.stock,
            adjustmentType: 'CORRECTION',
            reason: 'Starter catalog overwrite reset stock balance',
            adminUser,
          }),
        );
      }
    } else {
      productWrites.push({
        update: {
          name: docName,
          fields: productToFsFields(product),
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });
      seededCount += 1;

      if (product.stock > 0) {
        const logId = `log-seed-${baseTs}-${i}`;
        const logDocName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/inventoryLogs/${logId}`;
        logWrites.push({
          update: {
            name: logDocName,
            fields: {
              id: toFsValue(logId),
              productId: toFsValue(product.id),
              productTitle: toFsValue(product.title.slice(0, 120)),
              sku: toFsValue(product.sku.slice(0, 48)),
              previousStock: toFsValue(0),
              delta: toFsValue(product.stock),
              newStock: toFsValue(product.stock),
              adjustmentType: toFsValue('RESTOCK'),
              reason: toFsValue('Initial database seed for HaibaHair catalog'),
              adminUser: toFsValue(adminUser.slice(0, 160)),
            },
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      }
    }
  }

  // Commit products first so every referenced productId exists before writing audit logs
  if (productWrites.length > 0) {
    const productCommit = await firestoreCommitWrite(bearerToken, productWrites);
    if (!productCommit.ok) {
      throw new RepositoryError(
        'FIRESTORE_SEED_FAILED',
        productCommit.error || 'Failed to write starter products into Firestore.',
        502,
      );
    }
  }

  if (logWrites.length > 0) {
    const logCommit = await firestoreCommitWrite(bearerToken, logWrites);
    if (!logCommit.ok) {
      throw new RepositoryError(
        'FIRESTORE_SEED_LOGS_FAILED',
        logCommit.error || 'Products were saved, but opening inventory audit logs could not be written.',
        502,
      );
    }
  }

  hasSeenRemoteProducts = true;
  usingFallback = false;
  await syncProductsFromFirestore(bearerToken);
  await syncInventoryLogsFromFirestore(bearerToken);
  const revalidatedAt = revalidateCatalogCache();

  return {
    seededCount,
    updatedCount,
    alreadyExisted,
    totalInFirestore: firestoreProductsCount,
    persistedToFirestore: true,
    revalidatedAt,
  };
}

interface PendingHoldItem {
  productId: string;
  sku: string;
  quantity: number;
}

interface PendingHoldEntry {
  items: PendingHoldItem[];
  expiresAtMs: number;
}

const IN_MEMORY_HOLD_TTL_MS = 2 * 60_000;
const inMemoryPendingHolds = new Map<string, PendingHoldEntry>();

function pruneExpiredInMemoryHolds(nowMs = Date.now()): void {
  for (const [id, entry] of inMemoryPendingHolds.entries()) {
    if (entry.expiresAtMs <= nowMs) {
      inMemoryPendingHolds.delete(id);
    }
  }
}

export function recordPendingCheckoutHold(
  merchantReference: string,
  items: PendingHoldItem[],
): void {
  pruneExpiredInMemoryHolds();
  const cleanId = merchantReference.trim().toUpperCase();
  if (!cleanId || items.length === 0) return;
  inMemoryPendingHolds.set(cleanId, {
    items: items.map((item) => ({
      productId: item.productId,
      sku: item.sku.trim().toUpperCase(),
      quantity: Math.max(1, Math.round(item.quantity)),
    })),
    expiresAtMs: Date.now() + IN_MEMORY_HOLD_TTL_MS,
  });
}

export function clearPendingCheckoutHold(merchantReference: string): void {
  inMemoryPendingHolds.delete(merchantReference.trim().toUpperCase());
}

export interface ActiveReservationTotals {
  byProduct: Map<string, number>;
  byVariant: Map<string, number>;
}

export async function getActiveStockReservationTotals(
  excludeReservationId?: string,
): Promise<ActiveReservationTotals> {
  const nowMs = Date.now();
  pruneExpiredInMemoryHolds(nowMs);
  const excludeKey = excludeReservationId ? excludeReservationId.trim().toUpperCase() : '';
  const byProduct = new Map<string, number>();
  const byVariant = new Map<string, number>();
  const seenIds = new Set<string>();

  const addHoldItems = (id: string, items: PendingHoldItem[]) => {
    const upperId = id.trim().toUpperCase();
    if (!upperId || (excludeKey && upperId === excludeKey) || seenIds.has(upperId)) return;
    seenIds.add(upperId);
    for (const item of items) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      if (!item.productId || qty <= 0) continue;
      byProduct.set(item.productId, (byProduct.get(item.productId) || 0) + qty);
      const sku = (item.sku || '').trim().toUpperCase();
      if (sku) {
        const key = `${item.productId}::${sku}`;
        byVariant.set(key, (byVariant.get(key) || 0) + qty);
      }
    }
  };

  if (FIRESTORE_BASE) {
    try {
      const resp = await fetch(`${FIRESTORE_BASE}:runQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'stockReservations' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'status' },
                op: 'EQUAL',
                value: { stringValue: 'ACTIVE' },
              },
            },
            limit: 100,
          },
        }),
      });
      if (resp.ok) {
        const rows = (await resp.json()) as Array<{ document?: FsDoc }>;
        for (const row of rows) {
          const doc = row.document;
          const fields = doc?.fields;
          if (!doc || !fields) continue;
          const rawId = fromFsValue(fields.id);
          const id =
            (typeof rawId === 'string' && rawId.trim()) ||
            doc.name.split('/').pop()?.trim() ||
            '';
          const expiresRaw = fromFsValue(fields.expiresAt);
          const expiresMs = typeof expiresRaw === 'string' && expiresRaw ? Date.parse(expiresRaw) : 0;
          if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) continue;
          const rawItems = fromFsValue(fields.items);
          const parsedItems: PendingHoldItem[] = [];
          if (Array.isArray(rawItems)) {
            for (const item of rawItems) {
              if (!item || typeof item !== 'object') continue;
              const rec = item as Record<string, unknown>;
              const productId = typeof rec.productId === 'string' ? rec.productId.trim() : '';
              const sku = typeof rec.sku === 'string' ? rec.sku.trim().toUpperCase() : '';
              const quantity = Math.max(0, Math.round(Number(rec.quantity) || 0));
              if (productId && quantity > 0) {
                parsedItems.push({ productId, sku, quantity });
              }
            }
          }
          addHoldItems(id, parsedItems);
        }
      }
    } catch {
      // Non-blocking: fall back to in-memory holds if Firestore query momentarily fails
    }
  }

  for (const [id, entry] of inMemoryPendingHolds.entries()) {
    if (entry.expiresAtMs > nowMs) {
      addHoldItems(id, entry.items);
    }
  }

  return { byProduct, byVariant };
}

