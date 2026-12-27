export type PromoDiscountType = 'PERCENT' | 'FIXED';

export interface PromoCodeRecord {
  code: string;
  discountType: PromoDiscountType;
  value: number;
  minOrderKes: number;
  maxUses: number;
  usedCount: number;
  /** ISO date string or empty string when no expiry is set */
  expiresAt: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PromoEvaluationResult {
  valid: boolean;
  code: string;
  discountKes: number;
  label: string;
  reason?: string;
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9\-_]/g, '').slice(0, 32);
}

export function evaluatePromoCode(
  promo: PromoCodeRecord | null | undefined,
  subtotalKes: number,
  nowMs = Date.now(),
): PromoEvaluationResult {
  const safeSubtotal = Math.max(0, Math.round(Number(subtotalKes) || 0));
  if (!promo) {
    return {
      valid: false,
      code: '',
      discountKes: 0,
      label: '',
      reason: 'Promo code not found.',
    };
  }
  const code = normalizePromoCode(promo.code);
  if (!promo.active) {
    return {
      valid: false,
      code,
      discountKes: 0,
      label: '',
      reason: `Promo code ${code} is currently inactive.`,
    };
  }
  if (promo.expiresAt) {
    const expiryMs = Date.parse(promo.expiresAt);
    if (Number.isFinite(expiryMs) && nowMs > expiryMs) {
      return {
        valid: false,
        code,
        discountKes: 0,
        label: '',
        reason: `Promo code ${code} has expired.`,
      };
    }
  }
  if (promo.maxUses > 0 && promo.usedCount >= promo.maxUses) {
    return {
      valid: false,
      code,
      discountKes: 0,
      label: '',
      reason: `Promo code ${code} has reached its usage limit.`,
    };
  }
  if (promo.minOrderKes > 0 && safeSubtotal < promo.minOrderKes) {
    return {
      valid: false,
      code,
      discountKes: 0,
      label: '',
      reason: `Minimum order of KES ${promo.minOrderKes.toLocaleString('en-KE')} required for ${code}.`,
    };
  }

  let discountKes = 0;
  let label = '';
  if (promo.discountType === 'PERCENT') {
    const pct = Math.min(100, Math.max(0, Number(promo.value) || 0));
    discountKes = Math.round((safeSubtotal * pct) / 100);
    label = `${pct}% off`;
  } else {
    const fixed = Math.max(0, Math.round(Number(promo.value) || 0));
    discountKes = fixed;
    label = `KES ${fixed.toLocaleString('en-KE')} off`;
  }

  // Never discount more than the subtotal
  discountKes = Math.min(safeSubtotal, Math.max(0, discountKes));
  if (discountKes <= 0) {
    return {
      valid: false,
      code,
      discountKes: 0,
      label: '',
      reason: `Promo code ${code} does not apply to this order total.`,
    };
  }

  return {
    valid: true,
    code,
    discountKes,
    label,
  };
}
