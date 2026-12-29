import { canSaveCheckoutPrefs } from './privacy';

export interface SavedCheckoutPrefs {
  fullName: string;
  email: string;
  phone: string;
  deliveryZoneId: string;
  deliveryAddress: string;
}

export interface TrackingHint {
  reference: string;
  phoneLast4: string;
}

const PREFS_KEY = 'haibahair_checkout_prefs_v1';
const TRACKING_HINT_KEY = 'haibahair_last_tracking_hint';
export const PROMO_SESSION_KEY = 'haibahair_promo_code';

export function loadCheckoutPrefs(): Partial<SavedCheckoutPrefs> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<SavedCheckoutPrefs>;
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName.slice(0, 120) : '',
      email: typeof parsed.email === 'string' ? parsed.email.slice(0, 160) : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone.slice(0, 20) : '',
      deliveryZoneId:
        typeof parsed.deliveryZoneId === 'string' ? parsed.deliveryZoneId.slice(0, 64) : '',
      deliveryAddress:
        typeof parsed.deliveryAddress === 'string' ? parsed.deliveryAddress.slice(0, 300) : '',
    };
  } catch {
    return {};
  }
}

export function saveCheckoutPrefs(partial: Partial<SavedCheckoutPrefs>): void {
  if (!canSaveCheckoutPrefs()) {
    clearSavedCheckoutPrefs();
    return;
  }
  try {
    const existing = loadCheckoutPrefs();
    const next: SavedCheckoutPrefs = {
      fullName: (partial.fullName ?? existing.fullName ?? '').trim().slice(0, 120),
      email: (partial.email ?? existing.email ?? '').trim().slice(0, 160),
      phone: (partial.phone ?? existing.phone ?? '').trim().slice(0, 20),
      deliveryZoneId: (partial.deliveryZoneId ?? existing.deliveryZoneId ?? '').trim().slice(0, 64),
      deliveryAddress: (partial.deliveryAddress ?? existing.deliveryAddress ?? '')
        .trim()
        .slice(0, 300),
    };
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function clearSavedCheckoutPrefs(): void {
  try {
    localStorage.removeItem(PREFS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveTrackingHint(reference: string, phone: string): void {
  try {
    const digits = phone.replace(/\D/g, '').slice(-4);
    const cleanRef = reference.trim().toUpperCase();
    if (cleanRef && digits.length === 4) {
      const payload: TrackingHint = { reference: cleanRef, phoneLast4: digits };
      sessionStorage.setItem(TRACKING_HINT_KEY, JSON.stringify(payload));
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadTrackingHint(): TrackingHint | null {
  try {
    const raw = sessionStorage.getItem(TRACKING_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrackingHint>;
    if (
      typeof parsed.reference === 'string' &&
      typeof parsed.phoneLast4 === 'string' &&
      parsed.reference.length >= 4 &&
      /^\d{4}$/.test(parsed.phoneLast4)
    ) {
      return { reference: parsed.reference, phoneLast4: parsed.phoneLast4 };
    }
    return null;
  } catch {
    return null;
  }
}

export function getSavedPromoCode(): string {
  try {
    return (sessionStorage.getItem(PROMO_SESSION_KEY) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function savePromoCodeSession(code: string): void {
  try {
    const clean = code.trim().toUpperCase();
    if (clean) {
      sessionStorage.setItem(PROMO_SESSION_KEY, clean);
    } else {
      sessionStorage.removeItem(PROMO_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

/** Dynamic Mombasa / East Africa Time (UTC+3) same-day dispatch indicator */
export function getMombasaDispatchEta(now = new Date()): {
  isSameDay: boolean;
  label: string;
} {
  const utcHour = now.getUTCHours();
  const eatHour = (utcHour + 3) % 24;
  if (eatHour < 16) {
    return {
      isSameDay: true,
      label: 'Order before 4 PM for same-day Mombasa Island & Nyali delivery',
    };
  }
  return {
    isSameDay: false,
    label: 'Next-morning Mombasa dispatch · Next-day Kenya courier',
  };
}
