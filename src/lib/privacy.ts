export interface PrivacyConsentPrefs {
  version: 1;
  essential: true;
  checkoutPrefs: boolean;
  wishlist: boolean;
  updatedAt: string;
}

export const PRIVACY_CONSENT_KEY = 'haibahair_privacy_consent_v1';
export const OPEN_PRIVACY_PREFS_EVENT = 'haibahair:open-privacy-prefs';
export const PRIVACY_CONSENT_CHANGED_EVENT = 'haibahair:privacy-consent-changed';

export const DEFAULT_PRIVACY_PREFS: PrivacyConsentPrefs = {
  version: 1,
  essential: true,
  checkoutPrefs: true,
  wishlist: true,
  updatedAt: '',
};

export function loadPrivacyConsent(): PrivacyConsentPrefs | null {
  try {
    const raw = localStorage.getItem(PRIVACY_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PrivacyConsentPrefs>;
    if (parsed.version !== 1) return null;
    return {
      version: 1,
      essential: true,
      checkoutPrefs: Boolean(parsed.checkoutPrefs),
      wishlist: Boolean(parsed.wishlist),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

export function hasRecordedConsent(): boolean {
  return loadPrivacyConsent() !== null;
}

export function savePrivacyConsent(input: {
  checkoutPrefs: boolean;
  wishlist: boolean;
}): PrivacyConsentPrefs {
  const next: PrivacyConsentPrefs = {
    version: 1,
    essential: true,
    checkoutPrefs: Boolean(input.checkoutPrefs),
    wishlist: Boolean(input.wishlist),
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(PRIVACY_CONSENT_KEY, JSON.stringify(next));
    if (!next.checkoutPrefs) {
      localStorage.removeItem('haibahair_checkout_prefs_v1');
    }
    if (!next.wishlist) {
      localStorage.removeItem('haibahair_wishlist_v1');
    }
    window.dispatchEvent(new CustomEvent<PrivacyConsentPrefs>(PRIVACY_CONSENT_CHANGED_EVENT, { detail: next }));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
  return next;
}

/**
 * Before a visitor explicitly opts out, existing optional local preferences stay enabled
 * so first-time checkout convenience works; once explicitly set to false, storage is blocked
 * and previously saved data is cleared.
 */
export function canSaveCheckoutPrefs(): boolean {
  const prefs = loadPrivacyConsent();
  return prefs ? prefs.checkoutPrefs : true;
}

export function canSaveWishlist(): boolean {
  const prefs = loadPrivacyConsent();
  return prefs ? prefs.wishlist : true;
}

export function openPrivacyPreferences(): void {
  try {
    window.dispatchEvent(new Event(OPEN_PRIVACY_PREFS_EVENT));
  } catch {
    // Ignore non-browser environments
  }
}
