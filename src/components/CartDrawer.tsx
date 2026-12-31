import { useEffect, useMemo, useState } from 'react';
import { Clock, Minus, Plus, Tag, Trash2, X } from 'lucide-react';
import { validatePromoCodeApi } from '../lib/adminApi';
import {
  getMombasaDispatchEta,
  getSavedPromoCode,
  loadCheckoutPrefs,
  saveCheckoutPrefs,
  savePromoCodeSession,
} from '../lib/checkoutPrefs';
import { formatKes } from '../lib/format';
import { getVariantStock } from '../lib/variants';
import type { CartItem, StorefrontSettings } from '../lib/types';
import { ProductMedia } from './ProductMedia';
import { PaymentBadges } from './PaymentBadges';
import { WhatsAppCheckoutPanel } from './WhatsAppCheckoutPanel';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  settings: StorefrontSettings;
  onClose: () => void;
  onUpdateQty: (productId: string, qty: number) => void;
  onRemove: (productId: string) => void;
  onViewCartPage: () => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  settings,
  onClose,
  onUpdateQty,
  onRemove,
  onViewCartPage,
  onCheckout,
}: CartDrawerProps) {
  const enabledZones = useMemo(
    () => settings.deliveryZones.filter((z) => z.enabled),
    [settings.deliveryZones],
  );
  const etaInfo = useMemo(() => getMombasaDispatchEta(), []);

  const [zoneId, setZoneId] = useState(() => {
    const saved = loadCheckoutPrefs().deliveryZoneId;
    if (saved && enabledZones.some((z) => z.id === saved)) return saved;
    return enabledZones[0]?.id || '';
  });
  const [promoInput, setPromoInput] = useState(() => getSavedPromoCode());
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discountKes: number } | null>(null);
  const [promoMsg, setPromoMsg] = useState('');
  const [checkingPromo, setCheckingPromo] = useState(false);

  useEffect(() => {
    if (!enabledZones.some((z) => z.id === zoneId) && enabledZones[0]?.id) {
      setZoneId(enabledZones[0].id);
    }
  }, [enabledZones, zoneId]);

  const subtotal = items.reduce(
    (sum, item) => sum + (item.unitPriceKes ?? item.product.priceKes) * item.quantity,
    0,
  );

  // Sync promo code automatically when drawer opens with a saved code (e.g. from /?promo=CODE link)
  useEffect(() => {
    if (!open || items.length === 0) return;
    const savedCode = getSavedPromoCode();
    if (!savedCode) {
      setAppliedPromo(null);
      setPromoInput('');
      setPromoMsg('');
      return;
    }
    setPromoInput(savedCode);
    let active = true;
    validatePromoCodeApi(savedCode, subtotal)
      .then((res) => {
        if (!active) return;
        if (res.valid && res.discountKes > 0) {
          setAppliedPromo({ code: res.code, discountKes: res.discountKes });
          setPromoMsg(`Applied ${res.code} (-${formatKes(res.discountKes)})`);
        } else {
          const msg = res.message || res.reason || '';
          setAppliedPromo(null);
          setPromoMsg(msg);
          if (/not found|expired|inactive|usage limit/i.test(msg)) {
            savePromoCodeSession('');
          }
        }
      })
      .catch(() => {
        // Keep silent if offline
      });
    return () => {
      active = false;
    };
  }, [open, subtotal, items.length]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const selectedZone = enabledZones.find((z) => z.id === zoneId) || enabledZones[0];
  const deliveryFeeKes = selectedZone?.feeKes ?? 0;
  const discountKes = appliedPromo ? Math.min(subtotal, appliedPromo.discountKes) : 0;
  const estimatedTotal = Math.max(0, subtotal - discountKes) + deliveryFeeKes;

  const handleApplyPromo = async () => {
    const clean = promoInput.trim().toUpperCase();
    if (!clean) return;
    setCheckingPromo(true);
    setPromoMsg('');
    try {
      const res = await validatePromoCodeApi(clean, subtotal);
      if (res.valid && res.discountKes > 0) {
        setAppliedPromo({ code: res.code, discountKes: res.discountKes });
        savePromoCodeSession(res.code);
        setPromoMsg(`Applied ${res.code} (-${formatKes(res.discountKes)})`);
      } else {
        setAppliedPromo(null);
        setPromoMsg(res.message || 'Promo code is not valid for this bag.');
      }
    } catch {
      setPromoMsg('Could not verify promo code right now.');
    } finally {
      setCheckingPromo(false);
    }
  };

  const handleClearPromo = () => {
    setAppliedPromo(null);
    setPromoInput('');
    setPromoMsg('');
    savePromoCodeSession('');
  };

  const qtyByProduct = new Map<string, number>();
  const qtyBySku = new Map<string, number>();
  for (const item of items) {
    qtyByProduct.set(item.product.id, (qtyByProduct.get(item.product.id) || 0) + item.quantity);
    const skuKey = `${item.product.id}::${(item.sku ?? item.product.sku).toUpperCase()}`;
    qtyBySku.set(skuKey, (qtyBySku.get(skuKey) || 0) + item.quantity);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping bag">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside className="relative z-10 w-full max-w-md bg-obsidian-950 h-full flex flex-col border-l border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg text-zinc-900 dark:text-white">Your Bag</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              {items.reduce((acc, i) => acc + i.quantity, 0)} items · Discreet HaibaHair dispatch
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-2 bg-gold-500/10 border-b border-gold-500/20 flex items-center gap-2 text-[11px] text-gold-200">
          <Clock className="w-3.5 h-3.5 text-gold-400 shrink-0" />
          <span>{etaInfo.label}</span>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
          {items.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-sm font-medium text-zinc-900 dark:text-white mb-1">Your bag is empty</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-6">
                Explore lace wigs, silky virgin bundles, and power bobs.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white hover:border-gold-500 hover:text-gold-300 transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          ) : (
            items.map(({ cartKey, product, quantity, variantLabel, unitPriceKes, sku }) => {
              const unitPrice = unitPriceKes ?? product.priceKes;
              const displaySku = (sku ?? product.sku).toUpperCase();
              const hasVariantMap =
                Boolean(product.variantStock) &&
                Object.prototype.hasOwnProperty.call(product.variantStock, displaySku);
              const maxAllowed = hasVariantMap
                ? getVariantStock(product, displaySku)
                : product.stock;
              const currentUsed = hasVariantMap
                ? qtyBySku.get(`${product.id}::${displaySku}`) || quantity
                : qtyByProduct.get(product.id) || quantity;
              const canIncrement = currentUsed < maxAllowed;

              return (
                <div key={cartKey} className="py-4 flex gap-4">
                  <div className="w-20 h-20 rounded-lg overflow-hidden bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 shrink-0">
                    <ProductMedia
                      src={product.imageUrl}
                      alt={product.title}
                      visualKey={product.visualKey}
                      category={product.category}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">{product.title}</p>
                      <button
                        type="button"
                        onClick={() => onRemove(cartKey)}
                        aria-label={`Remove ${product.title}`}
                        className="min-w-[34px] min-h-[34px] -mr-1.5 -mt-1 flex items-center justify-center rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                      {variantLabel ? `${variantLabel} · ` : `${product.category} · `}
                      <span className="font-mono text-zinc-500">{displaySku}</span>
                    </p>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center border border-zinc-300 dark:border-zinc-700 rounded-md bg-obsidian-900">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(cartKey, quantity - 1)}
                          aria-label="Decrease quantity"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 rounded-l-md cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 text-xs font-mono tabular-nums text-zinc-900 dark:text-white">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(cartKey, quantity + 1)}
                          disabled={!canIncrement}
                          aria-label="Increase quantity"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 rounded-r-md disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-mono tabular-nums font-medium text-gold-300">
                        {formatKes(unitPrice * quantity)}
                      </span>
                    </div>
                    {(!canIncrement || maxAllowed <= product.lowStockThreshold) && (
                      <p className="mt-1.5 text-[11px] text-gold-300">
                        {!canIncrement
                          ? `Max available in bag (${maxAllowed} in stock)`
                          : `Only ${maxAllowed} left in stock`}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="px-5 sm:px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-zinc-200 dark:border-zinc-800 bg-obsidian-900 space-y-3">
            {enabledZones.length > 0 && (
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="drawer-zone" className="text-[11px] text-zinc-600 dark:text-zinc-400 shrink-0">
                  Delivery zone
                </label>
                <select
                  id="drawer-zone"
                  value={selectedZone?.id || ''}
                  onChange={(e) => {
                    setZoneId(e.target.value);
                    saveCheckoutPrefs({ deliveryZoneId: e.target.value });
                  }}
                  className="max-w-[68%] px-2.5 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-[11px] text-zinc-900 dark:text-white focus:outline-none focus:border-gold-500"
                >
                  {enabledZones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name} ({formatKes(zone.feeKes)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Tag className="w-3 h-3 text-gold-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleApplyPromo();
                      }
                    }}
                    placeholder="Promo code"
                    className="w-full pl-7 pr-2 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-[11px] font-mono uppercase text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
                  />
                </div>
                {appliedPromo ? (
                  <button
                    type="button"
                    onClick={handleClearPromo}
                    aria-label="Remove promo code"
                    className="px-2.5 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-[11px] text-zinc-700 dark:text-zinc-300 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={checkingPromo || !promoInput.trim()}
                    onClick={() => void handleApplyPromo()}
                    className="px-3 py-1.5 rounded-md border border-gold-500/50 bg-gold-500/10 text-[11px] font-semibold text-gold-300 hover:bg-gold-500/20 disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    {checkingPromo ? '...' : 'Apply'}
                  </button>
                )}
              </div>
              {promoMsg && (
                <p className={`text-[10px] ${appliedPromo ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                  {promoMsg}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1 text-xs">
              <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-white">{formatKes(subtotal)}</span>
              </div>
              {discountKes > 0 && (
                <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300">
                  <span>Promo ({appliedPromo?.code})</span>
                  <span className="font-mono tabular-nums">-{formatKes(discountKes)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
                <span>Est. Delivery</span>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-white">{formatKes(deliveryFeeKes)}</span>
              </div>
              <div className="flex items-center justify-between pt-1 text-sm font-semibold text-zinc-900 dark:text-white">
                <span>Est. Total</span>
                <span className="font-mono tabular-nums text-gold-300">
                  {formatKes(estimatedTotal)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={onCheckout}
                className="w-full py-3 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
              >
                Proceed to Checkout
              </button>
              <WhatsAppCheckoutPanel
                compact
                settings={settings}
                preferredZoneId={selectedZone?.id}
                promoCode={appliedPromo?.code}
                discountKes={discountKes}
                items={items.map(({ product, quantity, variantLabel, unitPriceKes, sku }) => ({
                  title: variantLabel ? `${product.title} (${variantLabel})` : product.title,
                  sku: sku ?? product.sku,
                  quantity,
                  unitPriceKes: unitPriceKes ?? product.priceKes,
                }))}
              />
              <button
                type="button"
                onClick={onViewCartPage}
                className="w-full py-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                Open Full Cart Page
              </button>
            </div>
            <PaymentBadges compact />
          </div>
        )}
      </aside>
    </div>
  );
}
