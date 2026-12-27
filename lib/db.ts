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
let memoryLogs: InventoryLogEntry[] = [
  {
    id: 'log-seed-001',
    timestamp: NOW_ISO,
    productId: 'executive-body-wave-wig',
    productTitle: '22" Body Wave HD Lace Unit',
    sku: 'HH-WIG-001',
    previousStock: 0,
    delta: 9,
    newStock: 9,
    adjustmentType: 'RESTOCK',
    reason: 'Opening HaibaHair vault allocation',
    adminUser: 'rashidnjoroge7@gmail.com',
  },
  {
    id: 'log-seed-002',
    timestamp: NOW_ISO,
    productId: 'sleek-exec-bob',
    productTitle: '12" Precision Blunt Bob Unit',
    sku: 'HH-BOB-003',
    previousStock: 6,
    delta: -2,
    newStock: 4,
    adjustmentType: 'SALE',
    reason: 'WhatsApp executive fulfillment',
    adminUser: 'rashidnjoroge7@gmail.com',
  },
];

let lastSyncedPublicAt = 0;
let lastRevalidatedAt = NOW_ISO;
let hasSeenRemoteProducts = false;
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
    ? rawRelated.filter((r): r is string => typeof r === 'string' && Boolean(r.trim())).slice(0, 4)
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
    lowStockThreshold: toFsValue(Math.max(0, Math.round(p.lowStockThreshold))),
    published: toFsValue(p.status === 'ACTIVE'),
    featured: toFsValue(Boolean(p.featured)),
    archived: toFsValue(p.status === 'ARCHIVED'),
    description: toFsValue(p.description.trim().slice(0, 2000)),
    shortDescription: toFsValue(p.shortDescription.trim().slice(0, 280)),
    details: toFsValue(p.details.trim().slice(0, 800)),
    imageUrl: toFsValue((cleanImages[0] || '').slice(0, 500)),
    images: toFsValue(cleanImages),
    pinnedRelatedIds: toFsValue(p.relatedProductIds.slice(0, 4).map((id) => id.trim().slice(0, 128)).filter(Boolean)),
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

interface CommitWriteResult {
  ok: boolean;
  error?: string;
}

function parseFirestoreErrorText(status: number, rawText: string): string {
  try {
    const parsed = JSON.parse(rawText) as { error?: { message?: string; status?: string } };
    const msg = parsed?.error?.message;
    if (msg) {
      return `Firestore (${status}): ${msg.slice(0, 220)}`;
    }
  } catch {
    // Non-JSON response body
  }
  return `Firestore write rejected with HTTP ${status}${rawText ? `: ${rawText.slice(0, 180)}` : ''}`;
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
      const error = parseFirestoreErrorText(resp.status, text);
      console.warn(error);
      lastFirestoreSyncError = error;
      return { ok: false, error };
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
  } else if (bearerToken) {
    // Authenticated admin query succeeded and confirmed Firestore products collection is empty
    usingFallback = true;
    firestoreProductsCount = 0;
  }
}

async function syncInventoryLogsFromFirestore(bearerToken?: string): Promise<void> {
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
          from: [{ collectionId: 'inventoryLogs' }],
          orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
          limit: 100,
        },
      }),
    });
    if (!resp.ok) return;
    const rows = (await resp.json()) as Array<{ document?: FsDoc }>;
    const parsed = rows
      .map((r) => (r.document ? docToInventoryLog(r.document) : null))
      .filter((entry): entry is InventoryLogEntry => entry !== null);
    firestoreLogsCount = parsed.length;
    if (parsed.length > 0) {
      memoryLogs = parsed;
    }
  } catch {
    // Keep in-memory log entries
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
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    products: matched.slice(start, start + limit),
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
    product,
    relatedProducts: computeRelatedProducts(product, memoryProducts, 4),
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
  await syncProductsFromFirestore(bearerToken);
  const q = (filters.search || '').trim().toLowerCase();
  const cat = (filters.category || '').trim().toLowerCase();
  const status = (filters.status || '').trim().toUpperCase();

  const products = memoryProducts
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
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return { products, revalidatedAt: lastRevalidatedAt };
}

function makeUniqueSlug(base: string, excludeId?: string): string {
  const root = slugifyTitle(base) || `product-${Date.now()}`;
  const existing = new Set(
    memoryProducts.filter((p) => p.id !== excludeId).map((p) => p.slug.toLowerCase()),
  );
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

  const product: Product = {
    id,
    title: payload.title.trim(),
    slug,
    sku: cleanSku,
    category: payload.category.trim(),
    tags: (payload.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10),
    price: Math.max(0, Math.round(payload.price)),
    compareAtPrice: Math.max(0, Math.round(payload.compareAtPrice || 0)),
    stock: Math.max(0, Math.round(payload.stock ?? 0)),
    lowStockThreshold: Math.max(0, Math.round(payload.lowStockThreshold ?? 5)),
    status: payload.status || 'ACTIVE',
    featured: Boolean(payload.featured),
    shortDescription,
    description,
    details: (payload.details || '').trim(),
    images,
    relatedProductIds: (payload.relatedProductIds || []).slice(0, 4),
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

  let persistedToFirestore = false;
  if (FIRESTORE_BASE && bearerToken) {
    const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/products/${product.id}`;
    const writeRes = await firestoreCommitWrite(bearerToken, [
      {
        update: {
          name: docName,
          fields: productToFsFields(product),
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ]);
    if (!writeRes.ok) {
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
  }

  memoryProducts = [product, ...memoryProducts.filter((p) => p.id !== product.id)];

  if (product.stock > 0) {
    const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const entry: InventoryLogEntry = {
      id: logId,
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
    };
    memoryLogs = [entry, ...memoryLogs].slice(0, 200);
    if (FIRESTORE_BASE && bearerToken) {
      await writeInventoryLogToFirestore(entry, bearerToken);
    }
  }

  const revalidatedAt = revalidateCatalogCache(product.slug);
  return { product, persistedToFirestore, revalidatedAt };
}

export async function updateProductAdmin(
  id: string,
  patch: Partial<ProductUpsertPayload>,
  bearerToken: string,
): Promise<{ product: Product; persistedToFirestore: boolean; revalidatedAt: string }> {
  await syncProductsFromFirestore(bearerToken);
  const existing = memoryProducts.find((p) => p.id === id);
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
    stock: patch.stock !== undefined ? Math.max(0, Math.round(patch.stock)) : existing.stock,
    lowStockThreshold:
      patch.lowStockThreshold !== undefined
        ? Math.max(0, Math.round(patch.lowStockThreshold))
        : existing.lowStockThreshold,
    status: patch.status !== undefined ? patch.status : existing.status,
    featured: patch.featured !== undefined ? Boolean(patch.featured) : existing.featured,
    shortDescription: nextShortDesc,
    description: nextDescription,
    details: patch.details !== undefined ? patch.details.trim() : existing.details,
    images: nextImages,
    relatedProductIds:
      patch.relatedProductIds !== undefined
        ? patch.relatedProductIds.slice(0, 4)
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
    updatedAt: new Date().toISOString(),
  };

  let persistedToFirestore = false;
  if (FIRESTORE_BASE && bearerToken) {
    const remoteCheck = await queryFirestoreProducts(bearerToken);
    const existsInRemote = remoteCheck.ok && remoteCheck.products.some((p) => p.id === updated.id);
    const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/products/${updated.id}`;
    const writeRes = existsInRemote
      ? await (async () => {
          const fields = productToFsFields(updated);
          delete fields.id; // immutable ID on update
          const fieldPaths = Object.keys(fields);
          return firestoreCommitWrite(bearerToken, [
            {
              update: {
                name: docName,
                fields,
              },
              updateMask: { fieldPaths },
              updateTransforms: [
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ]);
        })()
      : await firestoreCommitWrite(bearerToken, [
          {
            update: {
              name: docName,
              fields: productToFsFields(updated),
            },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ]);

    if (!writeRes.ok) {
      throw new RepositoryError(
        'FIRESTORE_WRITE_FAILED',
        writeRes.error || 'Could not update product in Firestore.',
        502,
      );
    }
    persistedToFirestore = true;
    hasSeenRemoteProducts = true;
    usingFallback = false;
  }

  memoryProducts = memoryProducts.map((p) => (p.id === id ? updated : p));
  const revalidatedAt = revalidateCatalogCache(updated.slug);
  return { product: updated, persistedToFirestore, revalidatedAt };
}

export async function archiveProductAdmin(
  id: string,
  bearerToken: string,
): Promise<{ product: Product; revalidatedAt: string }> {
  const { product, revalidatedAt } = await updateProductAdmin(
    id,
    { status: 'ARCHIVED', featured: false },
    bearerToken,
  );
  return { product, revalidatedAt };
}

async function writeInventoryLogToFirestore(
  entry: InventoryLogEntry,
  bearerToken: string,
): Promise<CommitWriteResult> {
  if (!FIRESTORE_BASE || !bearerToken) {
    return { ok: false, error: 'Firestore is not configured.' };
  }
  const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/inventoryLogs/${entry.id}`;
  return firestoreCommitWrite(bearerToken, [
    {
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
    },
  ]);
}

export async function adjustInventoryAdmin(
  payload: StockAdjustmentPayload,
  bearerToken: string,
  adminUser: string,
): Promise<{ product: Product; logEntry: InventoryLogEntry; revalidatedAt: string }> {
  await syncProductsFromFirestore(bearerToken);
  const existing = memoryProducts.find((p) => p.id === payload.productId);
  if (!existing) {
    throw new RepositoryError('NOT_FOUND', `Product "${payload.productId}" was not found.`, 404);
  }

  const rawQty = Math.round(payload.quantityDelta);
  if (!Number.isFinite(rawQty) || rawQty === 0) {
    throw new RepositoryError('INVALID_DELTA', 'Quantity adjustment must be a non-zero integer.', 400);
  }

  let signedDelta = rawQty;
  if (payload.adjustmentType === 'RESTOCK' || payload.adjustmentType === 'RETURN') {
    signedDelta = Math.abs(rawQty);
  } else if (payload.adjustmentType === 'SALE') {
    signedDelta = -Math.abs(rawQty);
  }

  const previousStock = existing.stock;
  const newStock = previousStock + signedDelta;

  if (newStock < 0) {
    throw new RepositoryError(
      'NEGATIVE_STOCK',
      `Adjustment would make stock negative (${previousStock} ${signedDelta} = ${newStock}). Current balance is ${previousStock} units.`,
      400,
    );
  }

  const now = new Date().toISOString();
  const updated: Product = { ...existing, stock: newStock, updatedAt: now };

  const logEntry: InventoryLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    productId: existing.id,
    productTitle: existing.title,
    sku: existing.sku,
    previousStock,
    delta: signedDelta,
    newStock,
    adjustmentType: payload.adjustmentType,
    reason: payload.reason.trim().slice(0, 300) || `${payload.adjustmentType} adjustment`,
    adminUser,
  };

  if (FIRESTORE_BASE && bearerToken) {
    const productDocName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/products/${existing.id}`;
    const logDocName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/inventoryLogs/${logEntry.id}`;
    const remoteCheck = await queryFirestoreProducts(bearerToken);
    const existsInRemote = remoteCheck.ok && remoteCheck.products.some((p) => p.id === existing.id);

    const productWrite = existsInRemote
      ? {
          update: {
            name: productDocName,
            fields: { stock: toFsValue(newStock) },
          },
          updateMask: { fieldPaths: ['stock'] },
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
      {
        update: {
          name: logDocName,
          fields: {
            id: toFsValue(logEntry.id),
            productId: toFsValue(logEntry.productId),
            productTitle: toFsValue(logEntry.productTitle.slice(0, 120)),
            sku: toFsValue(logEntry.sku.slice(0, 48)),
            previousStock: toFsValue(logEntry.previousStock),
            delta: toFsValue(logEntry.delta),
            newStock: toFsValue(logEntry.newStock),
            adjustmentType: toFsValue(logEntry.adjustmentType),
            reason: toFsValue(logEntry.reason.slice(0, 300)),
            adminUser: toFsValue(logEntry.adminUser.slice(0, 160)),
          },
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ]);

    if (!writeRes.ok) {
      throw new RepositoryError(
        'FIRESTORE_WRITE_FAILED',
        writeRes.error || 'Could not save inventory adjustment to Firestore.',
        502,
      );
    }
    hasSeenRemoteProducts = true;
    usingFallback = false;
    firestoreLogsCount += 1;
  }

  memoryProducts = memoryProducts.map((p) => (p.id === existing.id ? updated : p));
  memoryLogs = [logEntry, ...memoryLogs].slice(0, 200);
  const revalidatedAt = revalidateCatalogCache(existing.slug);

  return { product: updated, logEntry, revalidatedAt };
}

export async function listInventoryLogsAdmin(
  bearerToken?: string,
  productId?: string,
): Promise<{ logs: InventoryLogEntry[] }> {
  await syncInventoryLogsFromFirestore(bearerToken);
  const logs = productId
    ? memoryLogs.filter((l) => l.productId === productId)
    : memoryLogs;
  return { logs: logs.slice(0, 100) };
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

export async function getActiveProductsByIds(productIds: string[]): Promise<Map<string, Product>> {
  await ensureFreshPublicCache();
  const wanted = new Set(productIds);
  const map = new Map<string, Product>();
  for (const product of memoryProducts) {
    if (product.status === 'ACTIVE' && wanted.has(product.id)) {
      map.set(product.id, product);
    }
  }
  return map;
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

  const existingIds = new Set(remoteCheck.products.map((p) => p.id));
  const productWrites: Array<Record<string, unknown>> = [];
  const logWrites: Array<Record<string, unknown>> = [];
  let seededCount = 0;
  let updatedCount = 0;
  let alreadyExisted = 0;

  const baseTs = Date.now();
  for (let i = 0; i < STARTER_PRODUCTS.length; i += 1) {
    const product = STARTER_PRODUCTS[i];
    const docName = `projects/${FB_PROJECT_ID}/databases/${FB_DATABASE_ID}/documents/products/${product.id}`;

    if (existingIds.has(product.id)) {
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
