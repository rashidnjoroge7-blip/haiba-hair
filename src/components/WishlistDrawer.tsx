import { useEffect } from 'react';
import { Heart, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatKes, getStockLabel } from '../lib/format';
import type { Product } from '../lib/types';
import { ProductMedia } from './ProductMedia';

interface WishlistDrawerProps {
  open: boolean;
  products: Product[];
  onClose: () => void;
  onViewProduct: (slug: string) => void;
  onAddToCart: (product: Product, qty?: number) => void;
  onAddAllToCart: () => void;
  onRemove: (productId: string) => void;
  onClearAll: () => void;
}

export function WishlistDrawer({
  open,
  products,
  onClose,
  onViewProduct,
  onAddToCart,
  onAddAllToCart,
  onRemove,
  onClearAll,
}: WishlistDrawerProps) {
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

  const inStockCount = products.filter((p) => p.stock > 0).length;
  const totalValueKes = products.reduce((sum, p) => sum + p.priceKes, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Saved wishlist"
    >
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside className="relative z-10 w-full max-w-md bg-obsidian-950 h-full flex flex-col border-l border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg text-zinc-900 dark:text-white">Saved Favorites</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              {products.length} {products.length === 1 ? 'piece' : 'pieces'} saved on this device
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wishlist"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
          {products.length === 0 ? (
            <div className="py-20 text-center flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-gold-400 mb-4">
                <Heart className="w-5 h-5" />
              </div>
              <p className="text-sm font-medium text-zinc-900 dark:text-white mb-1">No favorites saved yet</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-6 max-w-xs leading-relaxed">
                Tap the heart icon on any wig, bundle, or closure to keep a curated shortlist here.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white hover:border-gold-500 hover:text-gold-300 transition-colors cursor-pointer"
              >
                Explore Collection
              </button>
            </div>
          ) : (
            products.map((product) => {
              const stockInfo = getStockLabel(product.stock, product.lowStockThreshold);
              const outOfStock = product.stock <= 0;

              return (
                <div key={product.id} className="py-4 flex gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewProduct(product.slug);
                    }}
                    className="w-20 h-20 rounded-lg overflow-hidden bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 hover:border-gold-500/50 shrink-0 cursor-pointer"
                    aria-label={`View ${product.title}`}
                  >
                    <ProductMedia
                      src={product.imageUrl}
                      alt={product.title}
                      visualKey={product.visualKey}
                      category={product.category}
                    />
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onViewProduct(product.slug);
                        }}
                        className="text-left text-sm font-medium text-zinc-900 dark:text-white hover:text-gold-300 transition-colors truncate cursor-pointer"
                      >
                        {product.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(product.id)}
                        aria-label={`Remove ${product.title} from wishlist`}
                        className="min-w-[34px] min-h-[34px] -mr-1.5 -mt-1 flex items-center justify-center rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                      {product.category} ·{' '}
                      <span
                        className={
                          outOfStock
                            ? 'text-rose-600 dark:text-rose-400'
                            : stockInfo.label === 'Low Stock'
                            ? 'text-gold-300'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }
                      >
                        {stockInfo.label === 'Low Stock'
                          ? `Low Stock (${product.stock} left)`
                          : stockInfo.label}
                      </span>
                    </p>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-sm font-mono tabular-nums font-medium text-gold-300">
                          {formatKes(product.priceKes)}
                        </span>
                        {product.compareAtKes > product.priceKes && (
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500 line-through">
                            {formatKes(product.compareAtKes)}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => onAddToCart(product, 1)}
                        className={`inline-flex items-center justify-center gap-1 min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          outOfStock
                            ? 'bg-zinc-100 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-600 border border-zinc-200 dark:border-zinc-800 cursor-not-allowed'
                            : 'bg-zinc-900 text-white hover:bg-gold-500 hover:text-[#09090B] dark:bg-white dark:text-[#09090B] dark:hover:bg-gold-500 cursor-pointer'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>{outOfStock ? 'Sold Out' : 'Add'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {products.length > 0 && (
          <div className="px-5 sm:px-6 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-zinc-200 dark:border-zinc-800 bg-obsidian-900 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-600 dark:text-zinc-400">Saved Value</span>
              <span className="text-base font-mono tabular-nums font-semibold text-gold-300">
                {formatKes(totalValueKes)}
              </span>
            </div>

            <button
              type="button"
              disabled={inStockCount === 0}
              onClick={onAddAllToCart}
              className="w-full py-3 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>
                {inStockCount === 0
                  ? 'All Saved Pieces Sold Out'
                  : `Add ${inStockCount} In-Stock ${inStockCount === 1 ? 'Piece' : 'Pieces'} to Bag`}
              </span>
            </button>

            <button
              type="button"
              onClick={onClearAll}
              className="w-full py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-rose-300 transition-colors cursor-pointer"
            >
              Clear Wishlist
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
