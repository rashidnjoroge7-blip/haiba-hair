import { Minus, Plus, Trash2, X } from 'lucide-react';
import { formatKes } from '../lib/format';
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
  if (!open) return null;

  const subtotal = items.reduce(
    (sum, item) => sum + (item.unitPriceKes ?? item.product.priceKes) * item.quantity,
    0,
  );

  const qtyByProduct = new Map<string, number>();
  for (const item of items) {
    qtyByProduct.set(item.product.id, (qtyByProduct.get(item.product.id) || 0) + item.quantity);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping bag">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside className="relative z-10 w-full max-w-md bg-obsidian-950 h-full flex flex-col border-l border-zinc-800 shadow-2xl">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg text-white">Your Bag</h2>
            <p className="text-xs text-zinc-400">
              {items.reduce((acc, i) => acc + i.quantity, 0)} items · Discreet HaibaHair dispatch
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-zinc-800/80">
          {items.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-sm font-medium text-white mb-1">Your bag is empty</p>
              <p className="text-xs text-zinc-400 mb-6">
                Explore lace wigs, silky virgin bundles, and power bobs.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-white hover:border-gold-500 hover:text-gold-300 transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          ) : (
            items.map(({ cartKey, product, quantity, variantLabel, unitPriceKes, sku }) => {
              const unitPrice = unitPriceKes ?? product.priceKes;
              const displaySku = sku ?? product.sku;
              const totalForProduct = qtyByProduct.get(product.id) || quantity;
              const canIncrement = totalForProduct < product.stock;

              return (
                <div key={cartKey} className="py-4 flex gap-4">
                  <div className="w-20 h-20 rounded-lg overflow-hidden bg-obsidian-900 border border-zinc-800 shrink-0">
                    <ProductMedia
                      src={product.imageUrl}
                      alt={product.title}
                      visualKey={product.visualKey}
                      category={product.category}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-white truncate">{product.title}</p>
                      <button
                        type="button"
                        onClick={() => onRemove(cartKey)}
                        aria-label={`Remove ${product.title}`}
                        className="text-zinc-500 hover:text-rose-400 transition-colors p-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {variantLabel ? `${variantLabel} · ` : `${product.category} · `}
                      <span className="font-mono text-zinc-500">{displaySku}</span>
                    </p>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center border border-zinc-700 rounded-md bg-obsidian-900">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(cartKey, quantity - 1)}
                          aria-label="Decrease quantity"
                          className="p-1.5 text-zinc-300 hover:text-white cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 text-xs font-mono tabular-nums text-white">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(cartKey, quantity + 1)}
                          disabled={!canIncrement}
                          aria-label="Increase quantity"
                          className="p-1.5 text-zinc-300 hover:text-white disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-mono tabular-nums font-medium text-gold-300">
                        {formatKes(unitPrice * quantity)}
                      </span>
                    </div>
                    {(!canIncrement || product.stock <= product.lowStockThreshold) && (
                      <p className="mt-1.5 text-[11px] text-gold-300">
                        {!canIncrement
                          ? `Max available in bag (${product.stock} in stock)`
                          : `Only ${product.stock} left in stock`}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="px-6 py-5 border-t border-zinc-800 bg-obsidian-900 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-zinc-400">Subtotal</span>
              <span className="text-base font-mono tabular-nums font-semibold text-gold-300">
                {formatKes(subtotal)}
              </span>
            </div>
            <p className="text-xs text-zinc-500">
              Delivery fee calculated at checkout (Mombasa same-day &amp; Nairobi/Kenya courier).
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={onCheckout}
                className="w-full py-3 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
              >
                Proceed to Checkout
              </button>
              <button
                type="button"
                onClick={onViewCartPage}
                className="w-full py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-white text-xs font-medium hover:border-gold-500/60 transition-colors cursor-pointer"
              >
                Open Full Cart Page
              </button>
              <WhatsAppCheckoutPanel
                compact
                settings={settings}
                items={items.map(({ product, quantity, variantLabel, unitPriceKes, sku }) => ({
                  title: variantLabel ? `${product.title} (${variantLabel})` : product.title,
                  sku: sku ?? product.sku,
                  quantity,
                  unitPriceKes: unitPriceKes ?? product.priceKes,
                }))}
              />
            </div>
            <PaymentBadges compact />
          </div>
        )}
      </aside>
    </div>
  );
}
