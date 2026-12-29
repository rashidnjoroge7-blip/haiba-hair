import type { Product, StockReservation } from './types';

export const RESERVATION_TTL_MS = 15 * 60_000;

export function getTimestampMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'object' && value !== null) {
    if ('toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
      return (value as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in value && typeof (value as { seconds: unknown }).seconds === 'number') {
      return (value as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

export function isReservationActive(
  reservation: StockReservation,
  nowMs = Date.now(),
): boolean {
  if (reservation.status !== 'ACTIVE') return false;
  return getTimestampMillis(reservation.expiresAt) > nowMs;
}

export interface ReservedTotals {
  byProduct: Map<string, number>;
  byVariant: Map<string, number>;
  earliestExpiryMs: number | null;
}

export function computeReservedTotals(
  reservations: StockReservation[],
  nowMs = Date.now(),
  excludeId?: string,
): ReservedTotals {
  const byProduct = new Map<string, number>();
  const byVariant = new Map<string, number>();
  let earliestExpiryMs: number | null = null;

  for (const res of reservations) {
    if (excludeId && res.id === excludeId) continue;
    if (res.status !== 'ACTIVE') continue;
    const expiryMs = getTimestampMillis(res.expiresAt);
    if (expiryMs <= nowMs) continue;
    if (earliestExpiryMs === null || expiryMs < earliestExpiryMs) {
      earliestExpiryMs = expiryMs;
    }
    for (const item of res.items || []) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      if (!item.productId || qty <= 0) continue;
      byProduct.set(item.productId, (byProduct.get(item.productId) || 0) + qty);
      const sku = (item.sku || '').trim().toUpperCase();
      if (sku) {
        const key = `${item.productId}::${sku}`;
        byVariant.set(key, (byVariant.get(key) || 0) + qty);
      }
    }
  }

  return { byProduct, byVariant, earliestExpiryMs };
}

export function applyReservationsToProduct(
  product: Product,
  reserved: ReservedTotals,
): Product {
  const reservedProductQty = reserved.byProduct.get(product.id) || 0;
  let nextVariantStock = product.variantStock;
  let variantChanged = false;

  if (product.variantStock && Object.keys(product.variantStock).length > 0) {
    const updatedMap: Record<string, number> = {};
    let totalVarAvailable = 0;
    for (const [sku, rawQty] of Object.entries(product.variantStock)) {
      const key = `${product.id}::${sku.trim().toUpperCase()}`;
      const held = reserved.byVariant.get(key) || 0;
      const avail = Math.max(0, Math.round(rawQty) - held);
      updatedMap[sku] = avail;
      totalVarAvailable += avail;
      if (avail !== rawQty) variantChanged = true;
    }
    if (variantChanged) {
      nextVariantStock = updatedMap;
      const nextStock = Math.min(Math.max(0, Math.round(product.stock) - reservedProductQty), totalVarAvailable);
      return {
        ...product,
        stock: nextStock,
        variantStock: nextVariantStock,
      };
    }
  }

  if (reservedProductQty <= 0) return product;
  return {
    ...product,
    stock: Math.max(0, Math.round(product.stock) - reservedProductQty),
  };
}

export function areStockMapsEqual(
  a?: Record<string, number>,
  b?: Record<string, number>,
): boolean {
  const keysA = a ? Object.keys(a) : [];
  const keysB = b ? Object.keys(b) : [];
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!b || a?.[key] !== b[key]) return false;
  }
  return true;
}
