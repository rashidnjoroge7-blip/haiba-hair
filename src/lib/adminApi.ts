import { auth } from './firebase';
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
    lowStockThreshold: p.lowStockThreshold,
    published: p.status === 'ACTIVE',
    featured: p.featured,
    archived: p.status === 'ARCHIVED',
    description: p.description,
    details: p.details,
    imageUrl: p.images?.[0] || '',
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

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Admin sign-in is required.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonOrThrow<T>(resp: Response, fallback: string): Promise<T> {
  const body = (await resp.json().catch(() => ({}))) as { message?: string; error?: string };
  if (!resp.ok) {
    throw new Error(body.message || body.error || fallback);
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

  const resp = await fetch(`/api/products${qs.toString() ? `?${qs.toString()}` : ''}`, {
    cache: 'no-store',
  });
  return parseJsonOrThrow<PaginatedProductsResponse>(resp, 'Unable to load storefront products.');
}

export async function fetchProductBySlugApi(slug: string): Promise<ProductDetailResponse> {
  const resp = await fetch(`/api/products/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  return parseJsonOrThrow<ProductDetailResponse>(resp, 'Product not found.');
}

export async function fetchCategoriesApi(): Promise<{ categories: Category[]; revalidatedAt: string }> {
  const resp = await fetch('/api/categories', { cache: 'no-store' });
  return parseJsonOrThrow<{ categories: Category[]; revalidatedAt: string }>(
    resp,
    'Unable to load categories.',
  );
}

// ---------- Admin Product & Inventory API Clients ----------
export async function fetchAdminProductsApi(params: {
  search?: string;
  category?: string;
  status?: string;
} = {}): Promise<{ products: CommerceProduct[]; revalidatedAt: string }> {
  const headers = await getAdminAuthHeaders();
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.category && params.category !== 'All') qs.set('category', params.category);
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);

  const resp = await fetch(`/api/admin/products${qs.toString() ? `?${qs.toString()}` : ''}`, {
    headers,
    cache: 'no-store',
  });
  return parseJsonOrThrow<{ products: CommerceProduct[]; revalidatedAt: string }>(
    resp,
    'Unable to load admin products.',
  );
}

export async function createAdminProductApi(
  payload: ProductUpsertPayload,
): Promise<{ product: CommerceProduct; revalidatedAt: string }> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/admin/products', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ product: CommerceProduct; revalidatedAt: string }>(
    resp,
    'Unable to create product.',
  );
}

export async function updateAdminProductApi(
  id: string,
  payload: Partial<ProductUpsertPayload>,
): Promise<{ product: CommerceProduct; revalidatedAt: string }> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch(`/api/admin/products/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ product: CommerceProduct; revalidatedAt: string }>(
    resp,
    'Unable to update product.',
  );
}

export async function archiveAdminProductApi(
  id: string,
): Promise<{ product: CommerceProduct; revalidatedAt: string }> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch(`/api/admin/products/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  return parseJsonOrThrow<{ product: CommerceProduct; revalidatedAt: string }>(
    resp,
    'Unable to archive product.',
  );
}

export async function adjustInventoryApi(
  payload: StockAdjustmentPayload,
): Promise<{ product: CommerceProduct; logEntry: InventoryLogEntry; revalidatedAt: string }> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/admin/inventory/adjust', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{
    product: CommerceProduct;
    logEntry: InventoryLogEntry;
    revalidatedAt: string;
  }>(resp, 'Unable to adjust inventory.');
}

export async function fetchInventoryLogsApi(
  productId?: string,
): Promise<{ logs: InventoryLogEntry[] }> {
  const headers = await getAdminAuthHeaders();
  const qs = productId ? `?productId=${encodeURIComponent(productId)}` : '';
  const resp = await fetch(`/api/admin/inventory/logs${qs}`, {
    headers,
    cache: 'no-store',
  });
  return parseJsonOrThrow<{ logs: InventoryLogEntry[] }>(
    resp,
    'Unable to load inventory movement log.',
  );
}

export async function fetchDatabaseStatusApi(): Promise<DatabaseStatus> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/admin/database/status', {
    headers,
    cache: 'no-store',
  });
  return parseJsonOrThrow<DatabaseStatus>(resp, 'Unable to check products database status.');
}

export async function seedProductsDatabaseApi(
  overwriteExisting = false,
): Promise<SeedProductsResult> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/admin/products/seed', {
    method: 'POST',
    headers,
    body: JSON.stringify({ overwriteExisting }),
  });
  return parseJsonOrThrow<SeedProductsResult>(resp, 'Unable to seed products database.');
}

/** CSV cell escaping safe against spreadsheet formula injection */
export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
