import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Heart, Plus, Search, X } from 'lucide-react';
import { formatKes, getStockLabel } from '../lib/format';
import { HERO_IMAGE_URL, PRODUCT_CATEGORIES } from '../lib/seedData';
import type { Product, StorefrontSettings } from '../lib/types';
import {
  appendAttributesToVariant,
  getDefaultVariantSelection,
  getProductVariantConfig,
  getVariantStock,
  resolveSelectedVariant,
  type SelectedVariant,
} from '../lib/variants';
import { PaymentBadges } from './PaymentBadges';
import { ProductMedia } from './ProductMedia';

interface StorefrontHomeProps {
  products: Product[];
  settings: StorefrontSettings;
  selectedCategory: string;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  wishlistIds: string[];
  onSelectCategory: (cat: string) => void;
  onViewProduct: (slug: string) => void;
  onAddToCart: (product: Product, qty?: number, variant?: SelectedVariant) => void;
  onToggleWishlist: (product: Product) => void;
  getProductQtyInCart?: (productId: string) => number;
  getSkuQtyInCart?: (productId: string, sku: string) => number;
  loading: boolean;
}

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'newest';

export function StorefrontHome({
  products,
  settings,
  selectedCategory,
  searchQuery: externalSearch,
  onSearchChange,
  wishlistIds,
  onSelectCategory,
  onViewProduct,
  onAddToCart,
  onToggleWishlist,
  getProductQtyInCart,
  getSkuQtyInCart,
  loading,
}: StorefrontHomeProps) {
  const [internalSearch, setInternalSearch] = useState('');
  const searchQuery = externalSearch !== undefined ? externalSearch : internalSearch;
  const setSearchQuery = onSearchChange || setInternalSearch;
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedTexture, setSelectedTexture] = useState('All');
  const [quickPickProduct, setQuickPickProduct] = useState<Product | null>(null);
  const [qpPrimaryId, setQpPrimaryId] = useState('');
  const [qpSecondaryId, setQpSecondaryId] = useState('');
  const [qpColor, setQpColor] = useState('');
  const [qpDensity, setQpDensity] = useState('');

  useEffect(() => {
    if (!quickPickProduct) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuickPickProduct(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [quickPickProduct]);

  const handleCardAddClick = (product: Product) => {
    const config = getProductVariantConfig(product);
    const hasMultiOptions =
      Boolean(config && config.primaryOptions.length > 1) ||
      Boolean(config?.secondaryOptions && config.secondaryOptions.length > 1) ||
      (product.colors?.length ?? 0) > 1 ||
      (product.densities?.length ?? 0) > 1;
    if (!hasMultiOptions) {
      onAddToCart(product, 1);
      return;
    }
    const defaults = getDefaultVariantSelection(config);
    setQpPrimaryId(defaults.primaryId);
    setQpSecondaryId(defaults.secondaryId);
    setQpColor(product.colors?.[0] || '');
    setQpDensity(product.densities?.[0] || '');
    setQuickPickProduct(product);
  };

  const quickPickConfig = useMemo(
    () => (quickPickProduct ? getProductVariantConfig(quickPickProduct) : null),
    [quickPickProduct],
  );
  const quickPickResolved = useMemo(() => {
    if (!quickPickProduct) return null;
    const base = resolveSelectedVariant(
      quickPickProduct,
      quickPickConfig,
      qpPrimaryId,
      qpSecondaryId,
    );
    const selected = appendAttributesToVariant(
      quickPickProduct,
      base,
      qpColor,
      qpDensity,
      quickPickProduct.colors,
      quickPickProduct.densities,
    );
    const upperSku = selected.sku.toUpperCase();
    const hasMap =
      Boolean(quickPickProduct.variantStock) &&
      Object.prototype.hasOwnProperty.call(quickPickProduct.variantStock, upperSku);
    const stock = hasMap
      ? getVariantStock(quickPickProduct, upperSku)
      : quickPickProduct.stock;
    const inCartQty =
      hasMap && getSkuQtyInCart
        ? getSkuQtyInCart(quickPickProduct.id, upperSku)
        : getProductQtyInCart
        ? getProductQtyInCart(quickPickProduct.id)
        : 0;
    const remaining = Math.max(0, stock - inCartQty);
    return { selected, stock, remaining, inCartQty };
  }, [
    quickPickProduct,
    quickPickConfig,
    qpPrimaryId,
    qpSecondaryId,
    qpColor,
    qpDensity,
    getProductQtyInCart,
    getSkuQtyInCart,
  ]);

  const publishedProducts = useMemo(
    () => products.filter((p) => p.published && !p.archived),
    [products],
  );

  const availableCategories = useMemo(() => {
    const base = new Set<string>(PRODUCT_CATEGORIES.filter((c) => c !== 'All'));
    for (const p of publishedProducts) {
      if (p.category) base.add(p.category);
    }
    return ['All', ...Array.from(base)];
  }, [publishedProducts]);

  const availableTextures = useMemo(() => {
    const set = new Set<string>();
    for (const p of publishedProducts) {
      if (p.texture?.trim()) set.add(p.texture.trim());
    }
    return Array.from(set).sort();
  }, [publishedProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = publishedProducts
      .filter((p) => selectedCategory === 'All' || p.category === selectedCategory)
      .filter((p) => !inStockOnly || p.stock > 0)
      .filter(
        (p) =>
          selectedTexture === 'All' ||
          (p.texture || '').trim().toLowerCase() === selectedTexture.toLowerCase(),
      )
      .filter((p) => {
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.shortDescription || '').toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.texture || '').toLowerCase().includes(q) ||
          (p.laceType || '').toLowerCase().includes(q) ||
          (p.hairOrigin || '').toLowerCase().includes(q) ||
          p.tags?.some((t) => t.toLowerCase().includes(q)) ||
          p.colors?.some((c) => c.toLowerCase().includes(q)) ||
          p.densities?.some((d) => d.toLowerCase().includes(q))
        );
      });

    return [...list].sort((a, b) => {
      if (sortBy === 'price-asc') return a.priceKes - b.priceKes;
      if (sortBy === 'price-desc') return b.priceKes - a.priceKes;
      if (sortBy === 'newest') {
        const aTime = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) || 0 : 0;
        const bTime = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) || 0 : 0;
        return bTime - aTime;
      }
      // Default: Featured first, then in-stock first
      const featDiff = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
      if (featDiff !== 0) return featDiff;
      return Number(b.stock > 0) - Number(a.stock > 0);
    });
  }, [publishedProducts, selectedCategory, searchQuery, sortBy, inStockOnly, selectedTexture]);

  const inStockCount = useMemo(
    () => filteredProducts.filter((p) => p.stock > 0).length,
    [filteredProducts],
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedCategory !== 'All' ||
    selectedTexture !== 'All' ||
    inStockOnly;

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedTexture('All');
    setInStockOnly(false);
    onSelectCategory('All');
  };

  if (settings.maintenanceMode) {
    return (
      <main className="max-w-xl mx-auto px-6 py-28 text-center">
        <h1 className="font-display text-3xl text-zinc-900 dark:text-white mb-3">Private Restock in Progress</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mb-6">
          haibahair.co.ke is updating our signature human hair vault. Reach our concierge directly on WhatsApp at {settings.whatsappPhone} for priority orders.
        </p>
        <PaymentBadges />
      </main>
    );
  }

  return (
    <main>
      {/* Editorial Black & Gold Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-8 lg:pt-10 pb-8 sm:pb-12">
        <div className="relative rounded-2xl overflow-hidden bg-obsidian-900 border border-gold-500/20 min-h-[420px] sm:min-h-[490px] lg:min-h-[540px] flex items-end lg:items-center">
          <img
            src={HERO_IMAGE_URL}
            alt="Executive East African woman wearing HaibaHair voluminous jet-black body wave human hair"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-top sm:object-right"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B]/95 via-[#09090B]/70 to-[#09090B]/15 lg:bg-gradient-to-r lg:from-[#09090B]/95 lg:via-[#09090B]/65 lg:to-[#09090B]/10" />
          <div className="relative z-10 max-w-xl p-6 sm:p-10 lg:p-14">
            <p className="text-xs font-medium text-[#E0C376] tracking-wide mb-2.5 sm:mb-3">
              haibahair.co.ke · 100% Virgin Human Hair
            </p>
            <h1 className="font-display text-3xl sm:text-5xl lg:text-[54px] font-medium text-white leading-[1.08] tracking-tight text-balance">
              Effortless grace, from boardroom to spotlight.
            </h1>
            <p className="mt-3 sm:mt-4 text-sm sm:text-base text-zinc-200 leading-relaxed max-w-md">
              Refined midrange human hair wigs, silky virgin bundles, and seamless HD closures curated for career women, public figures, and high-end buyers across Kenya.
            </p>
            <div className="mt-6 sm:mt-7 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-3 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Shop the Collection</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
            <div className="mt-6 sm:mt-7 pt-4 sm:pt-5 border-t border-white/20">
              <PaymentBadges compact onDark />
            </div>
          </div>
        </div>
      </section>

      {/* Catalog Section */}
      <section id="catalog" className="scroll-mt-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6 pb-6 sm:pb-8 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
              Signature Collection
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
              Camera-ready midrange human hair ·{' '}
              {inStockCount === filteredProducts.length
                ? `${inStockCount} pieces in stock`
                : `${inStockCount} in stock · ${filteredProducts.length} shown`}
            </p>
          </div>

          <div className="flex flex-col gap-3 lg:items-end w-full lg:w-auto">
            <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap items-stretch sm:items-center gap-2.5">
              {/* Search input with clear button */}
              <div className="relative flex-1 sm:flex-none">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search wigs, texture, SKU..."
                  aria-label="Search products"
                  className="w-full sm:w-60 min-h-[42px] pl-9 pr-9 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/40 focus:border-gold-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[30px] min-h-[30px] flex items-center justify-center rounded-md text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
                {availableTextures.length >= 2 && (
                  <select
                    value={selectedTexture}
                    onChange={(e) => setSelectedTexture(e.target.value)}
                    aria-label="Filter by texture"
                    className="min-h-[42px] px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/40 focus:border-gold-500"
                  >
                    <option value="All">All Textures</option>
                    {availableTextures.map((tex) => (
                      <option key={tex} value={tex}>
                        {tex}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort products"
                  className={`min-h-[42px] px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/40 focus:border-gold-500 ${
                    availableTextures.length < 2 ? 'col-span-1' : ''
                  }`}
                >
                  <option value="featured">Featured First</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="newest">Newest Arrivals</option>
                </select>

                <button
                  type="button"
                  aria-pressed={inStockOnly}
                  onClick={() => setInStockOnly((v) => !v)}
                  className={`min-h-[42px] px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    availableTextures.length >= 2 ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    inStockOnly
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : 'bg-obsidian-900 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-gold-500/60 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  In Stock Only
                </button>
              </div>
            </div>

            {/* Dynamic category filter buttons synced with Admin catalog */}
            <div className="flex items-center gap-2 max-w-full">
              <div className="flex items-center gap-1 p-1 bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto no-scrollbar max-w-full">
                {availableCategories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={selectedCategory === category}
                    onClick={() => onSelectCategory(category)}
                    className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === category
                        ? 'bg-gold-500 text-[#09090B] font-semibold'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    {category}
                  </button>
                ))}
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-medium text-gold-300 hover:text-gold-200 underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 pt-10">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="animate-pulse">
                <div className="aspect-[4/3] rounded-xl bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 mb-4" />
                <div className="h-3 w-24 bg-zinc-200 dark:bg-zinc-800 rounded mb-2" />
                <div className="h-5 w-48 bg-zinc-200 dark:bg-zinc-800 rounded mb-2" />
                <div className="h-4 w-28 bg-zinc-200 dark:bg-zinc-800 rounded" />
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-base font-medium text-zinc-900 dark:text-white mb-1">No hair units matched your filter</p>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-5">Try clearing your search or selecting another category.</p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="min-h-[42px] px-5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white hover:border-gold-500 hover:text-gold-300 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 lg:gap-x-8 xl:gap-x-9 gap-y-10 sm:gap-y-11 pt-8 sm:pt-10">
            {filteredProducts.map((product) => {
              const stockInfo = getStockLabel(product.stock, product.lowStockThreshold);
              const outOfStock = product.stock <= 0;
              const isSaved = wishlistIds.includes(product.id);
              const discountPct =
                product.compareAtKes > product.priceKes
                  ? Math.round(((product.compareAtKes - product.priceKes) / product.compareAtKes) * 100)
                  : 0;

              return (
                <article key={product.id} className="group flex flex-col">
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 group-hover:border-gold-500/45 mb-4 transition-all duration-200 group-hover:-translate-y-0.5">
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
                      className={`absolute top-2.5 right-2.5 w-10 h-10 rounded-full flex items-center justify-center border backdrop-blur-sm transition-colors cursor-pointer ${
                        isSaved
                          ? 'bg-obsidian-950/90 border-gold-400/70 text-gold-400'
                          : 'bg-obsidian-950/75 border-zinc-300/80 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 hover:border-gold-400/70 hover:text-gold-300'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isSaved ? 'fill-gold-400' : ''}`} />
                    </button>

                    {(discountPct > 0 || product.featured) && (
                      <div className="absolute bottom-2.5 left-2.5 pointer-events-none">
                        <span className="px-2 py-0.5 rounded bg-obsidian-950/85 text-[11px] font-medium text-gold-200 tabular-nums backdrop-blur-sm">
                          {discountPct > 0 ? `Save ${discountPct}%` : 'Featured'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    <span className="truncate">
                      {product.category} · {stockInfo.label}
                      {stockInfo.label === 'Low Stock' ? ` (${product.stock} left)` : ''}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500 shrink-0">{product.sku}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onViewProduct(product.slug)}
                    className="text-left text-base font-semibold text-zinc-900 dark:text-white group-hover:text-gold-300 transition-colors cursor-pointer leading-snug"
                  >
                    {product.title}
                  </button>

                  {product.shortDescription && (
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 sm:line-clamp-1 leading-relaxed">
                      {product.shortDescription}
                    </p>
                  )}

                  <div className="mt-auto pt-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className="text-[15px] font-mono tabular-nums font-medium text-gold-300 whitespace-nowrap">
                        {formatKes(product.priceKes)}
                      </span>
                      {product.compareAtKes > product.priceKes && (
                        <span className="text-xs font-mono tabular-nums text-zinc-500 line-through whitespace-nowrap">
                          {formatKes(product.compareAtKes)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => handleCardAddClick(product)}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                        outOfStock
                          ? 'bg-zinc-100 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-600 border border-zinc-200 dark:border-zinc-800 cursor-not-allowed'
                          : 'bg-zinc-900 text-white hover:bg-gold-500 hover:text-[#09090B] dark:bg-white dark:text-[#09090B] dark:hover:bg-gold-500 cursor-pointer'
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
        <div className="border-t border-zinc-200 dark:border-zinc-800 pt-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-medium text-zinc-900 dark:text-white">
              Discreet Delivery Across Kenya
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 leading-relaxed">
              Every HaibaHair order arrives in signature matte-black packaging with satin storage care—same day in Mombasa, next day via tracked courier to Nairobi and major towns.
            </p>
          </div>
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5">
            {settings.deliveryZones
              .filter((z) => z.enabled)
              .map((zone) => (
                <div key={zone.id} className="pb-4 border-b border-zinc-200 dark:border-zinc-800">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-zinc-900 dark:text-white">{zone.name}</span>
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

      {/* Quick-Add Variant Picker Modal (Bottom sheet on mobile, centered modal on desktop) */}
      {quickPickProduct && quickPickResolved && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs"
          onClick={() => setQuickPickProduct(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Select options for ${quickPickProduct.title}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 space-y-5 shadow-2xl max-h-[88dvh] overflow-y-auto"
          >
            <div className="sm:hidden w-10 h-1 bg-zinc-700 rounded-full mx-auto mb-1" aria-hidden="true" />
            <div className="flex items-start gap-3.5">
              <div className="w-16 h-16 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 shrink-0">
                <ProductMedia
                  src={quickPickProduct.imageUrl}
                  alt={quickPickProduct.title}
                  visualKey={quickPickProduct.visualKey}
                  category={quickPickProduct.category}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">{quickPickProduct.category}</p>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-white leading-snug">
                  {quickPickProduct.title}
                </h3>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-sm font-mono tabular-nums font-semibold text-gold-300">
                    {formatKes(quickPickResolved.selected.unitPriceKes)}
                  </span>
                  <span
                    className={`text-[11px] ${
                      quickPickResolved.stock <= 0
                        ? 'text-rose-700 dark:text-rose-300'
                        : quickPickResolved.remaining <= 0
                        ? 'text-gold-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {quickPickResolved.stock <= 0
                      ? 'Out of stock'
                      : quickPickResolved.remaining <= 0
                      ? `All ${quickPickResolved.stock} in bag`
                      : `${quickPickResolved.stock} in stock`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close quick add"
                onClick={() => setQuickPickProduct(null)}
                className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {quickPickConfig && (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                    {quickPickConfig.primaryLabel}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {quickPickConfig.primaryOptions.map((opt) => {
                      const active = opt.id === qpPrimaryId;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQpPrimaryId(opt.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                              : 'bg-obsidian-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {quickPickConfig.secondaryOptions && quickPickConfig.secondaryLabel && (
                  <div>
                    <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                      {quickPickConfig.secondaryLabel}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {quickPickConfig.secondaryOptions.map((opt) => {
                        const active = opt.id === qpSecondaryId;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setQpSecondaryId(opt.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              active
                                ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                                : 'bg-obsidian-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {(quickPickProduct.colors?.length ?? 0) > 1 && (
              <div>
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">Color / Shade</p>
                <div className="flex flex-wrap gap-2">
                  {quickPickProduct.colors!.map((shade) => (
                    <button
                      key={shade}
                      type="button"
                      onClick={() => setQpColor(shade)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                        qpColor === shade
                          ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                          : 'bg-obsidian-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60'
                      }`}
                    >
                      {shade}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(quickPickProduct.densities?.length ?? 0) > 1 && (
              <div>
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">Density</p>
                <div className="flex flex-wrap gap-2">
                  {quickPickProduct.densities!.map((density) => (
                    <button
                      key={density}
                      type="button"
                      onClick={() => setQpDensity(density)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium border cursor-pointer ${
                        qpDensity === density
                          ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                          : 'bg-obsidian-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60'
                      }`}
                    >
                      {density}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                disabled={quickPickResolved.remaining <= 0}
                onClick={() => {
                  onAddToCart(quickPickProduct, 1, quickPickResolved.selected);
                  setQuickPickProduct(null);
                }}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 active:scale-[0.99] transition-all disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed cursor-pointer"
              >
                {quickPickResolved.stock <= 0
                  ? 'Sold Out'
                  : quickPickResolved.remaining <= 0
                  ? 'Max Available in Bag'
                  : `Add to Bag — ${formatKes(quickPickResolved.selected.unitPriceKes)}`}
              </button>
              <button
                type="button"
                onClick={() => {
                  const slug = quickPickProduct.slug;
                  setQuickPickProduct(null);
                  onViewProduct(slug);
                }}
                className="min-h-[44px] px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer shrink-0"
              >
                Full details
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
