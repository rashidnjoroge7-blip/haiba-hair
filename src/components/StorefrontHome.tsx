import { useMemo, useState } from 'react';
import { ArrowRight, Heart, Plus, Search } from 'lucide-react';
import { formatKes, getStockLabel } from '../lib/format';
import { HERO_IMAGE_URL, PRODUCT_CATEGORIES } from '../lib/seedData';
import type { Product, StorefrontSettings } from '../lib/types';
import { PaymentBadges } from './PaymentBadges';
import { ProductMedia } from './ProductMedia';

interface StorefrontHomeProps {
  products: Product[];
  settings: StorefrontSettings;
  selectedCategory: string;
  wishlistIds: string[];
  onSelectCategory: (cat: string) => void;
  onViewProduct: (slug: string) => void;
  onAddToCart: (product: Product, qty?: number) => void;
  onToggleWishlist: (product: Product) => void;
  loading: boolean;
}

export function StorefrontHome({
  products,
  settings,
  selectedCategory,
  wishlistIds,
  onSelectCategory,
  onViewProduct,
  onAddToCart,
  onToggleWishlist,
  loading,
}: StorefrontHomeProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => p.published && !p.archived)
      .filter((p) => selectedCategory === 'All' || p.category === selectedCategory)
      .filter((p) => {
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.tags?.some((t) => t.toLowerCase().includes(q))
        );
      });
  }, [products, selectedCategory, searchQuery]);

  if (settings.maintenanceMode) {
    return (
      <main className="max-w-xl mx-auto px-6 py-28 text-center">
        <h1 className="font-display text-3xl text-white mb-3">Private Restock in Progress</h1>
        <p className="text-sm text-zinc-400 leading-relaxed mb-6">
          haibahair.co.ke is updating our signature human hair vault. Reach our concierge directly on WhatsApp at {settings.whatsappPhone} for priority orders.
        </p>
        <PaymentBadges />
      </main>
    );
  }

  return (
    <main>
      {/* Editorial Black & Gold Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10 pb-12">
        <div className="relative rounded-2xl overflow-hidden bg-obsidian-900 border border-gold-500/20 min-h-[450px] sm:min-h-[520px] flex items-end lg:items-center">
          <img
            src={HERO_IMAGE_URL}
            alt="Executive East African woman wearing HaibaHair voluminous jet-black body wave human hair"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09090B]/95 via-[#09090B]/75 to-[#09090B]/10 lg:via-[#09090B]/60" />
          <div className="relative z-10 max-w-xl p-7 sm:p-12 lg:p-14">
            <p className="text-xs font-medium text-gold-300 tracking-wide mb-3">
              haibahair.co.ke · 100% Virgin Human Hair
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-medium text-white leading-[1.06] tracking-tight text-balance">
              Effortless grace, from boardroom to spotlight.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed max-w-md">
              Refined midrange human hair wigs, silky virgin bundles, and seamless HD closures curated for career women, public figures, and high-end buyers across Kenya.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Shop the Collection</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
            <div className="mt-7 pt-5 border-t border-zinc-700/80">
              <PaymentBadges compact />
            </div>
          </div>
        </div>
      </section>

      {/* Catalog Section */}
      <section id="catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-zinc-800">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-white">
              Signature Collection
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Camera-ready midrange human hair · {filteredProducts.length} pieces in stock
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Search input */}
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search wigs, bundles, SKU..."
                className="w-full sm:w-56 pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-700 bg-obsidian-900 text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/40 focus:border-gold-500"
              />
            </div>

            {/* Interactive category filter buttons */}
            <div className="flex items-center gap-1 p-1 bg-obsidian-900 border border-zinc-800 rounded-lg overflow-x-auto">
              {PRODUCT_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => onSelectCategory(category)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === category
                      ? 'bg-gold-500 text-obsidian-950 font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {category}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 pt-10">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="animate-pulse">
                <div className="aspect-[4/3] rounded-xl bg-obsidian-900 border border-zinc-800 mb-4" />
                <div className="h-3 w-24 bg-zinc-800 rounded mb-2" />
                <div className="h-5 w-48 bg-zinc-800 rounded mb-2" />
                <div className="h-4 w-28 bg-zinc-800 rounded" />
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-base font-medium text-white mb-1">No hair units matched your filter</p>
            <p className="text-sm text-zinc-400 mb-5">Try clearing your search or selecting another category.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onSelectCategory('All');
              }}
              className="px-4 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-white hover:border-gold-500 hover:text-gold-300 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-11 pt-10">
            {filteredProducts.map((product) => {
              const stockInfo = getStockLabel(product.stock, product.lowStockThreshold);
              const outOfStock = product.stock <= 0;
              const isSaved = wishlistIds.includes(product.id);

              return (
                <article key={product.id} className="group flex flex-col">
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-obsidian-900 border border-zinc-800 group-hover:border-gold-500/45 mb-4 transition-all duration-200 group-hover:-translate-y-0.5">
                    <button
                      type="button"
                      onClick={() => onViewProduct(product.slug)}
                      aria-label={`View ${product.title}`}
                      className="w-full h-full block text-left cursor-pointer"
                    >
                      <ProductMedia
                        src={product.imageUrl}
                        alt={product.title}
                        visualKey={product.visualKey}
                        category={product.category}
                        className="transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleWishlist(product)}
                      aria-pressed={isSaved}
                      aria-label={
                        isSaved
                          ? `Remove ${product.title} from wishlist`
                          : `Save ${product.title} to wishlist`
                      }
                      className={`absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center border backdrop-blur-sm transition-colors cursor-pointer ${
                        isSaved
                          ? 'bg-obsidian-950/90 border-gold-400/70 text-gold-400'
                          : 'bg-obsidian-950/75 border-zinc-700/80 text-zinc-200 hover:border-gold-400/70 hover:text-gold-300'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isSaved ? 'fill-gold-400' : ''}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 mb-1">
                    <span>
                      {product.category} · {stockInfo.label}
                      {stockInfo.label === 'Low Stock' ? ` (${product.stock} left)` : ''}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">{product.sku}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onViewProduct(product.slug)}
                    className="text-left text-base font-semibold text-white group-hover:text-gold-300 transition-colors cursor-pointer"
                  >
                    {product.title}
                  </button>

                  <div className="mt-auto pt-3 flex items-center justify-between gap-3">
                    <div className="flex items-baseline gap-2">
                      <span className="text-[15px] font-mono tabular-nums font-medium text-gold-300">
                        {formatKes(product.priceKes)}
                      </span>
                      {product.compareAtKes > product.priceKes && (
                        <span className="text-xs font-mono tabular-nums text-zinc-500 line-through">
                          {formatKes(product.compareAtKes)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => onAddToCart(product, 1)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        outOfStock
                          ? 'bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed'
                          : 'bg-white text-obsidian-950 hover:bg-gold-500 cursor-pointer'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>{outOfStock ? 'Sold Out' : 'Add to Bag'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Brand Promise & Delivery Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14">
        <div className="border-t border-zinc-800 pt-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-medium text-white">
              Discreet Delivery Across Kenya
            </h2>
            <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
              Every HaibaHair order arrives in signature matte-black packaging with satin storage care—same day in Mombasa, next day via tracked courier to Nairobi and major towns.
            </p>
          </div>
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5">
            {settings.deliveryZones
              .filter((z) => z.enabled)
              .map((zone) => (
                <div key={zone.id} className="pb-4 border-b border-zinc-800">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-white">{zone.name}</span>
                    <span className="text-xs font-mono tabular-nums text-gold-400 font-medium">
                      {formatKes(zone.feeKes)}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">{zone.eta}</p>
                </div>
              ))}
          </div>
        </div>
      </section>
    </main>
  );
}
