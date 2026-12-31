import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { formatUserError, getErrorFields } from '../../lib/errors';
import {
  generateUniqueSku,
  isSafeHttpOrAssetUrl,
  slugify,
} from '../../lib/format';
import { productUpsertSchema, validateSafe } from '../../lib/validation';
import {
  CAP_SIZE_PRESETS,
  COLOR_PRESETS,
  DENSITY_PRESETS,
  HAIR_ORIGIN_PRESETS,
  LACE_TYPE_PRESETS,
  LENGTH_PRESETS,
  TEXTURE_PRESETS,
  buildSpecsSummaryLine,
} from '../../lib/hairAttributes';
import { uploadProductImage } from '../../lib/imageUpload';
import { PRODUCT_CATEGORIES } from '../../lib/seedData';
import type {
  Product as CommerceProduct,
  ProductStatus,
  ProductUpsertPayload,
} from '../../../types/commerce';
import { listAllProductVariants } from '../../lib/variants';
import type { Product as StoreProduct } from '../../lib/types';
import { ProductMedia } from '../ProductMedia';

interface AdminProductFormProps {
  existingProduct?: CommerceProduct;
  duplicateFrom?: CommerceProduct;
  allProducts: CommerceProduct[];
  onSave: (payload: ProductUpsertPayload, existingId?: string) => Promise<void>;
  onCancel: () => void;
}

export function AdminProductForm({
  existingProduct,
  duplicateFrom,
  allProducts,
  onSave,
  onCancel,
}: AdminProductFormProps) {
  const source = existingProduct || duplicateFrom;
  const isNew = !existingProduct;
  const [title, setTitle] = useState(
    existingProduct
      ? existingProduct.title
      : duplicateFrom
      ? `${duplicateFrom.title} (Copy)`
      : '',
  );
  const [slug, setSlug] = useState(existingProduct?.slug || '');
  const [slugEdited, setSlugEdited] = useState(Boolean(existingProduct));
  const [category, setCategory] = useState(source?.category || 'Lace Wigs');
  const [sku, setSku] = useState(
    () =>
      existingProduct?.sku ||
      generateUniqueSku(
        source?.category || 'Lace Wigs',
        allProducts.map((p) => p.sku),
      ),
  );
  const [skuEdited, setSkuEdited] = useState(Boolean(existingProduct));

  const [tags, setTags] = useState<string[]>(source?.tags || []);
  const [tagInput, setTagInput] = useState('');

  const [price, setPrice] = useState(source?.price ?? 0);
  const [compareAtPrice, setCompareAtPrice] = useState(source?.compareAtPrice ?? 0);
  const [costPriceKes, setCostPriceKes] = useState(source?.costPriceKes ?? 0);
  const [stock, setStock] = useState(existingProduct ? existingProduct.stock : duplicateFrom ? 0 : 10);
  const [trackVariantStock, setTrackVariantStock] = useState(
    Boolean(source?.variantStock && Object.keys(source.variantStock).length > 0),
  );
  const [variantStockMap, setVariantStockMap] = useState<Record<string, number>>(
    existingProduct?.variantStock ? { ...existingProduct.variantStock } : {},
  );
  const [lowStockThreshold, setLowStockThreshold] = useState(
    source?.lowStockThreshold ?? 5,
  );
  const [status, setStatus] = useState<ProductStatus>(
    existingProduct ? existingProduct.status : duplicateFrom ? 'DRAFT' : 'ACTIVE',
  );
  const [featured, setFeatured] = useState(existingProduct ? existingProduct.featured : false);

  const [shortDescription, setShortDescription] = useState(source?.shortDescription || '');
  const [description, setDescription] = useState(source?.description || '');
  const [details, setDetails] = useState(source?.details || '');

  // Structured hair attributes
  const [lengths, setLengths] = useState<string[]>(source?.lengths || []);
  const [customLength, setCustomLength] = useState('');
  const [colors, setColors] = useState<string[]>(source?.colors || []);
  const [customColor, setCustomColor] = useState('');
  const [densities, setDensities] = useState<string[]>(source?.densities || []);
  const [customDensity, setCustomDensity] = useState('');
  const [texture, setTexture] = useState(source?.texture || '');
  const [laceType, setLaceType] = useState(source?.laceType || '');
  const [hairOrigin, setHairOrigin] = useState(source?.hairOrigin || '');
  const [capSize, setCapSize] = useState(source?.capSize || '');

  const [primaryImageUrl, setPrimaryImageUrl] = useState(source?.images?.[0] || '');
  const [galleryUrls, setGalleryUrls] = useState<string[]>(source?.images?.slice(1) || []);
  const [newGalleryUrl, setNewGalleryUrl] = useState('');
  const [primaryPreviewFailed, setPrimaryPreviewFailed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [mediaError, setMediaError] = useState('');

  const [relatedProductIds, setRelatedProductIds] = useState<string[]>(
    (source?.relatedProductIds || []).slice(0, 6),
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const clearFieldError = (...keys: string[]) => {
    setFieldErrors((prev) => {
      if (keys.every((k) => !(k in prev))) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
  };

  const fieldRing = (key: string) =>
    fieldErrors[key]
      ? 'border-rose-500/70 focus:ring-rose-500/35 focus:border-rose-400'
      : 'border-zinc-300 dark:border-zinc-700 focus:ring-gold-500/35 focus:border-gold-500';

  const renderFieldError = (key: string) =>
    fieldErrors[key] ? (
      <p role="alert" className="mt-1 text-[11px] text-rose-700 dark:text-rose-300 leading-snug">
        {fieldErrors[key]}
      </p>
    ) : null;

  const categoryOptions = useMemo(() => {
    const base = PRODUCT_CATEGORIES.filter((c) => c !== 'All');
    if (category && !base.includes(category)) {
      return [...base, category];
    }
    return base;
  }, [category]);

  const otherProducts = allProducts.filter(
    (p) => p.id !== existingProduct?.id && p.status !== 'ARCHIVED',
  );

  const { variantChoices, totalVariantCount } = useMemo(() => {
    const previewProduct: StoreProduct = {
      id: existingProduct?.id || 'draft',
      title: title || 'Draft',
      slug: slug || 'draft',
      sku: (sku || 'HH-SKU-001').toUpperCase(),
      category,
      tags,
      priceKes: Number(price) || 0,
      compareAtKes: Number(compareAtPrice) || 0,
      stock: Number(stock) || 0,
      lowStockThreshold: Number(lowStockThreshold) || 0,
      published: status === 'ACTIVE',
      featured,
      archived: status === 'ARCHIVED',
      description,
      details,
      imageUrl: primaryImageUrl,
      pinnedRelatedIds: relatedProductIds,
      visualKey: category.toLowerCase(),
      lengths,
      colors,
      densities,
      texture,
      laceType,
      hairOrigin,
      capSize,
    };
    const all = listAllProductVariants(previewProduct);
    return {
      variantChoices: all.slice(0, 40),
      totalVariantCount: all.length,
    };
  }, [
    existingProduct?.id,
    title,
    slug,
    sku,
    category,
    tags,
    price,
    compareAtPrice,
    stock,
    lowStockThreshold,
    status,
    featured,
    description,
    details,
    primaryImageUrl,
    relatedProductIds,
    lengths,
    colors,
    densities,
    texture,
    laceType,
    hairOrigin,
    capSize,
  ]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    clearFieldError('title');
    if (!slugEdited) {
      setSlug(slugify(val));
      clearFieldError('slug');
    }
  };

  const handleCategoryChange = (nextCategory: string) => {
    setCategory(nextCategory);
    clearFieldError('category');
    if (isNew && !skuEdited) {
      setSku(
        generateUniqueSku(
          nextCategory,
          allProducts.map((p) => p.sku),
        ),
      );
      clearFieldError('sku');
    }
  };

  const handleGenerateSku = () => {
    const existing = allProducts
      .filter((p) => p.id !== existingProduct?.id)
      .map((p) => p.sku);
    const nextSku = generateUniqueSku(category, existing);
    setSku(nextSku);
    setSkuEdited(false);
    clearFieldError('sku');
    setErrorMsg('');
  };

  const addTag = (raw: string) => {
    const cleaned = raw
      .split(',')
      .map((t) => t.trim().toLowerCase().slice(0, 40))
      .filter(Boolean);
    if (cleaned.length === 0) return;
    setTags((prev) => {
      const merged = [...prev];
      for (const item of cleaned) {
        if (!merged.includes(item) && merged.length < 10) {
          merged.push(item);
        }
      }
      return merged;
    });
    setTagInput('');
  };

  const handleImageFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0 || uploadingImages) return;

    const existingCount = [primaryImageUrl.trim(), ...galleryUrls].filter(Boolean).length;
    const remainingSlots = Math.max(0, 8 - existingCount);
    if (remainingSlots <= 0) {
      const msg = 'Maximum of 8 images reached (1 primary + 7 gallery). Remove an image before uploading more.';
      setMediaError(msg);
      setErrorMsg(msg);
      return;
    }

    const batch = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      const msg = `Only uploading the first ${remainingSlots} image(s) to stay within the 8-image limit.`;
      setMediaError(msg);
      setErrorMsg(msg);
    } else {
      setMediaError('');
      setErrorMsg('');
    }

    setUploadingImages(true);
    setUploadProgress(0);
    const folderSlug = slugify(slug || title) || 'catalog';
    let needsPrimary = !primaryImageUrl.trim();
    const errors: string[] = [];

    try {
      for (let i = 0; i < batch.length; i += 1) {
        const file = batch[i];
        setUploadStatusText(`Uploading ${i + 1} of ${batch.length}: ${file.name}`);
        try {
          const url = await uploadProductImage(file, folderSlug, (pct) => {
            const overall = Math.round(((i + pct / 100) / batch.length) * 100);
            setUploadProgress(overall);
          });
          if (needsPrimary) {
            setPrimaryPreviewFailed(false);
            setPrimaryImageUrl(url);
            needsPrimary = false;
          } else {
            setGalleryUrls((prev) => (prev.length < 7 ? [...prev, url] : prev));
          }
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `Failed to upload ${file.name}.`);
        }
      }

      if (errors.length > 0) {
        setMediaError(errors[0]);
        setErrorMsg(errors[0]);
      }
    } finally {
      setUploadingImages(false);
      setUploadStatusText('');
      setUploadProgress(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (e.dataTransfer.files?.length) {
      void handleImageFiles(e.dataTransfer.files);
    }
  };

  const handleAddGalleryUrl = () => {
    const url = newGalleryUrl.trim();
    if (!url) return;
    if (url.length > 500) {
      const msg = 'Image URL must be 500 characters or fewer.';
      setMediaError(msg);
      setErrorMsg(msg);
      return;
    }
    if (!isSafeHttpOrAssetUrl(url)) {
      const msg = 'Image URL must be https://, http://, /images/<file>.jpg, or /src/assets/images/<file>.jpg (lowercase extension, no spaces).';
      setMediaError(msg);
      setErrorMsg(msg);
      return;
    }
    if (!primaryImageUrl.trim()) {
      setMediaError('');
      setErrorMsg('');
      setPrimaryPreviewFailed(false);
      setPrimaryImageUrl(url);
      setNewGalleryUrl('');
      return;
    }
    if (galleryUrls.length >= 7) {
      const msg = 'Up to 8 total images (1 primary + 7 gallery) are allowed.';
      setMediaError(msg);
      setErrorMsg(msg);
      return;
    }
    setMediaError('');
    setErrorMsg('');
    setGalleryUrls((prev) => [...prev, url]);
    setNewGalleryUrl('');
  };

  const moveGalleryItem = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= galleryUrls.length) return;
    setGalleryUrls((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const promoteGalleryItemToPrimary = (idx: number) => {
    const chosen = galleryUrls[idx];
    if (!chosen) return;
    const oldPrimary = primaryImageUrl.trim();
    setGalleryUrls((prev) => {
      const rest = prev.filter((_, i) => i !== idx);
      return oldPrimary ? [oldPrimary, ...rest] : rest;
    });
    setPrimaryPreviewFailed(false);
    setPrimaryImageUrl(chosen);
  };

  const toggleRelated = (id: string) => {
    setRelatedProductIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 6
        ? [...prev, id]
        : prev,
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setMediaError('');
    setFieldErrors({});

    const cleanSlug = slugify(slug || title);
    const cleanSku = sku.trim().toUpperCase();
    const allImages = [primaryImageUrl.trim(), ...galleryUrls.map((u) => u.trim())].filter(Boolean);

    // Flush any unsubmitted chip text
    const finalTags = [...tags];
    if (tagInput.trim()) {
      const extra = tagInput.trim().toLowerCase().slice(0, 40);
      if (!finalTags.includes(extra) && finalTags.length < 10) finalTags.push(extra);
    }

    const duplicateSkuOwner = allProducts.find(
      (p) => p.id !== existingProduct?.id && p.sku.toUpperCase() === cleanSku,
    );
    if (duplicateSkuOwner) {
      const msg = `SKU "${cleanSku}" is already used by "${duplicateSkuOwner.title}". Choose a unique SKU.`;
      setErrorMsg(msg);
      setFieldErrors({ sku: msg });
      return;
    }

    const cleanedVariantStock: Record<string, number> = {};
    if (trackVariantStock) {
      for (const variant of variantChoices) {
        const key = variant.sku.trim().toUpperCase();
        if (/^[A-Z0-9\-_]{1,64}$/.test(key)) {
          cleanedVariantStock[key] = Math.max(0, Math.round(Number(variantStockMap[key] ?? 0)));
        }
      }
    }
    const rawVariantSum = Object.values(cleanedVariantStock).reduce((sum, n) => sum + n, 0);
    if (trackVariantStock && rawVariantSum > 100_000) {
      const msg = `Combined variant stock (${rawVariantSum.toLocaleString()}) exceeds the 100,000 unit limit.`;
      setErrorMsg(msg);
      setFieldErrors({ stock: msg });
      return;
    }

    const effectiveStock =
      trackVariantStock && Object.keys(cleanedVariantStock).length > 0
        ? rawVariantSum
        : Math.round(Number(stock) || 0);
    const hadVariantStock = Boolean(
      existingProduct?.variantStock && Object.keys(existingProduct.variantStock).length > 0,
    );
    const variantStockField: { variantStock?: Record<string, number> } =
      trackVariantStock && Object.keys(cleanedVariantStock).length > 0
        ? { variantStock: cleanedVariantStock }
        : hadVariantStock
        ? { variantStock: {} }
        : {};

    const candidate: ProductUpsertPayload = {
      title: title.trim(),
      slug: cleanSlug,
      sku: cleanSku,
      category,
      tags: finalTags,
      price: Math.round(Number(price)),
      compareAtPrice: Math.round(Number(compareAtPrice) || 0),
      costPriceKes: Math.max(0, Math.round(Number(costPriceKes) || 0)),
      stock: effectiveStock,
      ...variantStockField,
      lowStockThreshold: Math.round(Number(lowStockThreshold) || 0),
      status,
      featured: status === 'ARCHIVED' ? false : featured,
      shortDescription: shortDescription.trim(),
      description: description.trim(),
      details: details.trim(),
      images: allImages,
      relatedProductIds: relatedProductIds.slice(0, 6),
      visualKey: existingProduct?.visualKey || category.toLowerCase(),
      lengths: lengths.slice(0, 12),
      colors: colors.slice(0, 12),
      densities: densities.slice(0, 8),
      texture: texture.trim(),
      laceType: laceType.trim(),
      hairOrigin: hairOrigin.trim(),
      capSize: capSize.trim(),
    };

    const validated = validateSafe(productUpsertSchema, candidate);
    if (!validated.ok) {
      setErrorMsg(validated.message);
      setFieldErrors(validated.fieldErrors);
      const imageErrKey = Object.keys(validated.fieldErrors).find(
        (k) => k === 'images' || k.startsWith('images.'),
      );
      if (imageErrKey) {
        setMediaError(validated.fieldErrors[imageErrKey] || validated.message);
      }
      return;
    }

    setSaving(true);
    try {
      await onSave(validated.data, existingProduct?.id);
    } catch (err) {
      const serverFields = getErrorFields(err);
      if (Object.keys(serverFields).length > 0) {
        setFieldErrors(serverFields);
        const imageErrKey = Object.keys(serverFields).find(
          (k) => k === 'images' || k.startsWith('images.'),
        );
        if (imageErrKey) {
          setMediaError(serverFields[imageErrKey]);
        }
      }
      setErrorMsg(formatUserError(err, 'Unable to save product.'));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-gold-300 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Products</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            {isNew ? 'Add New Product' : `Edit ${existingProduct?.title}`}
          </h1>
        </div>

        <button
          type="submit"
          disabled={saving || uploadingImages}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : uploadingImages ? 'Uploading...' : 'Save & Revalidate'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Form Column */}
        <div className="lg:col-span-8 space-y-5 bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">Product Title</label>
            <input
              type="text"
              required
              aria-invalid={Boolean(fieldErrors.title)}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder='22" Body Wave HD Lace Unit'
              className={`w-full px-3.5 py-2.5 rounded-lg border bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('title')}`}
            />
            {renderFieldError('title')}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                URL Slug (auto-generated)
              </label>
              <input
                type="text"
                required
                aria-invalid={Boolean(fieldErrors.slug)}
                value={slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSlug(e.target.value);
                  clearFieldError('slug');
                }}
                className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('slug')}`}
              />
              {renderFieldError('slug')}
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Unique SKU {isNew && !skuEdited ? '(auto-generated)' : ''}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  aria-invalid={Boolean(fieldErrors.sku)}
                  value={sku}
                  onChange={(e) => {
                    setSkuEdited(true);
                    setSku(e.target.value.toUpperCase());
                    clearFieldError('sku');
                  }}
                  placeholder="HH-WIG-002"
                  className={`flex-1 min-w-0 px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('sku')}`}
                />
                <button
                  type="button"
                  onClick={handleGenerateSku}
                  title="Generate a unique SKU"
                  aria-label="Generate unique SKU"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-gold-300 hover:border-gold-500 hover:bg-gold-500/10 cursor-pointer shrink-0 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Generate</span>
                </button>
              </div>
              {renderFieldError('sku')}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">Category</label>
              <select
                aria-invalid={Boolean(fieldErrors.category)}
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('category')}`}
              >
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {renderFieldError('category')}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Tags (press Enter to add)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      addTag(tagInput);
                    }
                  }}
                  placeholder="hd-lace, executive"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
                <button
                  type="button"
                  onClick={() => addTag(tagInput)}
                  className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-[11px] font-mono text-gold-300"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                        aria-label={`Remove tag ${tag}`}
                        className="text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Short Description (summary line)
            </label>
            <input
              type="text"
              maxLength={280}
              aria-invalid={Boolean(fieldErrors.shortDescription)}
              value={shortDescription}
              onChange={(e) => {
                setShortDescription(e.target.value);
                clearFieldError('shortDescription');
              }}
              placeholder="Signature 180% density body wave unit with pre-plucked HD lace."
              className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('shortDescription')}`}
            />
            {renderFieldError('shortDescription')}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Full Description
            </label>
            <textarea
              rows={4}
              aria-invalid={Boolean(fieldErrors.description)}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                clearFieldError('description');
              }}
              className={`w-full px-3.5 py-2.5 rounded-lg border bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('description')}`}
            />
            {renderFieldError('description')}
          </div>

          {/* Hair Attributes Section */}
          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Hair Attributes &amp; Specifications</h2>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  Select available lengths, shades, density, and texture/style shown on the product page.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const summary = buildSpecsSummaryLine({
                    lengths,
                    densities,
                    texture,
                    laceType,
                    colors,
                    hairOrigin,
                    capSize,
                  });
                  if (summary) setDetails(summary);
                }}
                className="px-3 py-1.5 rounded-md border border-gold-500/40 bg-gold-500/10 text-[11px] font-medium text-gold-300 hover:bg-gold-500/20 cursor-pointer shrink-0"
              >
                Auto-fill Specs Line
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Texture / Styling
                </label>
                <input
                  list="haiba-texture-options"
                  value={texture}
                  onChange={(e) => setTexture(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. Body Wave, Straight, Curly"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
                <datalist id="haiba-texture-options">
                  {TEXTURE_PRESETS.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Lace / Construction
                </label>
                <input
                  list="haiba-lace-options"
                  value={laceType}
                  onChange={(e) => setLaceType(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. 13×4 HD Frontal"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
                <datalist id="haiba-lace-options">
                  {LACE_TYPE_PRESETS.map((l) => (
                    <option key={l} value={l} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Hair Origin / Quality
                </label>
                <input
                  list="haiba-origin-options"
                  value={hairOrigin}
                  onChange={(e) => setHairOrigin(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. 100% Virgin Human Hair"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
                <datalist id="haiba-origin-options">
                  {HAIR_ORIGIN_PRESETS.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Cap Size / Fit
                </label>
                <input
                  list="haiba-cap-options"
                  value={capSize}
                  onChange={(e) => setCapSize(e.target.value)}
                  maxLength={60}
                  placeholder='e.g. Medium (22"–22.5")'
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
                <datalist id="haiba-cap-options">
                  {CAP_SIZE_PRESETS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Lengths (inches) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Lengths in Inches ({lengths.length}/12)
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LENGTH_PRESETS.map((len) => {
                  const selected = lengths.includes(len);
                  return (
                    <button
                      key={len}
                      type="button"
                      onClick={() =>
                        setLengths((prev) =>
                          selected
                            ? prev.filter((x) => x !== len)
                            : prev.length < 12
                            ? [...prev, len]
                            : prev,
                        )
                      }
                      className={`px-2.5 py-1 rounded-md text-xs font-mono border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                          : 'bg-obsidian-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-gold-500/60'
                      }`}
                    >
                      {len}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customLength}
                  onChange={(e) => setCustomLength(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const v = customLength.trim().slice(0, 24);
                      if (v && !lengths.includes(v) && lengths.length < 12) {
                        setLengths((prev) => [...prev, v]);
                      }
                      setCustomLength('');
                    }
                  }}
                  placeholder='Custom length (e.g. 32" or 18/20/22")'
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = customLength.trim().slice(0, 24);
                    if (v && !lengths.includes(v) && lengths.length < 12) {
                      setLengths((prev) => [...prev, v]);
                    }
                    setCustomLength('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
              {lengths.some((l) => !(LENGTH_PRESETS as readonly string[]).includes(l)) && (
                <div className="flex flex-wrap gap-1.5">
                  {lengths
                    .filter((l) => !(LENGTH_PRESETS as readonly string[]).includes(l))
                    .map((l) => (
                      <span
                        key={l}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gold-500/15 border border-gold-500/40 text-[11px] font-mono text-gold-200"
                      >
                        <span>{l}</span>
                        <button
                          type="button"
                          onClick={() => setLengths((prev) => prev.filter((x) => x !== l))}
                          aria-label={`Remove length ${l}`}
                          className="cursor-pointer hover:text-zinc-950 dark:hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* Density */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Hair Density ({densities.length}/8)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {DENSITY_PRESETS.map((d) => {
                  const selected = densities.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        setDensities((prev) =>
                          selected
                            ? prev.filter((x) => x !== d)
                            : prev.length < 8
                            ? [...prev, d]
                            : prev,
                        )
                      }
                      className={`px-2.5 py-1 rounded-md text-xs font-mono border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                          : 'bg-obsidian-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-gold-500/60'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customDensity}
                  onChange={(e) => setCustomDensity(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const v = customDensity.trim().slice(0, 24);
                      if (v && !densities.includes(v) && densities.length < 8) {
                        setDensities((prev) => [...prev, v]);
                      }
                      setCustomDensity('');
                    }
                  }}
                  placeholder="Custom density (e.g. 300%)"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = customDensity.trim().slice(0, 24);
                    if (v && !densities.includes(v) && densities.length < 8) {
                      setDensities((prev) => [...prev, v]);
                    }
                    setCustomDensity('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
              {densities.some((d) => !(DENSITY_PRESETS as readonly string[]).includes(d)) && (
                <div className="flex flex-wrap gap-1.5">
                  {densities
                    .filter((d) => !(DENSITY_PRESETS as readonly string[]).includes(d))
                    .map((d) => (
                      <span
                        key={d}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gold-500/15 border border-gold-500/40 text-[11px] font-mono text-gold-200"
                      >
                        <span>{d}</span>
                        <button
                          type="button"
                          onClick={() => setDensities((prev) => prev.filter((x) => x !== d))}
                          aria-label={`Remove density ${d}`}
                          className="cursor-pointer hover:text-zinc-950 dark:hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* Colors / Shades */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Available Colors / Shades ({colors.length}/12)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {COLOR_PRESETS.map((c) => {
                  const selected = colors.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        setColors((prev) =>
                          selected
                            ? prev.filter((x) => x !== c)
                            : prev.length < 12
                            ? [...prev, c]
                            : prev,
                        )
                      }
                      className={`px-2.5 py-1 rounded-md text-xs border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-gold-500 border-gold-500 text-[#09090B] font-semibold'
                          : 'bg-obsidian-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-gold-500/60'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customColor}
                  onChange={(e) => setCustomColor(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const v = customColor.trim().slice(0, 48);
                      if (v && !colors.includes(v) && colors.length < 12) {
                        setColors((prev) => [...prev, v]);
                      }
                      setCustomColor('');
                    }
                  }}
                  placeholder="Custom shade (e.g. Ombre 1B/30)"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = customColor.trim().slice(0, 48);
                    if (v && !colors.includes(v) && colors.length < 12) {
                      setColors((prev) => [...prev, v]);
                    }
                    setCustomColor('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
              {colors.some((c) => !(COLOR_PRESETS as readonly string[]).includes(c)) && (
                <div className="flex flex-wrap gap-1.5">
                  {colors
                    .filter((c) => !(COLOR_PRESETS as readonly string[]).includes(c))
                    .map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gold-500/15 border border-gold-500/40 text-[11px] text-gold-200"
                      >
                        <span>{c}</span>
                        <button
                          type="button"
                          onClick={() => setColors((prev) => prev.filter((x) => x !== c))}
                          aria-label={`Remove color ${c}`}
                          className="cursor-pointer hover:text-zinc-950 dark:hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Specifications Line
            </label>
            <input
              type="text"
              aria-invalid={Boolean(fieldErrors.details)}
              value={details}
              onChange={(e) => {
                setDetails(e.target.value);
                clearFieldError('details');
              }}
              placeholder="22 inches · 180% density · 13×4 HD lace · 100% Virgin Human Hair"
              className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('details')}`}
            />
            {renderFieldError('details')}
          </div>

          {/* Media Section */}
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Media</h2>
              <span className="text-[11px] text-zinc-500 font-mono">
                {[primaryImageUrl.trim(), ...galleryUrls].filter(Boolean).length}/8 images
              </span>
            </div>

            {/* Drag & Drop Firebase Storage Uploader (input kept outside clickable div to avoid recursive click bubbling) */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif"
              multiple
              className="hidden"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleImageFiles(e.target.files);
                }
              }}
            />
            <div
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!uploadingImages) setIsDraggingOver(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!uploadingImages && !isDraggingOver) setIsDraggingOver(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.currentTarget === e.target) setIsDraggingOver(false);
              }}
              onDrop={handleDropFiles}
              onClick={() => {
                if (!uploadingImages) fileInputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !uploadingImages) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              aria-label="Upload product images"
              className={`rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
                uploadingImages
                  ? 'border-gold-500/60 bg-gold-500/10 cursor-wait'
                  : isDraggingOver
                  ? 'border-gold-400 bg-gold-500/15 cursor-copy'
                  : 'border-zinc-300 dark:border-zinc-700 bg-obsidian-950 hover:border-gold-500/70 hover:bg-obsidian-900/60 cursor-pointer'
              }`}
            >
              {uploadingImages ? (
                <div className="space-y-2.5 max-w-xs mx-auto">
                  <Loader2 className="w-6 h-6 text-gold-400 animate-spin mx-auto" />
                  <p className="text-xs font-medium text-gold-200 truncate">{uploadStatusText}</p>
                  <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-gold-400 transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400">{uploadProgress}%</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <ImagePlus className="w-6 h-6 text-gold-400 mx-auto" />
                  <p className="text-xs font-medium text-zinc-900 dark:text-white">
                    Drag &amp; drop product photos here, or{' '}
                    <span className="text-gold-300 underline underline-offset-2">click to browse</span>
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    JPG, PNG, WebP, or AVIF · Up to 5 MB each · Saves directly to Firebase Storage
                  </p>
                </div>
              )}
            </div>

            {mediaError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <span className="flex-1 leading-relaxed">{mediaError}</span>
                <button
                  type="button"
                  onClick={() => setMediaError('')}
                  aria-label="Dismiss image error"
                  className="text-rose-700 dark:text-rose-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Primary Image URL
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={primaryImageUrl}
                  onChange={(e) => {
                    setPrimaryPreviewFailed(false);
                    setPrimaryImageUrl(e.target.value);
                  }}
                  placeholder="https://... or /images/your-photo.jpg"
                  className="flex-1 min-w-0 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
                {primaryImageUrl.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setPrimaryPreviewFailed(false);
                      setPrimaryImageUrl('');
                    }}
                    aria-label="Clear primary image URL"
                    className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-400 hover:text-rose-400 hover:border-rose-500/40 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Additional Gallery URLs (optional)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newGalleryUrl}
                  onChange={(e) => setNewGalleryUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddGalleryUrl();
                    }
                  }}
                  placeholder="https://... or /images/side-view.jpg"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-mono text-zinc-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleAddGalleryUrl}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add URL</span>
                </button>
              </div>
              {galleryUrls.length > 0 && (
                <ul className="mt-2.5 space-y-2">
                  {galleryUrls.map((url, idx) => (
                    <li
                      key={`${url}-${idx}`}
                      className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                    >
                      <div className="w-10 h-10 rounded overflow-hidden bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 shrink-0">
                        <ProductMedia src={url} alt={`Gallery ${idx + 1}`} category={category} />
                      </div>
                      <span className="flex-1 min-w-0 font-mono text-zinc-700 dark:text-zinc-300 truncate">{url}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => promoteGalleryItemToPrimary(idx)}
                          title="Make primary image"
                          aria-label={`Make gallery image ${idx + 1} primary`}
                          className="p-1.5 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-gold-300 hover:border-gold-500/50 cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveGalleryItem(idx, -1)}
                          title="Move up"
                          aria-label={`Move gallery image ${idx + 1} up`}
                          className="p-1.5 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === galleryUrls.length - 1}
                          onClick={() => moveGalleryItem(idx, 1)}
                          title="Move down"
                          aria-label={`Move gallery image ${idx + 1} down`}
                          className="p-1.5 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setGalleryUrls((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-rose-400 hover:border-rose-500/40 cursor-pointer"
                          aria-label="Remove gallery URL"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-zinc-500 mt-1.5">
                Accepts <span className="font-mono">https://</span> CDN/cloud links (Firebase Storage, Cloudinary), or flat repo images at <span className="font-mono">/images/photo.jpg</span> (Vercel) and <span className="font-mono">/src/assets/images/photo.jpg</span>.
              </p>
            </div>
          </div>

          {/* Related Products Picker (max 6) */}
          {otherProducts.length > 0 && (
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Pinned Related Products ({relatedProductIds.length}/6)
                </p>
                <span className="text-[11px] text-zinc-500">
                  Falls back to category/tag matching if empty
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {otherProducts.map((item) => {
                  const checked = relatedProductIds.includes(item.id);
                  const disabled = !checked && relatedProductIds.length >= 6;
                  return (
                    <label
                      key={item.id}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs ${
                        checked
                          ? 'border-gold-500 bg-gold-500/15 text-gold-200 cursor-pointer'
                          : disabled
                          ? 'border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-zinc-600 cursor-not-allowed'
                          : 'border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-zinc-700 dark:text-zinc-300 hover:border-zinc-700 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleRelated(item.id)}
                        className="accent-gold-500"
                      />
                      <span className="truncate">{item.title}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Preview & Publishing Column */}
        <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
          <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Live Preview</h2>
            <div className="aspect-[4/3] rounded-lg overflow-hidden bg-obsidian-950 border border-zinc-200 dark:border-zinc-800">
              <ProductMedia
                src={primaryImageUrl}
                alt={title || 'Product preview'}
                visualKey={category.toLowerCase()}
                category={category}
                onImageError={setPrimaryPreviewFailed}
              />
            </div>
            {primaryImageUrl.trim() && primaryPreviewFailed && (
              <p className="text-[11px] text-rose-700 dark:text-rose-300 leading-snug">
                Could not load this image URL. Confirm the link is publicly reachable or matches a file in <span className="font-mono">/images/</span>.
              </p>
            )}
            {galleryUrls.length > 0 && (
              <div className="grid grid-cols-4 gap-2">
                {galleryUrls.slice(0, 7).map((url, i) => (
                  <button
                    key={`${url}-${i}`}
                    type="button"
                    onClick={() => promoteGalleryItemToPrimary(i)}
                    title="Click to set as primary"
                    className="aspect-square rounded overflow-hidden bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 hover:border-gold-500 cursor-pointer"
                  >
                    <ProductMedia src={url} alt={`Gallery ${i + 1}`} category={category} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Pricing &amp; Inventory</h2>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Regular Price (KES)
              </label>
              <input
                type="number"
                min={0}
                required
                aria-invalid={Boolean(fieldErrors.price)}
                value={price}
                onChange={(e) => {
                  setPrice(Number(e.target.value));
                  clearFieldError('price');
                }}
                className={`w-full px-3 py-2 rounded-lg border bg-obsidian-950 text-sm font-mono tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('price')}`}
              />
              {renderFieldError('price')}
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Compare-at Price (KES, 0 for none)
              </label>
              <input
                type="number"
                min={0}
                aria-invalid={Boolean(fieldErrors.compareAtPrice)}
                value={compareAtPrice}
                onChange={(e) => {
                  setCompareAtPrice(Number(e.target.value));
                  clearFieldError('compareAtPrice');
                }}
                className={`w-full px-3 py-2 rounded-lg border bg-obsidian-950 text-sm font-mono tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('compareAtPrice')}`}
              />
              {renderFieldError('compareAtPrice')}
              {compareAtPrice > 0 && compareAtPrice < price && (
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300 leading-snug">
                  Compare-at price is lower than regular price, so no discount badge will appear.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Cost Price (KES · Admin-only)
              </label>
              <input
                type="number"
                min={0}
                value={costPriceKes}
                onChange={(e) => setCostPriceKes(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Stored privately in admin records — never shown to shoppers.
                {price > 0 && costPriceKes > 0 && (
                  <span className="text-emerald-700 dark:text-emerald-300 font-mono ml-1">
                    Margin: KES {(price - costPriceKes).toLocaleString()} (
                    {Math.round(((price - costPriceKes) / price) * 100)}%)
                  </span>
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  {trackVariantStock ? 'Total Stock (auto)' : 'Stock Qty'}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={trackVariantStock}
                  aria-invalid={Boolean(fieldErrors.stock)}
                  value={
                    trackVariantStock
                      ? variantChoices.reduce((s, v) => s + Math.max(0, Math.round(variantStockMap[v.sku] ?? 0)), 0)
                      : stock
                  }
                  onChange={(e) => {
                    setStock(Number(e.target.value));
                    clearFieldError('stock');
                  }}
                  className={`w-full px-3 py-2 rounded-lg border bg-obsidian-950 text-sm font-mono tabular-nums text-zinc-900 dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 ${fieldRing('stock')}`}
                />
                {renderFieldError('stock')}
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Low Alert</label>
                <input
                  type="number"
                  min={0}
                  aria-invalid={Boolean(fieldErrors.lowStockThreshold)}
                  value={lowStockThreshold}
                  onChange={(e) => {
                    setLowStockThreshold(Number(e.target.value));
                    clearFieldError('lowStockThreshold');
                  }}
                  className={`w-full px-3 py-2 rounded-lg border bg-obsidian-950 text-sm font-mono tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('lowStockThreshold')}`}
                />
                {renderFieldError('lowStockThreshold')}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={trackVariantStock}
                onChange={(e) => setTrackVariantStock(e.target.checked)}
                className="accent-gold-500"
              />
              <span>Track stock separately per length / lace variant</span>
            </label>
            {trackVariantStock && (
              <div className="space-y-2 border-t border-zinc-200 dark:border-zinc-800 pt-3">
                {totalVariantCount > 40 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-snug">
                    Showing first 40 of {totalVariantCount} combinations (max 40 tracked variant SKUs per product).
                  </p>
                )}
                <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                  {variantChoices.map((variant) => (
                    <div
                      key={variant.sku}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="text-zinc-800 dark:text-zinc-200 truncate">{variant.label}</p>
                        <p className="text-[10px] font-mono text-zinc-500 truncate">{variant.sku}</p>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={variantStockMap[variant.sku] ?? 0}
                        onChange={(e) =>
                          setVariantStockMap((prev) => ({
                            ...prev,
                            [variant.sku]: Math.min(100_000, Math.max(0, Math.round(Number(e.target.value) || 0))),
                          }))
                        }
                        className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white shrink-0"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {existingProduct && (
              <p className="text-[11px] text-zinc-500 leading-snug">
                Stock changes saved here are automatically logged in Inventory Control as a{' '}
                <span className="font-mono text-zinc-600 dark:text-zinc-400">CORRECTION</span>.
              </p>
            )}
          </div>

          <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Publishing</h2>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => {
                  const next = e.target.value as ProductStatus;
                  setStatus(next);
                  if (next === 'ARCHIVED') setFeatured(false);
                }}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white"
              >
                <option value="ACTIVE">Active (Visible on Storefront)</option>
                <option value="DRAFT">Draft (Hidden)</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
            <label
              className={`flex items-center gap-2 text-xs ${
                status === 'ARCHIVED' ? 'text-zinc-500 cursor-not-allowed' : 'text-zinc-700 dark:text-zinc-300 cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                checked={status === 'ARCHIVED' ? false : featured}
                disabled={status === 'ARCHIVED'}
                onChange={(e) => setFeatured(e.target.checked)}
                className="accent-gold-500"
              />
              <span>Featured on Homepage</span>
            </label>
          </div>
        </div>
      </div>
    </form>
  );
}
