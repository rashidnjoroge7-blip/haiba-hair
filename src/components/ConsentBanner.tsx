import { useEffect, useState } from 'react';
import { ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import {
  hasRecordedConsent,
  loadPrivacyConsent,
  OPEN_PRIVACY_PREFS_EVENT,
  savePrivacyConsent,
} from '../lib/privacy';

interface ConsentBannerProps {
  onOpenPrivacyPolicy: () => void;
  avoidBottomBar?: boolean;
}

export function ConsentBanner({ onOpenPrivacyPolicy, avoidBottomBar = false }: ConsentBannerProps) {
  const [bannerVisible, setBannerVisible] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [checkoutPrefs, setCheckoutPrefs] = useState(true);
  const [wishlist, setWishlist] = useState(true);

  useEffect(() => {
    const existing = loadPrivacyConsent();
    if (existing) {
      setCheckoutPrefs(existing.checkoutPrefs);
      setWishlist(existing.wishlist);
    }
    if (!hasRecordedConsent()) {
      setBannerVisible(true);
    }

    const handleOpen = () => {
      const latest = loadPrivacyConsent();
      setCheckoutPrefs(latest ? latest.checkoutPrefs : true);
      setWishlist(latest ? latest.wishlist : true);
      setModalOpen(true);
    };

    window.addEventListener(OPEN_PRIVACY_PREFS_EVENT, handleOpen);
    return () => {
      window.removeEventListener(OPEN_PRIVACY_PREFS_EVENT, handleOpen);
    };
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen]);

  const applyChoice = (nextCheckoutPrefs: boolean, nextWishlist: boolean) => {
    savePrivacyConsent({ checkoutPrefs: nextCheckoutPrefs, wishlist: nextWishlist });
    setCheckoutPrefs(nextCheckoutPrefs);
    setWishlist(nextWishlist);
    setBannerVisible(false);
    setModalOpen(false);
  };

  if (!bannerVisible && !modalOpen) {
    return null;
  }

  return (
    <>
      {bannerVisible && !modalOpen && (
        <div
          role="region"
          aria-label="Privacy and storage preferences"
          className={`fixed left-4 right-4 sm:left-6 sm:right-6 lg:left-auto lg:right-6 lg:max-w-lg z-40 rounded-xl border border-zinc-300/90 dark:border-zinc-700/90 bg-obsidian-900/95 backdrop-blur-md shadow-2xl p-4 sm:p-5 ${
            avoidBottomBar
              ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6'
              : 'bottom-[max(1rem,env(safe-area-inset-bottom))] lg:bottom-6'
          }`}
        >
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-gold-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">Your Privacy Choices</p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                  We use essential storage to keep your bag working. Optional storage saves your checkout details and wishlist on this device. No ad trackers are used.{' '}
                  <button
                    type="button"
                    onClick={onOpenPrivacyPolicy}
                    className="text-gold-300 hover:text-gold-200 underline underline-offset-2 cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyChoice(true, true)}
                  className="px-3.5 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
                >
                  Accept All
                </button>
                <button
                  type="button"
                  onClick={() => applyChoice(false, false)}
                  className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-800 dark:text-zinc-200 text-xs font-medium hover:border-zinc-500 transition-colors cursor-pointer"
                >
                  Essential Only
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-gold-300 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Manage</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-prefs-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-gold-400 shrink-0" />
                <h2 id="privacy-prefs-title" className="text-base font-semibold text-zinc-900 dark:text-white">
                  Privacy Preferences
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close privacy preferences"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Control what HaibaHair stores locally on your browser under Kenya&apos;s Data Protection Act (KDPA, 2019). Disabling an optional category immediately removes its saved data from this device.
              </p>

              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-3.5 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">Essential Storage</p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Required for your shopping bag, active promo code, and security session.
                  </p>
                </div>
                <span className="text-[11px] font-medium text-gold-300 shrink-0 pt-0.5">
                  Always On
                </span>
              </div>

              <label className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-3.5 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">Saved Checkout Details</p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Remembers your name, phone, email, and Mombasa delivery zone for faster reordering.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={checkoutPrefs}
                  onChange={(e) => setCheckoutPrefs(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded accent-[#C8A24A] shrink-0 cursor-pointer"
                />
              </label>

              <label className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-3.5 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">Saved Wishlist</p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Keeps your favorited units and bundles saved between visits on this browser.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={wishlist}
                  onChange={(e) => setWishlist(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded accent-[#C8A24A] shrink-0 cursor-pointer"
                />
              </label>
            </div>

            <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-obsidian-950/60">
              <button
                type="button"
                onClick={() => applyChoice(false, false)}
                className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                Essential Only
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyChoice(checkoutPrefs, wishlist)}
                  className="px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 cursor-pointer"
                >
                  Save Preferences
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
