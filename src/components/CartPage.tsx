import { ArrowLeft, Minus, Plus, Trash2 } from 'lucide-react';
import { formatKes } from '../lib/format';
import type { CartItem, StorefrontSettings } from '../lib/types';
import { PaymentBadges } from './PaymentBadges';
import { ProductMedia } from './ProductMedia';
import { WhatsAppCheckoutPanel } from './WhatsAppCheckoutPanel';

interface CartPageProps {
  items: CartItem[];
  settings: StorefrontSettings;
  onUpdateQty: (productId: string, qty: number) => void;
  onRemove: (productId: string) => void;
  onContinueShopping: () => void;
  onCheckout: () => void;
}

export function CartPage({
  items,
  settings,
  onUpdateQty,
  onRemove,
  onContinueShopping,
  onCheckout,
}: CartPageProps) {
  const subtotal = items.reduce(
    (sum, i) => sum + (i.unitPriceKes ?? i.product.priceKes) * i.quantity,
    0,
  );
  const lowestFee = Math.min(...settings.deliveryZones.filter((z) => z.enabled).map((z) => z.feeKes), 200);
  const qtyByProduct = new Map<string, number>();
  for (const item of items) {
    qtyByProduct.set(item.product.id, (qtyByProduct.get(item.product.id) || 0) + item.quantity);
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <button
        type="button"
        onClick={onContinueShopping}
        className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-gold-300 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Continue Shopping</span>
      </button>

      <h1 className="font-display text-3xl font-medium text-white mb-8">Shopping Bag</h1>

      {items.length === 0 ? (
        <div className="border border-zinc-800 rounded-xl p-12 text-center bg-obsidian-900">
          <p className="text-base font-medium text-white mb-2">Your shopping bag is empty</p>
          <p className="text-sm text-zinc-400 mb-6">Add hair units, bundles, or closures from the HaibaHair collection.</p>
          <button
            type="button"
            onClick={onContinueShopping}
            className="px-5 py-2.5 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 cursor-pointer"
          >
            Browse Collection
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-8 divide-y divide-zinc-800 border-t border-b border-zinc-800">
            {items.map(({ cartKey, product, quantity, variantLabel, unitPriceKes, sku }) => {
              const unitPrice = unitPriceKes ?? product.priceKes;
              const displaySku = sku ?? product.sku;
              const totalForProduct = qtyByProduct.get(product.id) || quantity;
              const canIncrement = totalForProduct < product.stock;

              return (
                <div key={cartKey} className="py-6 flex gap-5">
                  <div className="w-24 h-24 sm:w-28 sm:h-24 rounded-lg overflow-hidden bg-obsidian-900 border border-zinc-800 shrink-0">
                    <ProductMedia
                      src={product.imageUrl}
                      alt={product.title}
                      visualKey={product.visualKey}
                      category={product.category}
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 className="text-sm sm:text-base font-semibold text-white">{product.title}</h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {variantLabel ? `${variantLabel} · ` : `${product.category} · `}
                          <span className="font-mono text-zinc-500">{displaySku}</span> · {formatKes(unitPrice)} each
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(cartKey)}
                        aria-label={`Remove ${product.title}`}
                        className="text-zinc-500 hover:text-rose-400 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-4 flex items-center justify-between">
                      <div className="inline-flex items-center border border-zinc-700 rounded-md bg-obsidian-900">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(cartKey, quantity - 1)}
                          className="p-2 text-zinc-300 hover:text-white cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-xs font-mono tabular-nums text-white">{quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(cartKey, quantity + 1)}
                          disabled={!canIncrement}
                          className="p-2 text-zinc-300 hover:text-white disabled:opacity-40 cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-mono tabular-nums font-semibold text-gold-300">
                        {formatKes(unitPrice * quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-4 bg-obsidian-900 border border-zinc-800 rounded-xl p-6 space-y-5">
            <h2 className="text-base font-semibold text-white">Order Summary</h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-zinc-400">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-white">{formatKes(subtotal)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Delivery</span>
                <span className="font-mono tabular-nums text-zinc-300">From {formatKes(lowestFee)}</span>
              </div>
              <div className="pt-3 border-t border-zinc-800 flex justify-between font-semibold text-white">
                <span>Estimated Total</span>
                <span className="font-mono tabular-nums text-gold-300">{formatKes(subtotal + lowestFee)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCheckout}
              className="w-full py-3 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
            >
              Proceed to Checkout
            </button>

            <WhatsAppCheckoutPanel
              settings={settings}
              items={items.map(({ product, quantity, variantLabel, unitPriceKes, sku }) => ({
                title: variantLabel ? `${product.title} (${variantLabel})` : product.title,
                sku: sku ?? product.sku,
                quantity,
                unitPriceKes: unitPriceKes ?? product.priceKes,
              }))}
            />

            <PaymentBadges compact />
          </div>
        </div>
      )}
    </main>
  );
}
