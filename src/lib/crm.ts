import { canonicalizeKenyanPhone } from './format';
import type { Order } from './types';

export const REDACTED_ORDER_FIELDS = {
  customerName: 'Redacted Customer',
  customerEmail: 'redacted@anonymized.haibahair.co.ke',
  customerPhone: '0700000000',
  deliveryAddress: 'Redacted for KDPA request',
} as const;

export type CustomerSegment = 'VIP' | 'REPEAT' | 'NEEDS_FOLLOW_UP' | 'NEW';

export const VIP_SPEND_THRESHOLD_KES = 30_000;

export interface CustomerProfile {
  key: string;
  name: string;
  email: string;
  phone: string;
  canonicalPhone: string;
  zone: string;
  lastAddress: string;
  orderCount: number;
  completedOrderCount: number;
  pendingOrderCount: number;
  cancelledOrFailedCount: number;
  totalOrderValueKes: number;
  verifiedSpendKes: number;
  pendingSpendKes: number;
  lastOrderAt: string;
  lastOrderMs: number;
  preferredItems: string[];
  segment: CustomerSegment;
  orders: Order[];
}

export interface CrmBuildResult {
  customers: CustomerProfile[];
  redactedOrderCount: number;
  zones: string[];
  totalVerifiedRevenueKes: number;
  repeatBuyerCount: number;
  vipBuyerCount: number;
  pendingFollowUpCount: number;
}

export function isRedactedOrder(order: Order | null | undefined): boolean {
  if (!order) return false;
  const email = String(order.customerEmail || '').trim().toLowerCase();
  const name = String(order.customerName || '').trim();
  return (
    email === REDACTED_ORDER_FIELDS.customerEmail.toLowerCase() ||
    (name === REDACTED_ORDER_FIELDS.customerName &&
      canonicalizeKenyanPhone(String(order.customerPhone || '')) === '254700000000')
  );
}

export function getOrderTimestampMs(createdAt: unknown): { ms: number; iso: string } {
  if (!createdAt) return { ms: 0, iso: '' };
  if (typeof createdAt === 'object') {
    const obj = createdAt as {
      toMillis?: unknown;
      toDate?: unknown;
      seconds?: unknown;
    };
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        if (d instanceof Date && !Number.isNaN(d.getTime())) {
          return { ms: d.getTime(), iso: d.toISOString() };
        }
      } catch {
        // ignore invalid Timestamp
      }
    }
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = Number((obj.toMillis as () => number)());
        if (Number.isFinite(ms) && ms > 0) {
          return { ms, iso: new Date(ms).toISOString() };
        }
      } catch {
        // ignore invalid Timestamp
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const ms = obj.seconds * 1000;
      return { ms, iso: new Date(ms).toISOString() };
    }
    return { ms: 0, iso: '' };
  }
  const str = String(createdAt);
  const parsed = Date.parse(str);
  return { ms: Number.isFinite(parsed) ? parsed : 0, iso: str };
}

function resolveSegment(profile: {
  verifiedSpendKes: number;
  completedOrderCount: number;
  pendingOrderCount: number;
}): CustomerSegment {
  if (profile.verifiedSpendKes >= VIP_SPEND_THRESHOLD_KES) return 'VIP';
  if (profile.completedOrderCount >= 2) return 'REPEAT';
  if (profile.pendingOrderCount > 0) return 'NEEDS_FOLLOW_UP';
  return 'NEW';
}

function isOrderCountedAsCancelledOrFailed(order: Order): boolean {
  return (
    order.fulfillmentStatus === 'Cancelled' ||
    order.paymentStatus === 'FAILED' ||
    order.paymentStatus === 'REVERSED'
  );
}

/**
 * Builds deduplicated customer profiles from orders while:
 * 1. Canonicalizing Kenyan phone numbers (07xx / 2547xx / +2547xx -> 2547xx).
 * 2. Merging buyers sharing either canonical phone or normalized email.
 * 3. Excluding KDPA-redacted orders from real profiles and outreach totals.
 * 4. Separating verified revenue (COMPLETED & non-cancelled) from pending & failed/cancelled value.
 */
export function buildCustomerProfiles(orders: Order[]): CrmBuildResult {
  const safeOrders = Array.isArray(orders) ? orders : [];
  let redactedOrderCount = 0;

  type MutableProfile = CustomerProfile & { itemCounts: Map<string, number> };
  const profiles = new Map<string, MutableProfile>();
  const phoneToKey = new Map<string, string>();
  const emailToKey = new Map<string, string>();
  const zoneSet = new Set<string>();

  // Sort oldest-to-newest so merging newer details cleanly keeps latest name/phone/zone
  const chronological = safeOrders
    .filter((o): o is Order => Boolean(o))
    .map((order) => ({ order, ...getOrderTimestampMs(order.createdAt) }))
    .sort((a, b) => a.ms - b.ms);

  for (const { order, ms, iso } of chronological) {
    if (isRedactedOrder(order)) {
      redactedOrderCount += 1;
      continue;
    }

    const rawPhone = String(order.customerPhone || '').trim();
    const canonicalPhone = canonicalizeKenyanPhone(rawPhone);
    const normEmail = String(order.customerEmail || '').trim().toLowerCase();

    const matchedKey =
      (canonicalPhone && phoneToKey.get(canonicalPhone)) ||
      (normEmail && emailToKey.get(normEmail)) ||
      '';

    const key =
      matchedKey ||
      (canonicalPhone ? `phone:${canonicalPhone}` : '') ||
      (normEmail ? `email:${normEmail}` : '') ||
      `order:${String(order.merchantReference || 'unknown')}`;

    const existing = profiles.get(key) || {
      key,
      name: String(order.customerName || 'Customer').trim() || 'Customer',
      email: String(order.customerEmail || '').trim(),
      phone: rawPhone,
      canonicalPhone,
      zone: String(order.deliveryZoneName || '').trim(),
      lastAddress: String(order.deliveryAddress || '').trim(),
      orderCount: 0,
      completedOrderCount: 0,
      pendingOrderCount: 0,
      cancelledOrFailedCount: 0,
      totalOrderValueKes: 0,
      verifiedSpendKes: 0,
      pendingSpendKes: 0,
      lastOrderAt: iso,
      lastOrderMs: ms,
      preferredItems: [],
      segment: 'NEW' as CustomerSegment,
      orders: [],
      itemCounts: new Map<string, number>(),
    };

    const totalKes = Math.max(0, Number(order.totalKes) || 0);
    const failedOrCancelled = isOrderCountedAsCancelledOrFailed(order);
    const isCompleted = order.paymentStatus === 'COMPLETED' && !failedOrCancelled;
    const isPending = order.paymentStatus === 'PENDING' && !failedOrCancelled;

    existing.orderCount += 1;
    existing.totalOrderValueKes += totalKes;
    if (isCompleted) {
      existing.completedOrderCount += 1;
      existing.verifiedSpendKes += totalKes;
    } else if (isPending) {
      existing.pendingOrderCount += 1;
      existing.pendingSpendKes += totalKes;
    } else {
      existing.cancelledOrFailedCount += 1;
    }

    if (ms >= existing.lastOrderMs) {
      existing.lastOrderMs = ms;
      if (iso) existing.lastOrderAt = iso;
      if (order.customerName?.trim()) existing.name = order.customerName.trim();
      if (order.deliveryZoneName?.trim()) existing.zone = order.deliveryZoneName.trim();
      if (order.deliveryAddress?.trim()) existing.lastAddress = order.deliveryAddress.trim();
      if (rawPhone) {
        existing.phone = rawPhone;
        existing.canonicalPhone = canonicalPhone;
      }
      if (order.customerEmail?.trim()) existing.email = order.customerEmail.trim();
    } else {
      if (!existing.email && order.customerEmail?.trim()) {
        existing.email = order.customerEmail.trim();
      }
      if (!existing.phone && rawPhone) {
        existing.phone = rawPhone;
        existing.canonicalPhone = canonicalPhone;
      }
      if (!existing.zone && order.deliveryZoneName?.trim()) {
        existing.zone = order.deliveryZoneName.trim();
      }
      if (!existing.lastAddress && order.deliveryAddress?.trim()) {
        existing.lastAddress = order.deliveryAddress.trim();
      }
    }

    existing.orders.push(order);

    // Count preferred pieces only from active/completed orders so cancelled mistakes don't skew CRM
    if (!failedOrCancelled) {
      const items = Array.isArray(order.items) ? order.items : [];
      for (const item of items) {
        if (!item) continue;
        const label = String(item.title || 'Hair Unit').trim();
        const qty = Math.max(1, Number(item.quantity) || 1);
        existing.itemCounts.set(label, (existing.itemCounts.get(label) || 0) + qty);
      }
    }

    profiles.set(key, existing);
    if (canonicalPhone) phoneToKey.set(canonicalPhone, key);
    if (normEmail) emailToKey.set(normEmail, key);
    if (existing.zone) zoneSet.add(existing.zone);
  }

  const customers: CustomerProfile[] = Array.from(profiles.values()).map(
    ({ itemCounts, ...rest }) => {
      const segment = resolveSegment(rest);
      // Show most recent orders first inside detail drawer
      const sortedOrders = [...rest.orders].sort(
        (a, b) => getOrderTimestampMs(b.createdAt).ms - getOrderTimestampMs(a.createdAt).ms,
      );
      return {
        ...rest,
        segment,
        orders: sortedOrders,
        preferredItems: Array.from(itemCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([title]) => title),
      };
    },
  );

  // Default sort: highest verified spend first, then pending spend, then most recent order
  customers.sort(
    (a, b) =>
      b.verifiedSpendKes - a.verifiedSpendKes ||
      b.pendingSpendKes - a.pendingSpendKes ||
      b.lastOrderMs - a.lastOrderMs,
  );

  const totalVerifiedRevenueKes = customers.reduce((sum, c) => sum + c.verifiedSpendKes, 0);
  const repeatBuyerCount = customers.filter((c) => c.completedOrderCount >= 2).length;
  const vipBuyerCount = customers.filter((c) => c.segment === 'VIP').length;
  const pendingFollowUpCount = customers.filter((c) => c.pendingOrderCount > 0).length;

  return {
    customers,
    redactedOrderCount,
    zones: Array.from(zoneSet).sort((a, b) => a.localeCompare(b)),
    totalVerifiedRevenueKes,
    repeatBuyerCount,
    vipBuyerCount,
    pendingFollowUpCount,
  };
}

export function matchesCustomerSearch(customer: CustomerProfile, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (customer.name.toLowerCase().includes(q)) return true;
  if (customer.email.toLowerCase().includes(q)) return true;
  if (customer.zone.toLowerCase().includes(q)) return true;
  if (customer.phone.toLowerCase().includes(q)) return true;
  if (customer.preferredItems.some((item) => item.toLowerCase().includes(q))) return true;
  if (customer.orders.some((o) => o.merchantReference.toLowerCase().includes(q))) return true;

  const qCanonicalPhone = canonicalizeKenyanPhone(q);
  const qDigits = q.replace(/\D/g, '');
  if (qDigits.length >= 4 && customer.canonicalPhone) {
    if (customer.canonicalPhone.includes(qCanonicalPhone || qDigits)) return true;
  }
  return false;
}
