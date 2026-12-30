export const KENYAN_PHONE_REGEX = /^(?:\+254|254|0)[17][0-9]{8}$/;

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SKU_REGEX = /^[A-Z0-9\-_]+$/;

export function formatKes(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `KES ${safe.toLocaleString('en-KE')}`;
}

export function normalizeKenyanPhone(raw: string): string {
  return raw.replace(/[\s\-()]/g, '').trim();
}

export function canonicalizeKenyanPhone(raw: string): string {
  const digits = normalizeKenyanPhone(raw).replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `254${digits.slice(1)}`;
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) {
    return `254${digits}`;
  }
  return digits;
}

export function isValidKenyanPhone(raw: string): boolean {
  return KENYAN_PHONE_REGEX.test(normalizeKenyanPhone(raw));
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

const CATEGORY_SKU_CODES: Record<string, string> = {
  'lace wigs': 'WIG',
  wigs: 'WIG',
  bundles: 'BND',
  bobs: 'BOB',
  closures: 'CLS',
  frontals: 'FRT',
  'hair care': 'CAR',
  extensions: 'EXT',
  ponytails: 'PON',
  accessories: 'ACC',
};

function getCategorySkuCode(category: string): string {
  const normalized = category.trim().toLowerCase();
  if (normalized in CATEGORY_SKU_CODES) {
    return CATEGORY_SKU_CODES[normalized];
  }
  const letters = normalized.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 3);
  return letters || 'GEN';
}

export function generateUniqueSku(category: string, existingSkus: Iterable<string>): string {
  const code = getCategorySkuCode(category);
  const prefix = `HH-${code}-`;
  const used = new Set<string>();
  let maxSeq = 0;

  for (const raw of existingSkus) {
    const upper = raw.trim().toUpperCase();
    if (!upper) continue;
    used.add(upper);
    if (upper.startsWith(prefix)) {
      const suffix = upper.slice(prefix.length);
      if (/^\d+$/.test(suffix)) {
        const parsed = parseInt(suffix, 10);
        if (parsed > maxSeq) maxSeq = parsed;
      }
    }
  }

  let next = maxSeq + 1;
  let candidate = `${prefix}${String(next).padStart(3, '0')}`;
  while (used.has(candidate)) {
    next += 1;
    candidate = `${prefix}${String(next).padStart(3, '0')}`;
  }
  return candidate;
}

const SAFE_LOCAL_IMAGE_RE = /^\/(?:src\/assets\/)?images\/[a-zA-Z0-9_\-]+\.(?:jpg|jpeg|png|webp|avif)$/;

export function isSafeHttpOrAssetUrl(url: string): boolean {
  if (!url) return true;
  if (SAFE_LOCAL_IMAGE_RE.test(url)) return true;
  if (/\s/.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatDateTime(value: unknown): string {
  if (!value) return '—';
  let d: Date;
  if (typeof value === 'object' && value !== null) {
    const obj = value as { toDate?: unknown; seconds?: unknown };
    if (typeof obj.toDate === 'function') {
      try {
        d = (obj.toDate as () => Date)();
      } catch {
        return '—';
      }
    } else if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      d = new Date(obj.seconds * 1000);
    } else {
      return '—';
    }
  } else {
    d = new Date(String(value));
  }
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-KE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getWhatsAppHref(phone: string, message?: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const normalized = digits.startsWith('0') ? `254${digits.slice(1)}` : digits;
  const query = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${normalized}${query}`;
}

export interface WhatsAppOrderItem {
  title: string;
  sku?: string;
  quantity: number;
  unitPriceKes: number;
}

export interface WhatsAppOrderPayload {
  items: WhatsAppOrderItem[];
  deliveryZoneName?: string;
  deliveryFeeKes?: number;
  deliveryAddress?: string;
  customerName?: string;
  customerPhone?: string;
  discountKes?: number;
  promoCode?: string;
}

export function buildWhatsAppOrderMessage({
  items,
  deliveryZoneName,
  deliveryFeeKes = 0,
  deliveryAddress,
  customerName,
  customerPhone,
  discountKes = 0,
  promoCode,
}: WhatsAppOrderPayload): string {
  const subtotal = items.reduce((sum, item) => sum + item.unitPriceKes * item.quantity, 0);
  const safeDiscount = Math.min(subtotal, Math.max(0, Math.round(discountKes || 0)));
  const total = Math.max(0, subtotal - safeDiscount) + Math.max(0, deliveryFeeKes);

  const lines: string[] = [
    'Hello HaibaHair, I would like to place an order:',
    '',
    '*Items*',
  ];

  for (const item of items) {
    const lineTotal = item.unitPriceKes * item.quantity;
    const skuPart = item.sku ? ` (${item.sku})` : '';
    lines.push(
      `• ${item.quantity}x ${item.title}${skuPart} — ${formatKes(item.unitPriceKes)} each = ${formatKes(lineTotal)}`,
    );
  }

  lines.push('');
  lines.push(`Subtotal: ${formatKes(subtotal)}`);

  if (safeDiscount > 0) {
    const codePart = promoCode?.trim() ? ` (${promoCode.trim().toUpperCase()})` : '';
    lines.push(`Promo Discount${codePart}: -${formatKes(safeDiscount)}`);
  }

  if (deliveryZoneName) {
    lines.push(`Delivery (${deliveryZoneName}): ${formatKes(deliveryFeeKes)}`);
  }

  lines.push(`*Total: ${formatKes(total)}*`);
  lines.push('');
  lines.push('*Delivery Details*');

  if (customerName?.trim()) {
    lines.push(`Name: ${customerName.trim()}`);
  }
  if (customerPhone?.trim()) {
    lines.push(`Phone: ${customerPhone.trim()}`);
  }
  lines.push(
    `Address: ${deliveryAddress?.trim() || 'To be confirmed in chat'}`,
  );

  return lines.join('\n');
}

export function getStockLabel(stock: number, threshold: number): {
  label: 'In Stock' | 'Low Stock' | 'Out of Stock';
  tone: 'success' | 'warning' | 'danger';
} {
  if (stock <= 0) {
    return { label: 'Out of Stock', tone: 'danger' };
  }
  if (stock <= threshold) {
    return { label: 'Low Stock', tone: 'warning' };
  }
  return { label: 'In Stock', tone: 'success' };
}
