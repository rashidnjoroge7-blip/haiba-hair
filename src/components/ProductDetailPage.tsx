import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Heart, Minus, Plus, Truck } from 'lucide-react';
import { commerceToStoreProduct, fetchProductBySlugApi } from '../lib/adminApi';
import { formatKes, getStockLabel } from '../lib/format';
import { getRelatedProducts } from '../lib/storeService';
import type { Product, StorefrontSettings } from '../lib/types';
import {
  getDefaultVariantSelection,
  getProductVariantConfig,
  resolveSelectedVariant,
  type SelectedVariant,
} from '../lib/variants';
import { PaymentBadges } from './PaymentBadges';
import { ProductMedia } from './ProductMedia';
import { ProductZoomViewer } from './ProductZoomViewer';
import { StatusBadge } from './StatusText';
import { WhatsAppCheckoutPanel } from './WhatsAppCheckoutPanel';

interface ProductDetailPageProps {
  product: Product | undefined;
  allProducts: Product[];
  settings: StorefrontSettings;
  cartQtyForProduct: number;
  wishlistIds: string[];
  onBack: () => void;
  onViewProduct: (slug: string) => void;
  onAddToCart: (product: Product, qty: number, variant?: SelectedVariant) => void;
  onToggleWishlist: (product: Product) => void;
}

const BUYER_GUIDES = [
  {
    id: 'cap-fit',
    title: 'Cap Size & Glueless Fit',
    body: 'Our executive units come in a medium breathable cap (22"–22.5" circumference) with an adjustable elastic band and interior combs for a secure, flat, glueless fit. Message concierge on WhatsApp if you need a petite or large cap.',
  },
  {
    id: 'care',
    title: 'Heat Styling & Maintenance',
    body: 'Treat HaibaHair as natural hair: sulfate-free cleanse every 10–14 wears, air-dry flat on a stand, and keep irons below 190°C with heat protectant. Sleep with a satin bonnet or silk wrap to keep cuticles sleek.',
  },
  {
    id: 'exchange',
    title: 'Discreet Packaging & Exchanges',
    body: 'Orders arrive unbranded in signature matte-black packaging with a satin storage bag. Unworn units with intact lace and seals can be exchanged within 48 hours of delivery across Mombasa and Kenya.',
  },
];

export function ProductDetailPage({
  product,
  allProducts,
  settings,
  cartQtyForProduct,
  wishlistIds,
  onBack,
  onViewProduct,
  onAddToCart,
  onToggleWishlist,
}: ProductDetailPageProps) {
  const variantConfig = useMemo(
    () => (product ? getProductVariantConfig(product) : null),
    [product],
  );

  const [qty, setQty] = useState(1);
  const [addedFlash, setAddedFlash] = useState(false);
  const [primaryId, setPrimaryId] = useState(() => getDefaultVariantSelection(variantConfig).primaryId);
  const [secondaryId, setSecondaryId] = useState(() => getDefaultVariantSelection(variantConfig).secondaryId);
  const [selectedColor, setSelectedColor] = useState(() => product?.colors?.[0] || '');
  const [selectedDensity, setSelectedDensity] = useState(() => product?.densities?.[0] || '');
  const [openGuideId, setOpenGuideId] = useState<string | null>(null);
  const [gallery, setGallery] = useState<string[]>(product?.imageUrl ? [product.imageUrl] : []);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [apiRelated, setApiRelated] = useState<Product[] | null>(null);
  const [apiAttributes, setApiAttributes] = useState<Partial<Product> | null>(null);

  useEffect(() => {
    const defaults = getDefaultVariantSelection(variantConfig);
    setPrimaryId(defaults.primaryId);
    setSecondaryId(defaults.secondaryId);
    setSelectedColor(product?.colors?.[0] || '');
    setSelectedDensity(product?.densities?.[0] || '');
    setQty(1);
    setAddedFlash(false);
    setActiveImageIdx(0);
    setGallery(product?.imageUrl ? [product.imageUrl] : []);
    setApiRelated(null);
    setApiAttributes(null);

    if (!product?.slug) return;
    let active = true;
    fetchProductBySlugApi(product.slug)
      .then((res) => {
        if (!active) return;
        const apiImages = res.product.images?.filter(Boolean) || [];
        if (apiImages.length > 0) setGallery(apiImages);
        setApiAttributes({
          lengths: res.product.lengths,
          colors: res.product.colors,
          densities: res.product.densities,
          texture: res.product.texture,
          laceType: res.product.laceType,
          hairOrigin: res.product.hairOrigin,
          capSize: res.product.capSize,
        });
        if (res.product.colors?.length) setSelectedColor(res.product.colors[0]);
        if (res.product.densities?.length) setSelectedDensity(res.product.densities[0]);
        setApiRelated(res.relatedProducts.map(commerceToStoreProduct));
      })
      .catch(() => {
        // Keep local catalog fallback
      });
    return () => {
      active = false;
    };
  }, [product?.id, product?.slug, product?.imageUrl, variantConfig]);

  const relatedProducts = useMemo(() => {
    if (apiRelated && apiRelated.length > 0) return apiRelated;
    if (!product) return [];
    return getRelatedProducts(product, allProducts, 4);
  }, [apiRelated, product, allProducts]);

  if (!product) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-24 text-center">
        <h1 className="font-display text-3xl text-white mb-3">Piece not found</h1>
        <p className="text-sm text-zinc-400 mb-6">This unit may have been archived or sold through.</p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 cursor-pointer"
        >
          Back to Collection
        </button>
      </main>
    );
  }

  const baseVariant = resolveSelectedVariant(product, variantConfig, primaryId, secondaryId);
  const resolvedColors = apiAttributes?.colors?.length ? apiAttributes.colors : product.colors || [];
  const resolvedDensities = apiAttributes?.densities?.length
    ? apiAttributes.densities
    : product.densities || [];
  const resolvedLengths = apiAttributes?.lengths?.length ? apiAttributes.lengths : product.lengths || [];
  const resolvedTexture = apiAttributes?.texture || product.texture || '';
  const resolvedLaceType = apiAttributes?.laceType || product.laceType || '';
  const resolvedOrigin = apiAttributes?.hairOrigin || product.hairOrigin || '';
  const resolvedCapSize = apiAttributes?.capSize || product.capSize || '';

  const extraLabelParts = [
    resolvedColors.length ? selectedColor || resolvedColors[0] : '',
    resolvedDensities.length ? selectedDensity || resolvedDensities[0] : '',
  ].filter(Boolean);
  const combinedVariantLabel = [baseVariant.variantLabel, ...extraLabelParts]
    .filter(Boolean)
    .join(' · ');
  const extraKeyPart = extraLabelParts
    .map((x) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
    .join('-');
  const selectedVariant: SelectedVariant = extraLabelParts.length
    ? {
        ...baseVariant,
        cartKey: `${baseVariant.cartKey}::${extraKeyPart}`,
        variantLabel: combinedVariantLabel,
      }
    : baseVariant;

  const specRows = [
    { label: 'Texture / Style', value: resolvedTexture },
    { label: 'Lace Construction', value: resolvedLaceType },
    { label: 'Lengths (Inches)', value: resolvedLengths.join(', ') },
    { label: 'Density Options', value: resolvedDensities.join(', ') },
    { label: 'Shades / Colors', value: resolvedColors.join(', ') },
    { label: 'Hair Origin', value: resolvedOrigin },
    { label: 'Cap Size / Fit', value: resolvedCapSize },
  ].filter((row) => Boolean(row.value));

  const activePriceKes = selectedVariant.unitPriceKes;
  const activeCompareAtKes = selectedVariant.compareAtKes;
  const activeSku = selectedVariant.sku;
  const selectedPrimaryOption = variantConfig?.primaryOptions.find((o) => o.id === primaryId);
  const selectedSecondaryOption = variantConfig?.secondaryOptions?.find((o) => o.id === secondaryId);

  const maxAddable = Math.max(0, product.stock - cartQtyForProduct);
  const stockInfo = getStockLabel(product.stock, product.lowStockThreshold);
  const isSaved = wishlistIds.includes(product.id);

  const handleAdd = () => {
    if (maxAddable <= 0) return;
    const clamped = Math.min(Math.max(1, qty), maxAddable);
    onAddToCart(product, clamped, selectedVariant);
    setAddedFlash(true);
    setQty(1);
    setTimeout(() => setAddedFlash(false), 1800);
  };

  const whatsappTitle = selectedVariant.variantLabel
    ? `${product.title} (${selectedVariant.variantLabel})`
    : product.title;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-gold-300 mb-8 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Collection</span>
      </button>

      {/* Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        <div className="lg:col-span-7 space-y-6">
          <ProductZoomViewer
            images={gallery.length > 0 ? gallery : [product.imageUrl]}
            activeIndex={activeImageIdx}
            onSelectIndex={setActiveImageIdx}
            alt={product.title}
            visualKey={product.visualKey}
            category={product.category}
          />
          {specRows.length > 0 && (
            <div className="pt-5 border-t border-zinc-800 space-y-2.5">
              <h2 className="text-xs font-semibold text-gold-300 tracking-wide">
                Hair Specifications
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {specRows.map((row) => (
                  <div
                    key={row.label}
                    className="px-3.5 py-2.5 rounded-lg bg-obsidian-900 border border-zinc-800/80"
                  >
                    <dt className="text-[11px] text-zinc-500">{row.label}</dt>
                    <dd className="text-zinc-100 font-medium mt-0.5">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {product.details && (
            <div className="pt-5 border-t border-zinc-800 text-xs text-zinc-400 leading-relaxed">
              <span className="font-semibold text-gold-300">Specifications: </span>
              {product.details}
            </div>
          )}

          {/* Buyer Care, Cap Fit & Delivery Guides */}
          <div className="border-t border-zinc-800 divide-y divide-zinc-800">
            {BUYER_GUIDES.map((guide) => {
              const isOpen = openGuideId === guide.id;
              return (
                <div key={guide.id}>
                  <button
                    type="button"
                    onClick={() => setOpenGuideId(isOpen ? null : guide.id)}
                    aria-expanded={isOpen}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left text-sm font-medium text-white hover:text-gold-300 transition-colors cursor-pointer"
                  >
                    <span>{guide.title}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-gold-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-xs sm:text-[13px] text-zinc-400 leading-relaxed max-w-2xl">
                      {guide.body}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-6">
          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <span className="text-xs text-zinc-400">
                {product.category} · <span className="font-mono text-zinc-500">{activeSku}</span>
              </span>
              <StatusBadge
                label={
                  stockInfo.label === 'Low Stock'
                    ? `Low Stock (${product.stock} left)`
                    : stockInfo.label === 'In Stock'
                    ? `In Stock (${product.stock})`
                    : 'Out of Stock'
                }
                tone={stockInfo.tone}
              />
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-medium text-white leading-tight text-balance">
              {product.title}
            </h1>

            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-2xl font-mono tabular-nums font-medium text-gold-300">
                {formatKes(activePriceKes)}
              </span>
              {activeCompareAtKes > activePriceKes && (
                <span className="text-sm font-mono tabular-nums text-zinc-500 line-through">
                  {formatKes(activeCompareAtKes)}
                </span>
              )}
            </div>
          </div>

          <p className="text-sm text-zinc-300 leading-relaxed">{product.description}</p>

          {/* Interactive Length / Lace / Size Selectors */}
          {variantConfig && (
            <div className="space-y-4 pt-1 border-t border-zinc-800/80">
              <div className="pt-3">
                <div className="flex items-baseline justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-zinc-300">
                    {variantConfig.primaryLabel}
                  </span>
                  {selectedPrimaryOption && (
                    <span className="text-xs font-mono text-gold-300">
                      {selectedPrimaryOption.label}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {variantConfig.primaryOptions.map((option) => {
                    const active = option.id === primaryId;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPrimaryId(option.id)}
                        className={`min-h-10 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-gold-500 border-gold-500 text-obsidian-950 font-semibold'
                            : 'bg-obsidian-900 border-zinc-700 text-zinc-200 hover:border-gold-500/60 hover:text-white'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {variantConfig.secondaryOptions && variantConfig.secondaryLabel && (
                <div>
                  <div className="flex items-baseline justify-between gap-2 mb-2">
                    <span className="text-xs font-medium text-zinc-300">
                      {variantConfig.secondaryLabel}
                    </span>
                    {selectedSecondaryOption && (
                      <span className="text-xs font-mono text-gold-300">
                        {selectedSecondaryOption.label}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {variantConfig.secondaryOptions.map((option) => {
                      const active = option.id === secondaryId;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSecondaryId(option.id)}
                          className={`min-h-10 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-gold-500 border-gold-500 text-obsidian-950 font-semibold'
                              : 'bg-obsidian-900 border-zinc-700 text-zinc-200 hover:border-gold-500/60 hover:text-white'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Product-Specific Color & Density Selectors */}
          {(resolvedColors.length > 0 || resolvedDensities.length > 0) && (
            <div className="space-y-4 pt-3 border-t border-zinc-800/80">
              {resolvedColors.length > 0 && (
                <div>
                  <div className="flex items-baseline justify-between gap-2 mb-2">
                    <span className="text-xs font-medium text-zinc-300">Color / Shade</span>
                    <span className="text-xs font-mono text-gold-300">
                      {selectedColor || resolvedColors[0]}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {resolvedColors.map((shade) => {
                      const active = (selectedColor || resolvedColors[0]) === shade;
                      return (
                        <button
                          key={shade}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedColor(shade)}
                          className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-gold-500 border-gold-500 text-obsidian-950 font-semibold'
                              : 'bg-obsidian-900 border-zinc-700 text-zinc-200 hover:border-gold-500/60 hover:text-white'
                          }`}
                        >
                          {shade}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {resolvedDensities.length > 0 && (
                <div>
                  <div className="flex items-baseline justify-between gap-2 mb-2">
                    <span className="text-xs font-medium text-zinc-300">Density</span>
                    <span className="text-xs font-mono text-gold-300">
                      {selectedDensity || resolvedDensities[0]}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {resolvedDensities.map((density) => {
                      const active = (selectedDensity || resolvedDensities[0]) === density;
                      return (
                        <button
                          key={density}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedDensity(density)}
                          className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-mono font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-gold-500 border-gold-500 text-obsidian-950 font-semibold'
                              : 'bg-obsidian-900 border-zinc-700 text-zinc-200 hover:border-gold-500/60 hover:text-white'
                          }`}
                        >
                          {density}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {product.tags?.length > 0 && (
            <p className="text-xs text-zinc-500">
              Tags: {product.tags.join(' · ')}
            </p>
          )}

          {/* Quantity, Add to Bag & WhatsApp Checkout */}
          <div className="pt-2 space-y-3">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-zinc-700 rounded-lg bg-obsidian-900 h-12">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  disabled={maxAddable <= 0 || qty <= 1}
                  aria-label="Decrease quantity"
                  className="px-3.5 h-full text-zinc-300 hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center text-sm font-mono tabular-nums font-medium text-white">
                  {maxAddable > 0 ? Math.min(qty, maxAddable) : 0}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(maxAddable, q + 1))}
                  disabled={maxAddable <= 0 || qty >= maxAddable}
                  aria-label="Increase quantity"
                  className="px-3.5 h-full text-zinc-300 hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={maxAddable <= 0}
                onClick={handleAdd}
                className={`flex-1 h-12 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  maxAddable <= 0
                    ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                    : addedFlash
                    ? 'bg-emerald-600 text-white cursor-pointer'
                    : 'bg-gold-500 text-obsidian-950 hover:bg-gold-400 cursor-pointer'
                }`}
              >
                {addedFlash ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Added to Bag</span>
                  </>
                ) : product.stock <= 0 ? (
                  <span>Out of Stock</span>
                ) : maxAddable <= 0 ? (
                  <span>All Available Units in Bag</span>
                ) : (
                  <span>Add to Bag — {formatKes(activePriceKes * Math.min(qty, maxAddable))}</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleWishlist(product)}
                aria-pressed={isSaved}
                aria-label={isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
                title={isSaved ? 'Saved in Wishlist' : 'Save to Wishlist'}
                className={`w-12 h-12 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  isSaved
                    ? 'bg-gold-500/15 border-gold-400/70 text-gold-400'
                    : 'bg-obsidian-900 border-zinc-700 text-zinc-200 hover:border-gold-400/70 hover:text-gold-300'
                }`}
              >
                <Heart className={`w-4 h-4 ${isSaved ? 'fill-gold-400' : ''}`} />
              </button>
            </div>

            {cartQtyForProduct > 0 && (
              <p className="text-xs text-zinc-400">
                You already have {cartQtyForProduct} unit{cartQtyForProduct === 1 ? '' : 's'} of this piece in your bag.
              </p>
            )}

            <WhatsAppCheckoutPanel
              disabled={product.stock <= 0}
              settings={settings}
              items={[
                {
                  title: whatsappTitle,
                  sku: activeSku,
                  quantity: Math.min(Math.max(1, qty), Math.max(1, product.stock)),
                  unitPriceKes: activePriceKes,
                },
              ]}
            />
          </div>

          <div className="pt-5 border-t border-zinc-800 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-zinc-400">
              <Truck className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-white">Dispatched from {settings.storeLocation}</p>
                <p className="text-zinc-500 mt-0.5">
                  Same-day executive delivery in Mombasa. Next-day tracked courier to Nairobi &amp; across Kenya.
                </p>
              </div>
            </div>
            <PaymentBadges compact />
          </div>
        </div>
      </div>

      {/* Dynamic Related Products Engine */}
      {relatedProducts.length > 0 && (
        <section className="mt-20 pt-12 border-t border-zinc-800">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl font-medium text-white">
                Complete the Look
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Matched by texture, lace construction, and stylist pairings
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {relatedProducts.map((item) => {
              const itemSaved = wishlistIds.includes(item.id);
              return (
                <article key={item.id} className="group flex flex-col">
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-obsidian-900 border border-zinc-800 group-hover:border-gold-500/45 mb-3">
                    <button
                      type="button"
                      onClick={() => {
                        setQty(1);
                        onViewProduct(item.slug);
                      }}
                      aria-label={`View ${item.title}`}
                      className="w-full h-full block cursor-pointer"
                    >
                      <ProductMedia
                        src={item.imageUrl}
                        alt={item.title}
                        visualKey={item.visualKey}
                        category={item.category}
                        className="transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleWishlist(item)}
                      aria-pressed={itemSaved}
                      aria-label={
                        itemSaved
                          ? `Remove ${item.title} from wishlist`
                          : `Save ${item.title} to wishlist`
                      }
                      className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-sm transition-colors cursor-pointer ${
                        itemSaved
                          ? 'bg-obsidian-950/90 border-gold-400/70 text-gold-400'
                          : 'bg-obsidian-950/75 border-zinc-700/80 text-zinc-200 hover:border-gold-400/70 hover:text-gold-300'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${itemSaved ? 'fill-gold-400' : ''}`} />
                    </button>
                  </div>
                <p className="text-[11px] text-zinc-500">{item.category}</p>
                <button
                  type="button"
                  onClick={() => {
                    setQty(1);
                    onViewProduct(item.slug);
                  }}
                  className="text-left text-sm font-semibold text-white group-hover:text-gold-300 mt-0.5 cursor-pointer"
                >
                  {item.title}
                </button>
                <p className="text-sm font-mono tabular-nums text-gold-300 mt-1">
                  {formatKes(item.priceKes)}
                </p>
              </article>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
