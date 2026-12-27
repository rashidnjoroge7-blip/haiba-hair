export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';

export type InventoryAdjustmentType =
  | 'RESTOCK'
  | 'SALE'
  | 'CORRECTION'
  | 'RETURN'
  | 'DAMAGED'
  | 'GIFT';

export interface Product {
  id: string;
  title: string;
  slug: string;
  sku: string;
  category: string;
  tags: string[];
  /** Price in Kenyan Shillings (KES) */
  price: number;
  /** Optional compare-at / sale anchor price in KES (0 when unset) */
  compareAtPrice: number;
  /** Admin-only wholesale/landing cost in KES stored privately in /productCosts */
  costPriceKes?: number;
  stock: number;
  /** Optional per-variant stock keyed by variant SKU (sum synced to stock when present) */
  variantStock?: Record<string, number>;
  lowStockThreshold: number;
  status: ProductStatus;
  featured: boolean;
  shortDescription: string;
  description: string;
  details: string;
  /** Ordered image list: images[0] is the primary thumbnail */
  images: string[];
  /** Explicitly pinned related product IDs (max 6) */
  relatedProductIds: string[];
  visualKey: string;
  lengths?: string[];
  colors?: string[];
  densities?: string[];
  texture?: string;
  laceType?: string;
  hairOrigin?: string;
  capSize?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  slug: string;
  name: string;
  productCount: number;
  inStockCount: number;
}

export interface InventoryLogEntry {
  id: string;
  timestamp: string;
  productId: string;
  productTitle: string;
  sku: string;
  previousStock: number;
  delta: number;
  newStock: number;
  adjustmentType: InventoryAdjustmentType;
  reason: string;
  adminUser: string;
}

export interface StockAdjustmentPayload {
  productId: string;
  /** Optional variant SKU when adjusting stock for a specific length/lace option */
  variantSku?: string;
  adjustmentType: InventoryAdjustmentType;
  /** Positive integer quantity to apply according to adjustmentType, or signed delta for CORRECTION */
  quantityDelta: number;
  reason: string;
}

export interface PaginatedProductsResponse {
  products: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  revalidatedAt: string;
}

export interface ProductDetailResponse {
  product: Product;
  relatedProducts: Product[];
  revalidatedAt: string;
}

export interface ProductUpsertPayload {
  title: string;
  slug?: string;
  sku: string;
  category: string;
  tags?: string[];
  price: number;
  compareAtPrice?: number;
  costPriceKes?: number;
  stock?: number;
  variantStock?: Record<string, number>;
  lowStockThreshold?: number;
  status?: ProductStatus;
  featured?: boolean;
  shortDescription?: string;
  description?: string;
  details?: string;
  images?: string[];
  relatedProductIds?: string[];
  visualKey?: string;
  lengths?: string[];
  colors?: string[];
  densities?: string[];
  texture?: string;
  laceType?: string;
  hairOrigin?: string;
  capSize?: string;
}

export interface DatabaseStatus {
  configured: boolean;
  projectId: string;
  databaseId: string;
  collection: 'products';
  firestoreCount: number;
  inventoryLogsCount: number;
  settingsInitialized: boolean;
  usingFallback: boolean;
  lastSyncedAt: string;
  lastError: string;
}

export interface SeedProductsResult {
  seededCount: number;
  updatedCount: number;
  alreadyExisted: number;
  totalInFirestore: number;
  persistedToFirestore: boolean;
  revalidatedAt: string;
  error?: string;
}

