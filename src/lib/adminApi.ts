import { AppError, emitSystemNoticeFromError, mapHttpStatusToErrorCode } from './errors';
import { auth } from './firebase';
import { extractRequestId, fetchWithTimeoutAndRetry } from './http';
import {
  docIdSchema,
  productPatchSchema,
  productUpsertSchema,
  stockAdjustmentSchema,
  validateOrThrow,
} from './validation';
import type {
  Category,
  DatabaseStatus,
  InventoryLogEntry,
  PaginatedProductsResponse,
  Product as CommerceProduct,
  ProductDetailResponse,
  ProductUpsertPayload,
  SeedProductsResult,
  StockAdjustmentPayload,
} from '../../types/commerce';
import type { Product as StoreProduct } from './types';

/** Map normalized REST API Product to existing storefront Product shape */
export function commerceToStoreProduct(p: CommerceProduct): StoreProduct {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    sku: p.sku,
    category: p.category,
    tags: p.tags || [],
    priceKes: p.price,
    compareAtKes: p.compareAtPrice || 0,
    stock: p.stock,
    ...(p.variantStock && Object.keys(p.variantStock).length > 0
      ? { variantStock: p.variantStock }
      : {}),
    lowStockThreshold: p.lowStockThreshold,
    published: p.status === 'ACTIVE',
    featured: p.featured,
    archived: p.status === 'ARCHIVED',
    shortDescription: p.shortDescription || '',
    description: p.description,
    details: p.details,
    imageUrl: p.images?.[0] || '',
    images: (p.images || []).filter(Boolean),
    pinnedRelatedIds: p.relatedProductIds || [],
    visualKey: p.visualKey || p.category.toLowerCase(),
    ...(p.lengths?.length ? { lengths: p.lengths } : {}),
    ...(p.colors?.length ? { colors: p.colors } : {}),
    ...(p.densities?.length ? { densities: p.densities } : {}),
    ...(p.texture ? { texture: p.texture } : {}),
    ...(p.laceType ? { laceType: p.laceType } : {}),
    ...(p.hairOrigin ? { hairOrigin: p.hairOrigin } : {}),
    ...(p.capSize ? { capSize: p.capSize } : {}),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

async function getAdminAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    const authErr = new AppError('Admin sign-in is required.', {
      code: 'AUTH_REQUIRED',
      status: 401,
    });
    emitSystemNoticeFromError(authErr);
    throw authErr;
  }
  const token = await user.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

/**
 * Executes an authenticated admin fetch and retries once with a force-refreshed
 * Firebase ID token if the server responds 401 (e.g., clock skew or just-rotated token).
 */
export async function fetchAdminWithAuthRetry(
  url: string,
  init: Omit<RequestInit, 'headers'>,
  retryOptions: { timeoutMs: number; retries: number; fallbackMessage: string },
): Promise<Response> {
  const headers = await getAdminAuthHeaders(false);
  let resp = await fetchWithTimeoutAndRetry(url, { ...init, headers }, retryOptions);
  if (resp.status === 401 && auth.currentUser) {
    try {
      const freshHeaders = await getAdminAuthHeaders(true);
      resp = await fetchWithTimeoutAndRetry(
        url,
        { ...init, headers: freshHeaders },
        { ...retryOptions, retries: 0 },
      );
    } catch {
      // Fall through so caller handles the original 401 response cleanly
    }
  }
  return resp;
}

async function parseJsonOrThrow<T>(resp: Response, fallback: string): Promise<T> {
  const body = (await resp.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
    fieldErrors?: Record<string, string>;
    requestId?: string;
  };
  if (!resp.ok) {
    const appErr = new AppError(body.message || body.error || fallback, {
      code: mapHttpStatusToErrorCode(resp.status, body.error),
      status: resp.status,
      fieldErrors: body.fieldErrors,
      requestId: extractRequestId(resp, body),
    });
    if (appErr.code === 'AUTH_REQUIRED' || appErr.code === 'QUOTA_EXCEEDED') {
      emitSystemNoticeFromError(appErr);
    }
    throw appErr;
  }
  return body as T;
}

// ---------- Public Storefront API Clients ----------
export async function fetchPublicProductsApi(params: {
  category?: string;
  search?: string;
  featured?: boolean;
  inStock?: boolean;
  limit?: number;
  page?: number;
} = {}): Promise<PaginatedProductsResponse> {
  const qs = new URLSearchParams();
  if (params.category && params.category !== 'All') qs.set('category', params.category);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.featured) qs.set('featured', 'true');
  if (params.inStock) qs.set('inStock', 'true');
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.page) qs.set('page', String(params.page));

  const resp = await fetchWithTimeoutAndRetry(
    `/api/products${qs.toString() ? `?${qs.toString()}` : ''}`,
    { cache: 'no-store' },
    { timeoutMs: 12_000, retries: 2, fallbackMessage: 'Unable to load storefront products.' },
  );
  return parseJsonOrThrow<PaginatedProductsResponse>(resp, 'Unable to load storefront products.');
}

export async function fetchProductBySlugApi(slug: string): Promise<ProductDetailResponse> {
  const resp = await fetchWithTimeoutAndRetry(
    `/api/products/${encodeURIComponent(slug)}`,
    { cache: 'no-store' },
    { timeoutMs: 12_000, retries: 2, fallbackMessage: 'Product not found.' },
  );
  return parseJsonOrThrow<ProductDetailResponse>(resp, 'Product not found.');
}

export async function fetchCategoriesApi(): Promise<{ categories: Category[]; revalidatedAt: string }> {
  const resp = await fetchWithTimeoutAndRetry(
    '/api/categories',
    { cache: 'no-store' },
    { timeoutMs: 12_000, retries: 2, fallbackMessage: 'Unable to load categories.' },
  );
  return parseJsonOrThrow<{ categories: Category[]; revalidatedAt: string }>(
    resp,
    'Unable to load categories.',
  );
}

export interface PromoValidationResponse {
  valid: boolean;
  code: string;
  discountKes: number;
  discountType?: 'PERCENT' | 'FIXED';
  value?: number;
  label?: string;
  reason?: string;
  message?: string;
}

export async function validatePromoCodeApi(
  code: string,
  subtotalKes: number,
): Promise<PromoValidationResponse> {
  const resp = await fetchWithTimeoutAndRetry(
    '/api/promotions/validate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim().toUpperCase(), subtotalKes: Math.max(0, Math.round(subtotalKes)) }),
    },
    { timeoutMs: 10_000, retries: 0, fallbackMessage: 'Unable to validate promo code.' },
  );
  const body = (await resp.json().catch(() => ({}))) as PromoValidationResponse;
  if (!resp.ok) {
    const resolvedMessage =
      body.message || body.reason || 'Promo code could not be applied.';
    return {
      valid: false,
      code: code.trim().toUpperCase(),
      discountKes: 0,
      reason: body.reason || resolvedMessage,
      message: resolvedMessage,
    };
  }
  return body;
}

// ---------- Admin Product & Inventory API Clients ----------
export async function fetchAdminProductsApi(params: {
  search?: string;
  category?: string;
  status?: string;
} = {}): Promise<{ products: CommerceProduct[]; revalidatedAt: string }> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.category && params.category !== 'All') qs.set('category', params.category);
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);

  const resp = await fetchAdminWithAuthRetry(
    `/api/admin/products${qs.toString() ? `?${qs.toString()}` : ''}`,
    { cache: 'no-store' },
    { timeoutMs: 12_000, retries: 2, fallbackMessage: 'Unable to load admin products.' },
  );
  return parseJsonOrThrow<{ products: CommerceProduct[]; revalidatedAt: string }>(
    resp,
    'Unable to load admin products.',
  );
}

export async function createAdminProductApi(
  payload: ProductUpsertPayload,
): Promise<{ product: CommerceProduct; revalidatedAt: string }> {
  const validated = validateOrThrow(productUpsertSchema, payload, 'Invalid product details.');
  const resp = await fetchAdminWithAuthRetry(
    '/api/admin/products',
    {
      method: 'POST',
      body: JSON.stringify(validated),
    },
    { timeoutMs: 15_000, retries: 0, fallbackMessage: 'Unable to create product.' },
  );
  return parseJsonOrThrow<{ product: CommerceProduct; revalidatedAt: string }>(
    resp,
    'Unable to create product.',
  );
}

export async function updateAdminProductApi(
  id: string,
  payload: Partial<ProductUpsertPayload>,
): Promise<{ product: CommerceProduct; revalidatedAt: string }> {
  const validId = validateOrThrow(docIdSchema, id, 'Invalid product ID.');
  const validated = validateOrThrow(productPatchSchema, payload, 'Invalid product update.');
  const resp = await fetchAdminWithAuthRetry(
    `/api/admin/products/${encodeURIComponent(validId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(validated),
    },
    { timeoutMs: 15_000, retries: 0, fallbackMessage: 'Unable to update product.' },
  );
  return parseJsonOrThrow<{ product: CommerceProduct; revalidatedAt: string }>(
    resp,
    'Unable to update product.',
  );
}

export async function archiveAdminProductApi(
  id: string,
): Promise<{ product: CommerceProduct; revalidatedAt: string }> {
  const validId = validateOrThrow(docIdSchema, id, 'Invalid product ID.');
  const resp = await fetchAdminWithAuthRetry(
    `/api/admin/products/${encodeURIComponent(validId)}`,
    { method: 'DELETE' },
    { timeoutMs: 15_000, retries: 0, fallbackMessage: 'Unable to archive product.' },
  );
  return parseJsonOrThrow<{ product: CommerceProduct; revalidatedAt: string }>(
    resp,
    'Unable to archive product.',
  );
}

export async function adjustInventoryApi(
  payload: StockAdjustmentPayload,
): Promise<{ product: CommerceProduct; logEntry: InventoryLogEntry; revalidatedAt: string }> {
  const validated = validateOrThrow(stockAdjustmentSchema, payload, 'Invalid stock adjustment.');
  const resp = await fetchAdminWithAuthRetry(
    '/api/admin/inventory/adjust',
    {
      method: 'POST',
      body: JSON.stringify(validated),
    },
    { timeoutMs: 15_000, retries: 0, fallbackMessage: 'Unable to adjust inventory.' },
  );
  return parseJsonOrThrow<{
    product: CommerceProduct;
    logEntry: InventoryLogEntry;
    revalidatedAt: string;
  }>(resp, 'Unable to adjust inventory.');
}

export async function fetchInventoryLogsApi(
  productId?: string,
  limit?: number,
): Promise<{ logs: InventoryLogEntry[] }> {
  const params = new URLSearchParams();
  if (productId) params.set('productId', productId);
  if (limit && Number.isFinite(limit)) params.set('limit', String(Math.min(500, Math.max(1, Math.round(limit)))));
  const qs = params.toString() ? `?${params.toString()}` : '';
  const resp = await fetchAdminWithAuthRetry(
    `/api/admin/inventory/logs${qs}`,
    { cache: 'no-store' },
    { timeoutMs: 12_000, retries: 2, fallbackMessage: 'Unable to load inventory movement log.' },
  );
  return parseJsonOrThrow<{ logs: InventoryLogEntry[] }>(
    resp,
    'Unable to load inventory movement log.',
  );
}

export async function fetchDatabaseStatusApi(): Promise<DatabaseStatus> {
  const resp = await fetchAdminWithAuthRetry(
    '/api/admin/database/status',
    { cache: 'no-store' },
    { timeoutMs: 12_000, retries: 2, fallbackMessage: 'Unable to check products database status.' },
  );
  return parseJsonOrThrow<DatabaseStatus>(resp, 'Unable to check products database status.');
}

export async function seedProductsDatabaseApi(
  overwriteExisting = false,
): Promise<SeedProductsResult> {
  const resp = await fetchAdminWithAuthRetry(
    '/api/admin/products/seed',
    {
      method: 'POST',
      body: JSON.stringify({ overwriteExisting }),
    },
    { timeoutMs: 25_000, retries: 0, fallbackMessage: 'Unable to seed products database.' },
  );
  return parseJsonOrThrow<SeedProductsResult>(resp, 'Unable to seed products database.');
}

/** CSV cell escaping safe against spreadsheet formula injection */
export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
