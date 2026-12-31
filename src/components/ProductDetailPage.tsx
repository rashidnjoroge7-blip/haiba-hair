import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bell, Check, ChevronDown, Clock, Heart, Minus, Plus, Ruler, Star, Truck } from 'lucide-react';
import { commerceToStoreProduct, fetchProductBySlugApi } from '../lib/adminApi';
import { getMombasaDispatchEta } from '../lib/checkoutPrefs';
import { formatDateTime, formatKes, getStockLabel } from '../lib/format';
import { applyProductSeo, resetDefaultSeo } from '../lib/seo';
import {
  createRestockAlertPublic,
  createReviewPublic,
  fetchApprovedReviewsPublic,
  getRelatedProducts,
} from '../lib/storeService';
import type { Product, ProductReview, StorefrontSettings } from '../lib/types';
import {
  appendAttributesToVariant,
  getDefaultVariantSelection,
  getProductVariantConfig,
  getVariantStock,
  resolveSelectedVariant,
  type SelectedVariant,
} from '../lib/variants';
import { LengthLaceGuideModal } from './LengthLaceGuideModal';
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
  getSkuQtyInCart?: (productId: string, sku: string) => number;
  wishlistIds: string[];
  isPreview?: boolean;
  onBack: () => void;
  onBackToAdmin?: () => void;
  onSearchTag?: (tag: string) => void;
  onViewProduct: (slug: string) => void;
  onAddToCart: (product: Product, qty: number, variant?: SelectedVariant) => void;
  onToggleWishlist: (product: Product) => void;
  onProductSynced?: (freshProduct: Product) => void;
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
  getSkuQtyInCart,
  wishlistIds,
  isPreview = false,
  onBack,
  onBackToAdmin,
  onSearchTag,
  onViewProduct,
  onAddToCart,
  onToggleWishlist,
  onProductSynced,
}: ProductDetailPageProps) {
  const [liveProduct, setLiveProduct] = useState<Product | null>(null);
  const effectiveProduct =
    liveProduct && product && liveProduct.id === product.id ? liveProduct : product;

  const variantConfig = useMemo(
    () => (effectiveProduct ? getProductVariantConfig(effectiveProduct) : null),
    [effectiveProduct],
  );

  const [qty, setQty] = useState(1);
  const [addedFlash, setAddedFlash] = useState(false);
  const [primaryId, setPrimaryId] = useState(() => getDefaultVariantSelection(variantConfig).primaryId);
  const [secondaryId, setSecondaryId] = useState(() => getDefaultVariantSelection(variantConfig).secondaryId);
  const [selectedColor, setSelectedColor] = useState(() => effectiveProduct?.colors?.[0] || '');
  const [selectedDensity, setSelectedDensity] = useState(() => effectiveProduct?.densities?.[0] || '');
  const [openGuideId, setOpenGuideId] = useState<string | null>(null);
  const [gallery, setGallery] = useState<string[]>(() =>
    effectiveProduct?.images?.length
      ? effectiveProduct.images
      : effectiveProduct?.imageUrl
      ? [effectiveProduct.imageUrl]
      : [],
  );
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [apiRelated, setApiRelated] = useState<Product[] | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  // Back-in-stock alert state
  const [alertChannel, setAlertChannel] = useState<'WHATSAPP' | 'EMAIL'>('WHATSAPP');
  const [alertContact, setAlertContact] = useState('');
  const [alertSaving, setAlertSaving] = useState(false);
  const [alertMessage, setAlertMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  // Customer reviews state
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  useEffect(() => {
    setLiveProduct(null);
    const defaults = getDefaultVariantSelection(product ? getProductVariantConfig(product) : null);
    setPrimaryId(defaults.primaryId);
    setSecondaryId(defaults.secondaryId);
    setSelectedColor(product?.colors?.[0] || '');
    setSelectedDensity(product?.densities?.[0] || '');
    setQty(1);
    setAddedFlash(false);
    setActiveImageIdx(0);
    setGallery(
      product?.images?.length ? product.images : product?.imageUrl ? [product.imageUrl] : [],
    );
    setApiRelated(null);

    if (!product?.slug || !product.published || product.archived) return;
    let active = true;
    fetchProductBySlugApi(product.slug)
      .then((res) => {
        if (!active) return;
        const fresh = commerceToStoreProduct(res.product);
        const mergedFresh: Product = fresh.imageUrl
          ? fresh
          : { ...fresh, imageUrl: product.imageUrl };
        setLiveProduct(mergedFresh);
        const apiImages = mergedFresh.images?.filter(Boolean) || [];
        if (apiImages.length > 0) setGallery(apiImages);
        if (mergedFresh.colors?.length) {
          setSelectedColor((curr) => (curr && mergedFresh.colors?.includes(curr) ? curr : mergedFresh.colors![0]));
        }
        if (mergedFresh.densities?.length) {
          setSelectedDensity((curr) =>
            curr && mergedFresh.densities?.includes(curr) ? curr : mergedFresh.densities![0],
          );
        }
        setApiRelated(res.relatedProducts.map(commerceToStoreProduct));
        onProductSynced?.(mergedFresh);
      })
      .catch(() => {
        // Keep local catalog fallback
      });
    return () => {
      active = false;
    };
  }, [product?.id, product?.slug, product?.published, product?.archived]);

  // Keep selections valid if live product updates options
  useEffect(() => {
    if (!variantConfig) return;
    if (!variantConfig.primaryOptions.some((o) => o.id === primaryId)) {
      setPrimaryId(getDefaultVariantSelection(variantConfig).primaryId);
    }
    if (
      variantConfig.secondaryOptions?.length &&
      !variantConfig.secondaryOptions.some((o) => o.id === secondaryId)
    ) {
      setSecondaryId(getDefaultVariantSelection(variantConfig).secondaryId);
    }
  }, [variantConfig, primaryId, secondaryId]);

  const relatedProducts = useMemo(() => {
    if (apiRelated && apiRelated.length > 0) return apiRelated;
    if (!effectiveProduct) return [];
    return getRelatedProducts(effectiveProduct, allProducts, 4);
  }, [apiRelated, effectiveProduct, allProducts]);

  // Load approved reviews for current product
  useEffect(() => {
    setAlertMessage(null);
    setAlertContact('');
    setReviewNotice(null);
    setReviewFormOpen(false);
    if (!effectiveProduct?.id) {
      setReviews([]);
      return;
    }
    let active = true;
    setLoadingReviews(true);
    fetchApprovedReviewsPublic(effectiveProduct.id)
      .then((items) => {
        if (active) setReviews(items);
      })
      .finally(() => {
        if (active) setLoadingReviews(false);
      });
    return () => {
      active = false;
    };
  }, [effectiveProduct?.id]);

  const reviewStats = useMemo(() => {
    if (reviews.length === 0) return undefined;
    const sum = reviews.reduce((acc, r) => acc + Number(r.rating || 0), 0);
    return {
      average: Math.round((sum / reviews.length) * 10) / 10,
      count: reviews.length,
    };
  }, [reviews]);

  // Product-level SEO metadata & JSON-LD
  useEffect(() => {
    if (!effectiveProduct) return;
    applyProductSeo(effectiveProduct, reviewStats);
    return () => {
      resetDefaultSeo();
    };
  }, [
    effectiveProduct?.id,
    effectiveProduct?.title,
    effectiveProduct?.slug,
    effectiveProduct?.priceKes,
    effectiveProduct?.stock,
    effectiveProduct?.imageUrl,
    effectiveProduct?.shortDescription,
    reviewStats?.average,
    reviewStats?.count,
  ]);

  if (!effectiveProduct) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-24 text-center">
        <h1 className="font-display text-3xl text-zinc-900 dark:text-white mb-3">Piece not found</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-6">This unit may have been archived or sold through.</p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 cursor-pointer"
        >
          Back to Collection
        </button>
      </main>
    );
  }

  const baseVariant = resolveSelectedVariant(effectiveProduct, variantConfig, primaryId, secondaryId);
  const resolvedColors = effectiveProduct.colors || [];
  const resolvedDensities = effectiveProduct.densities || [];
  const resolvedLengths = effectiveProduct.lengths || [];
  const resolvedTexture = effectiveProduct.texture || '';
  const resolvedLaceType = effectiveProduct.laceType || '';
  const resolvedOrigin = effectiveProduct.hairOrigin || '';
  const resolvedCapSize = effectiveProduct.capSize || '';

  const selectedVariant: SelectedVariant = appendAttributesToVariant(
    effectiveProduct,
    baseVariant,
    selectedColor,
    selectedDensity,
    resolvedColors,
    resolvedDensities,
  );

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

  const hasVariantStockMap =
    Boolean(effectiveProduct.variantStock) &&
    Object.prototype.hasOwnProperty.call(effectiveProduct.variantStock, activeSku.toUpperCase());
  const availableStock = hasVariantStockMap
    ? getVariantStock(effectiveProduct, activeSku)
    : effectiveProduct.stock;
  const usedInCartForSelection =
    hasVariantStockMap && getSkuQtyInCart
      ? getSkuQtyInCart(effectiveProduct.id, activeSku)
      : cartQtyForProduct;
  const maxAddable = Math.max(0, availableStock - usedInCartForSelection);
  const stockInfo = getStockLabel(availableStock, effectiveProduct.lowStockThreshold);
  const isSaved = wishlistIds.includes(effectiveProduct.id);
  const dispatchEta = getMombasaDispatchEta();

  const alternativeInStockVariants = (() => {
    if (availableStock > 0 || !variantConfig) return [];
    const secondaries = variantConfig.secondaryOptions?.length
      ? variantConfig.secondaryOptions
      : [undefined];
    const seen = new Set<string>();
    const options: Array<{
      primaryId: string;
      secondaryId: string;
      label: string;
      sku: string;
      stock: number;
      unitPriceKes: number;
    }> = [];
    for (const primary of variantConfig.primaryOptions) {
      for (const secondary of secondaries) {
        const candidate = resolveSelectedVariant(
          effectiveProduct,
          variantConfig,
          primary.id,
          secondary?.id || '',
        );
        const upperSku = candidate.sku.toUpperCase();
        if (upperSku === activeSku.toUpperCase() || seen.has(upperSku)) continue;
        seen.add(upperSku);
        const hasMap =
          Boolean(effectiveProduct.variantStock) &&
          Object.prototype.hasOwnProperty.call(effectiveProduct.variantStock, upperSku);
        const st = hasMap
          ? getVariantStock(effectiveProduct, upperSku)
          : effectiveProduct.stock;
        if (st > 0) {
          options.push({
            primaryId: primary.id,
            secondaryId: secondary?.id || '',
            label: candidate.variantLabel || primary.label,
            sku: upperSku,
            stock: st,
            unitPriceKes: candidate.unitPriceKes,
          });
        }
      }
    }
    return options.slice(0, 6);
  })();

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = alertContact.trim();
    if (clean.length < 5) {
      setAlertMessage({ text: 'Please enter a valid WhatsApp number or email address.', tone: 'error' });
      return;
    }
    setAlertSaving(true);
    setAlertMessage(null);
    try {
      await createRestockAlertPublic({
        productId: effectiveProduct.id,
        productTitle: effectiveProduct.title,
        sku: effectiveProduct.sku,
        variantSku: activeSku !== effectiveProduct.sku ? activeSku : '',
        contact: clean,
        channel: alertChannel,
      });
      setAlertContact('');
      setAlertMessage({
        text: "You're on the restock list. We will notify you as soon as this piece is back.",
        tone: 'success',
      });
    } catch {
      setAlertMessage({ text: 'Could not save your alert right now. Please try again.', tone: 'error' });
    } finally {
      setAlertSaving(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewNotice(null);
    setReviewSubmitting(true);
    try {
      await createReviewPublic({
        productId: effectiveProduct.id,
        productTitle: effectiveProduct.title,
        authorName: reviewAuthor,
        rating: reviewRating,
        title: reviewTitle,
        comment: reviewComment,
      });
      setReviewAuthor('');
      setReviewRating(5);
      setReviewTitle('');
      setReviewComment('');
      setReviewFormOpen(false);
      setReviewNotice({
        text: 'Thank you for your review! It will appear once approved by our team.',
        tone: 'success',
      });
    } catch (err) {
      setReviewNotice({
        text: err instanceof Error ? err.message : 'Please complete all review fields.',
        tone: 'error',
      });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleAdd = () => {
    if (maxAddable <= 0) return;
    const clamped = Math.min(Math.max(1, qty), maxAddable);
    onAddToCart(effectiveProduct, clamped, selectedVariant);
    setAddedFlash(true);
    setQty(1);
    setTimeout(() => setAddedFlash(false), 1800);
  };

  const whatsappTitle = selectedVariant.variantLabel
    ? `${effectiveProduct.title} (${selectedVariant.variantLabel})`
    : effectiveProduct.title;

  const isUnpublishedPreview = isPreview || !effectiveProduct.published || effectiveProduct.archived;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-28 lg:pb-12">
      {isUnpublishedPreview && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-gold-500/10 border border-gold-500/40 text-xs text-gold-100"
        >
          <div>
            <span className="font-semibold text-gold-300">
              {effectiveProduct.archived ? 'Archived Preview' : 'Draft Preview'} — Admin Only.
            </span>{' '}
            Customers cannot see or purchase this unit until its status is set to Active.
          </div>
          {onBackToAdmin && (
            <button
              type="button"
              onClick={onBackToAdmin}
              className="px-3 py-1.5 rounded-lg bg-gold-500 text-[#09090B] font-semibold hover:bg-gold-400 cursor-pointer shrink-0"
            >
              Back to Products
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-gold-300 mb-8 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Collection</span>
      </button>

      {/* Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        <div className="lg:col-span-7 space-y-6">
          <ProductZoomViewer
            images={gallery.length > 0 ? gallery : [effectiveProduct.imageUrl]}
            activeIndex={activeImageIdx}
            onSelectIndex={setActiveImageIdx}
            alt={effectiveProduct.title}
            visualKey={effectiveProduct.visualKey}
            category={effectiveProduct.category}
          />
          {specRows.length > 0 && (
            <div className="pt-5 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <h2 className="text-xs font-semibold text-gold-300 tracking-wide">
                Hair Specifications
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {specRows.map((row) => (
                  <div
                    key={row.label}
                    className="px-3.5 py-2.5 rounded-lg bg-obsidian-900 border border-zinc-200/80 dark:border-zinc-800/80"
                  >
                    <dt className="text-[11px] text-zinc-500">{row.label}</dt>
                    <dd className="text-zinc-100 font-medium mt-0.5">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {effectiveProduct.details && (
            <div className="pt-5 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              <span className="font-semibold text-gold-300">Specifications: </span>
              {effectiveProduct.details}
            </div>
          )}

          {/* Buyer Care, Cap Fit & Delivery Guides */}
          <div className="border-t border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800">
            {BUYER_GUIDES.map((guide) => {
              const isOpen = openGuideId === guide.id;
              const body =
                guide.id === 'cap-fit' && resolvedCapSize
                  ? `This unit is listed as ${resolvedCapSize}. Our breathable caps include an adjustable elastic band and interior combs for a secure, flat, glueless fit. Message concierge on WhatsApp if you need a custom sizing check.`
                  : guide.body;
              return (
                <div key={guide.id}>
                  <button
                    type="button"
                    onClick={() => setOpenGuideId(isOpen ? null : guide.id)}
                    aria-expanded={isOpen}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left text-sm font-medium text-zinc-900 dark:text-white hover:text-gold-300 transition-colors cursor-pointer"
                  >
                    <span>{guide.title}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-gold-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
                      {body}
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
              <span className="text-xs text-zinc-600 dark:text-zinc-400">
                {effectiveProduct.category} · <span className="font-mono text-zinc-500">{activeSku}</span>
              </span>
              <StatusBadge
                label={
                  stockInfo.label === 'Low Stock'
                    ? `Low Stock (${availableStock} left)`
                    : stockInfo.label === 'In Stock'
                    ? `In Stock (${availableStock})`
                    : 'Out of Stock'
                }
                tone={stockInfo.tone}
              />
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-medium text-zinc-900 dark:text-white leading-tight text-balance">
              {effectiveProduct.title}
            </h1>

            <div className="mt-4 flex flex-wrap items-baseline gap-3">
              <span className="text-2xl font-mono tabular-nums font-medium text-gold-300">
                {formatKes(activePriceKes)}
              </span>
              {activeCompareAtKes > activePriceKes && (
                <>
                  <span className="text-sm font-mono tabular-nums text-zinc-500 line-through">
                    {formatKes(activeCompareAtKes)}
                  </span>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    Save {Math.round(((activeCompareAtKes - activePriceKes) / activeCompareAtKes) * 100)}%
                  </span>
                </>
              )}
              {effectiveProduct.featured && (
                <span className="text-[11px] font-semibold text-gold-300 border border-gold-500/45 bg-gold-500/10 px-2 py-0.5 rounded">
                  Featured
                </span>
              )}
            </div>
          </div>

          <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">{effectiveProduct.description}</p>

          {/* Interactive Length / Lace / Size Selectors */}
          {variantConfig && (
            <div className="space-y-4 pt-1 border-t border-zinc-200/80 dark:border-zinc-800/80">
              <div className="pt-3">
                <div className="flex items-baseline justify-between gap-2 mb-2">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      {variantConfig.primaryLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGuideOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-gold-300 hover:text-gold-200 underline underline-offset-4 cursor-pointer"
                    >
                      <Ruler className="w-3 h-3" />
                      <span>Length &amp; Lace Guide</span>
                    </button>
                  </div>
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
                            ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                            : 'bg-obsidian-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-zinc-950 dark:hover:text-white'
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
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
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
                              ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                              : 'bg-obsidian-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-zinc-950 dark:hover:text-white'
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
            <div className="space-y-4 pt-3 border-t border-zinc-200/80 dark:border-zinc-800/80">
              {resolvedColors.length > 0 && (
                <div>
                  <div className="flex items-baseline justify-between gap-2 mb-2">
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Color / Shade</span>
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
                              ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                              : 'bg-obsidian-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-zinc-950 dark:hover:text-white'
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
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Density</span>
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
                              ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                              : 'bg-obsidian-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-zinc-950 dark:hover:text-white'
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

          {effectiveProduct.tags?.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
              <span>Tags:</span>
              {effectiveProduct.tags.map((tag) =>
                onSearchTag ? (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSearchTag(tag)}
                    className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 text-zinc-700 dark:text-zinc-300 hover:border-gold-500/60 hover:text-gold-300 transition-colors cursor-pointer"
                  >
                    {tag}
                  </button>
                ) : (
                  <span key={tag} className="text-zinc-600 dark:text-zinc-400">
                    {tag}
                  </span>
                ),
              )}
            </div>
          )}

          {/* Quantity, Add to Bag & WhatsApp Checkout */}
          <div className="pt-2 space-y-3">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-zinc-300 dark:border-zinc-700 rounded-lg bg-obsidian-900 h-12">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  disabled={maxAddable <= 0 || qty <= 1}
                  aria-label="Decrease quantity"
                  className="px-3.5 h-full text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center text-sm font-mono tabular-nums font-medium text-zinc-900 dark:text-white">
                  {maxAddable > 0 ? Math.min(qty, maxAddable) : 0}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(maxAddable, q + 1))}
                  disabled={maxAddable <= 0 || qty >= maxAddable}
                  aria-label="Increase quantity"
                  className="px-3.5 h-full text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={maxAddable <= 0 || isUnpublishedPreview}
                onClick={handleAdd}
                className={`flex-1 h-12 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  maxAddable <= 0 || isUnpublishedPreview
                    ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
                    : addedFlash
                    ? 'bg-emerald-600 text-white cursor-pointer'
                    : 'bg-gold-500 text-[#09090B] hover:bg-gold-400 cursor-pointer'
                }`}
              >
                {isUnpublishedPreview ? (
                  <span>Preview Only (Unpublished)</span>
                ) : addedFlash ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Added to Bag</span>
                  </>
                ) : availableStock <= 0 ? (
                  <span>Out of Stock</span>
                ) : maxAddable <= 0 ? (
                  <span>All Available Units in Bag</span>
                ) : (
                  <span>Add to Bag — {formatKes(activePriceKes * Math.min(qty, maxAddable))}</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleWishlist(effectiveProduct)}
                aria-pressed={isSaved}
                aria-label={isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
                title={isSaved ? 'Saved in Wishlist' : 'Save to Wishlist'}
                className={`w-12 h-12 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  isSaved
                    ? 'bg-gold-500/15 border-gold-400/70 text-gold-400'
                    : 'bg-obsidian-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-400/70 hover:text-gold-300'
                }`}
              >
                <Heart className={`w-4 h-4 ${isSaved ? 'fill-gold-400' : ''}`} />
              </button>
            </div>

            {usedInCartForSelection > 0 && (
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                You already have {usedInCartForSelection} unit{usedInCartForSelection === 1 ? '' : 's'} of{' '}
                {hasVariantStockMap ? 'this option' : 'this piece'} in your bag.
              </p>
            )}

            {availableStock <= 0 && !isUnpublishedPreview && (
              <form
                id="restock-alert-box"
                onSubmit={handleRestockSubmit}
                className="rounded-xl border border-gold-500/35 bg-obsidian-900 p-4 space-y-3 scroll-mt-24"
              >
                {alternativeInStockVariants.length > 0 && (
                  <div className="pb-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      In stock in other options — tap to switch:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {alternativeInStockVariants.map((alt) => (
                        <button
                          key={alt.sku}
                          type="button"
                          onClick={() => {
                            setPrimaryId(alt.primaryId);
                            if (alt.secondaryId) setSecondaryId(alt.secondaryId);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-[11px] font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                        >
                          {alt.label} · {formatKes(alt.unitPriceKes)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-2 text-xs font-semibold text-gold-200">
                  <Bell className="w-4 h-4 text-gold-400 shrink-0" />
                  <span>Notify me when back in stock</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAlertChannel('WHATSAPP')}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      alertChannel === 'WHATSAPP'
                        ? 'bg-gold-500/15 border-gold-500/60 text-gold-200'
                        : 'bg-obsidian-950 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlertChannel('EMAIL')}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      alertChannel === 'EMAIL'
                        ? 'bg-gold-500/15 border-gold-500/60 text-gold-200'
                        : 'bg-obsidian-950 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Email
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type={alertChannel === 'EMAIL' ? 'email' : 'tel'}
                    required
                    value={alertContact}
                    onChange={(e) => setAlertContact(e.target.value)}
                    placeholder={
                      alertChannel === 'EMAIL' ? 'you@example.com' : '0712 345 678'
                    }
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
                  />
                  <button
                    type="submit"
                    disabled={alertSaving}
                    className="px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {alertSaving ? 'Saving...' : 'Notify Me'}
                  </button>
                </div>
                {alertMessage && (
                  <p
                    className={`text-[11px] ${
                      alertMessage.tone === 'success' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {alertMessage.text}
                  </p>
                )}
              </form>
            )}

            <WhatsAppCheckoutPanel
              disabled={availableStock <= 0 || isUnpublishedPreview}
              settings={settings}
              items={[
                {
                  title: whatsappTitle,
                  sku: activeSku,
                  quantity: Math.min(Math.max(1, qty), Math.max(1, availableStock)),
                  unitPriceKes: activePriceKes,
                },
              ]}
            />
          </div>

          <div className="pt-5 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <div className="flex items-center gap-2 rounded-lg border border-gold-500/25 bg-gold-500/10 px-3 py-2 text-[11px] text-gold-100">
              <Clock className="w-3.5 h-3.5 text-gold-400 shrink-0" />
              <span>{dispatchEta.label}</span>
            </div>
            <div className="flex items-start gap-2.5 text-xs text-zinc-600 dark:text-zinc-400">
              <Truck className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-zinc-900 dark:text-white">Dispatched from {settings.storeLocation}</p>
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
        <section className="mt-20 pt-12 border-t border-zinc-200 dark:border-zinc-800">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl font-medium text-zinc-900 dark:text-white">
                Complete the Look
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                Matched by texture, lace construction, and stylist pairings
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {relatedProducts.map((item) => {
              const itemSaved = wishlistIds.includes(item.id);
              return (
                <article key={item.id} className="group flex flex-col">
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 group-hover:border-gold-500/45 mb-3">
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
                          : 'bg-obsidian-950/75 border-zinc-300/80 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 hover:border-gold-400/70 hover:text-gold-300'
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
                  className="text-left text-sm font-semibold text-zinc-900 dark:text-white group-hover:text-gold-300 mt-0.5 cursor-pointer"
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
      {/* Customer Reviews (Moderated) */}
      <section className="mt-16 pt-12 border-t border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-medium text-zinc-900 dark:text-white">Customer Reviews</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              {reviewStats ? (
                <span className="inline-flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 fill-gold-400 text-gold-400" />
                  <span className="font-mono text-gold-300 font-semibold">{reviewStats.average}</span>
                  <span>
                    out of 5 ({reviewStats.count} approved{' '}
                    {reviewStats.count === 1 ? 'review' : 'reviews'})
                  </span>
                </span>
              ) : (
                'Be the first to share your experience with this unit.'
              )}
            </p>
          </div>
          {!isUnpublishedPreview && (
            <button
              type="button"
              onClick={() => setReviewFormOpen((v) => !v)}
              className="px-4 py-2 rounded-lg border border-gold-500/50 bg-gold-500/10 text-xs font-semibold text-gold-300 hover:bg-gold-500/20 cursor-pointer self-start sm:self-auto"
            >
              {reviewFormOpen ? 'Cancel' : 'Write a Review'}
            </button>
          )}
        </div>

        {reviewNotice && (
          <div
            role="status"
            className={`px-4 py-3 rounded-lg border text-xs ${
              reviewNotice.tone === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-800 dark:text-rose-200'
            }`}
          >
            {reviewNotice.text}
          </div>
        )}

        {reviewFormOpen && (
          <form
            onSubmit={handleReviewSubmit}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-5 space-y-4 max-w-2xl"
          >
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-700 dark:text-zinc-300 font-medium mr-1">Rating:</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setReviewRating(n)}
                  aria-label={`Rate ${n} stars`}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={`w-5 h-5 ${
                      n <= reviewRating ? 'fill-gold-400 text-gold-400' : 'text-zinc-600'
                    }`}
                  />
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={reviewAuthor}
                onChange={(e) => setReviewAuthor(e.target.value)}
                placeholder="Your name"
                className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
              />
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={reviewTitle}
                onChange={(e) => setReviewTitle(e.target.value)}
                placeholder="Short review headline"
                className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
              />
            </div>
            <textarea
              rows={3}
              required
              minLength={8}
              maxLength={800}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Share details on lace blend, density, shedding, or delivery experience..."
              className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-zinc-500">
                Reviews are published after moderation by the HaibaHair team.
              </p>
              <button
                type="submit"
                disabled={reviewSubmitting}
                className="px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {reviewSubmitting ? 'Submitting...' : 'Submit Review'}
              </button>
            </div>
          </form>
        )}

        {loadingReviews ? (
          <p className="text-xs text-zinc-500">Loading reviews...</p>
        ) : reviews.length === 0 ? (
          <p className="text-xs text-zinc-500">No published reviews yet for this unit.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <article
                key={rev.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <Star
                        key={idx}
                        className={`w-3.5 h-3.5 ${
                          idx < rev.rating ? 'fill-gold-400 text-gold-400' : 'text-zinc-700'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    {formatDateTime(rev.createdAt)}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">{rev.title}</h3>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">{rev.comment}</p>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 pt-1">
                  {rev.authorName}
                  {rev.verifiedPurchase && (
                    <span className="ml-2 text-emerald-700 dark:text-emerald-300 font-medium">· Verified Buyer</span>
                  )}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

      <LengthLaceGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {/* Sticky Mobile Bottom Purchase Bar */}
      {!isUnpublishedPreview && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-200 dark:border-zinc-800 bg-obsidian-950/95 backdrop-blur-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
              {selectedVariant.variantLabel || effectiveProduct.title}
            </p>
            <p className="text-sm font-mono tabular-nums font-semibold text-gold-300">
              {formatKes(activePriceKes)}
            </p>
          </div>
          {availableStock <= 0 ? (
            <button
              type="button"
              onClick={() => {
                document
                  .getElementById('restock-alert-box')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className="min-h-[42px] px-4 py-2.5 rounded-lg border border-gold-500/55 bg-gold-500/15 text-gold-200 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Notify Me</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={maxAddable <= 0}
              onClick={handleAdd}
              className={`min-h-[42px] px-5 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                maxAddable <= 0
                  ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
                  : addedFlash
                  ? 'bg-emerald-600 text-white cursor-pointer'
                  : 'bg-gold-500 text-[#09090B] hover:bg-gold-400 cursor-pointer'
              }`}
            >
              {addedFlash ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Added</span>
                </>
              ) : maxAddable <= 0 ? (
                <span>Max in Bag</span>
              ) : (
                <span>Add to Bag</span>
              )}
            </button>
          )}
        </div>
      )}
    </main>
  );
}
