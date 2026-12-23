import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, Plus, Save, Trash2, X } from 'lucide-react';
import { SKU_REGEX, SLUG_REGEX, isSafeHttpOrAssetUrl, slugify } from '../../lib/format';
import { PRODUCT_CATEGORIES } from '../../lib/seedData';
import type {
  Product as CommerceProduct,
  ProductStatus,
  ProductUpsertPayload,
} from '../../../types/commerce';
import { ProductMedia } from '../ProductMedia';

interface AdminProductFormProps {
  existingProduct?: CommerceProduct;
  allProducts: CommerceProduct[];
  onSave: (payload: ProductUpsertPayload, existingId?: string) => Promise<void>;
  onCancel: () => void;
}

export function AdminProductForm({
  existingProduct,
  allProducts,
  onSave,
  onCancel,
}: AdminProductFormProps) {
  const isNew = !existingProduct;
  const [title, setTitle] = useState(existingProduct?.title || '');
  const [slug, setSlug] = useState(existingProduct?.slug || '');
  const [slugEdited, setSlugEdited] = useState(Boolean(existingProduct));
  const [sku, setSku] = useState(existingProduct?.sku || '');
  const [category, setCategory] = useState(existingProduct?.category || 'Lace Wigs');

  const [tags, setTags] = useState<string[]>(existingProduct?.tags || []);
  const [tagInput, setTagInput] = useState('');

  const [price, setPrice] = useState(existingProduct?.price ?? 0);
  const [compareAtPrice, setCompareAtPrice] = useState(existingProduct?.compareAtPrice ?? 0);
  const [stock, setStock] = useState(existingProduct?.stock ?? 10);
  const [lowStockThreshold, setLowStockThreshold] = useState(
    existingProduct?.lowStockThreshold ?? 5,
  );
  const [status, setStatus] = useState<ProductStatus>(existingProduct?.status || 'ACTIVE');
  const [featured, setFeatured] = useState(existingProduct?.featured ?? false);

  const [shortDescription, setShortDescription] = useState(existingProduct?.shortDescription || '');
  const [description, setDescription] = useState(existingProduct?.description || '');
  const [details, setDetails] = useState(existingProduct?.details || '');

  const [primaryImageUrl, setPrimaryImageUrl] = useState(existingProduct?.images?.[0] || '');
  const [galleryUrls, setGalleryUrls] = useState<string[]>(existingProduct?.images?.slice(1) || []);
  const [newGalleryUrl, setNewGalleryUrl] = useState('');

  const [relatedProductIds, setRelatedProductIds] = useState<string[]>(
    (existingProduct?.relatedProductIds || []).slice(0, 4),
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const otherProducts = allProducts.filter(
    (p) => p.id !== existingProduct?.id && p.status !== 'ARCHIVED',
  );

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugEdited) {
      setSlug(slugify(val));
    }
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

  const handleAddGalleryUrl = () => {
    const url = newGalleryUrl.trim();
    if (!url) return;
    if (!isSafeHttpOrAssetUrl(url)) {
      setErrorMsg('Gallery URL must start with https://, http://, or /src/assets/images/.');
      return;
    }
    if (galleryUrls.length >= 7) {
      setErrorMsg('Up to 8 total images (1 primary + 7 gallery) are allowed.');
      return;
    }
    setErrorMsg('');
    setGalleryUrls((prev) => [...prev, url]);
    setNewGalleryUrl('');
  };

  const toggleRelated = (id: string) => {
    setRelatedProductIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 4
        ? [...prev, id]
        : prev,
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanSlug = slugify(slug || title);
    const cleanSku = sku.trim().toUpperCase();

    if (title.trim().length < 2) {
      setErrorMsg('Product title must be at least 2 characters.');
      return;
    }
    if (!SLUG_REGEX.test(cleanSlug)) {
      setErrorMsg('Slug must contain only lowercase letters, numbers, and hyphens.');
      return;
    }
    if (!SKU_REGEX.test(cleanSku)) {
      setErrorMsg('SKU must use uppercase letters, numbers, hyphens, or underscores.');
      return;
    }
    if (price < 0) {
      setErrorMsg('Price in KES cannot be negative.');
      return;
    }

    const allImages = [primaryImageUrl.trim(), ...galleryUrls.map((u) => u.trim())].filter(Boolean);
    for (const url of allImages) {
      if (!isSafeHttpOrAssetUrl(url)) {
        setErrorMsg('All image URLs must start with https://, http://, or /src/assets/images/.');
        return;
      }
    }

    // Flush any unsubmitted chip text
    const finalTags = [...tags];
    if (tagInput.trim()) {
      const extra = tagInput.trim().toLowerCase().slice(0, 40);
      if (!finalTags.includes(extra) && finalTags.length < 10) finalTags.push(extra);
    }

    const payload: ProductUpsertPayload = {
      title: title.trim(),
      slug: cleanSlug,
      sku: cleanSku,
      category,
      tags: finalTags,
      price: Math.max(0, Math.round(Number(price) || 0)),
      compareAtPrice: Math.max(0, Math.round(Number(compareAtPrice) || 0)),
      stock: Math.max(0, Math.round(Number(stock) || 0)),
      lowStockThreshold: Math.max(0, Math.round(Number(lowStockThreshold) || 0)),
      status,
      featured,
      shortDescription: shortDescription.trim(),
      description: description.trim(),
      details: details.trim(),
      images: allImages,
      relatedProductIds: relatedProductIds.slice(0, 4),
      visualKey: existingProduct?.visualKey || category.toLowerCase(),
    };

    setSaving(true);
    try {
      await onSave(payload, existingProduct?.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save product.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-gold-300 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Products</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-white">
            {isNew ? 'Add New Product' : `Edit ${existingProduct?.title}`}
          </h1>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gold-500 text-obsidian-950 text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save & Revalidate'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Form Column */}
        <div className="lg:col-span-8 space-y-5 bg-obsidian-900 border border-zinc-800 rounded-xl p-6">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Product Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder='22" Body Wave HD Lace Unit'
              className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                URL Slug (auto-generated)
              </label>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSlug(e.target.value);
                }}
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Unique SKU</label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="HH-WIG-007"
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              >
                {PRODUCT_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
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
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
                <button
                  type="button"
                  onClick={() => addTag(tagInput)}
                  className="px-3 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-200 hover:border-gold-500 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-obsidian-950 border border-zinc-700 text-[11px] font-mono text-gold-300"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                        aria-label={`Remove tag ${tag}`}
                        className="text-zinc-500 hover:text-white cursor-pointer"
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
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Short Description (summary line)
            </label>
            <input
              type="text"
              maxLength={280}
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="Signature 180% density body wave unit with pre-plucked HD lace."
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Full Description
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Specifications Line
            </label>
            <input
              type="text"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="22 inches · 180% density · 13×4 HD lace · 100% Virgin Human Hair"
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
            />
          </div>

          {/* Media Section */}
          <div className="pt-3 border-t border-zinc-800 space-y-3">
            <h2 className="text-sm font-semibold text-white">Media</h2>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Primary Image URL
              </label>
              <input
                type="text"
                value={primaryImageUrl}
                onChange={(e) => setPrimaryImageUrl(e.target.value)}
                placeholder="https://... or /src/assets/images/..."
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Additional Gallery URLs (optional)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newGalleryUrl}
                  onChange={(e) => setNewGalleryUrl(e.target.value)}
                  placeholder="https://... or /src/assets/images/..."
                  className="flex-1 px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={handleAddGalleryUrl}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-200 hover:border-gold-500 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add URL</span>
                </button>
              </div>
              {galleryUrls.length > 0 && (
                <ul className="mt-2 space-y-1.5">
                  {galleryUrls.map((url, idx) => (
                    <li
                      key={`${url}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-obsidian-950 border border-zinc-800 text-xs"
                    >
                      <span className="font-mono text-zinc-300 truncate">{url}</span>
                      <button
                        type="button"
                        onClick={() => setGalleryUrls((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                        aria-label="Remove gallery URL"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-zinc-500 mt-1">
                Ready for cloud storage URLs (Firebase Storage, Supabase, or CDN).
              </p>
            </div>
          </div>

          {/* Related Products Picker (max 4) */}
          {otherProducts.length > 0 && (
            <div className="pt-3 border-t border-zinc-800">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-zinc-300">
                  Pinned Related Products ({relatedProductIds.length}/4)
                </p>
                <span className="text-[11px] text-zinc-500">
                  Falls back to category/tag matching if empty
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {otherProducts.map((item) => {
                  const checked = relatedProductIds.includes(item.id);
                  const disabled = !checked && relatedProductIds.length >= 4;
                  return (
                    <label
                      key={item.id}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs ${
                        checked
                          ? 'border-gold-500 bg-gold-500/15 text-gold-200 cursor-pointer'
                          : disabled
                          ? 'border-zinc-800 bg-obsidian-950 text-zinc-600 cursor-not-allowed'
                          : 'border-zinc-800 bg-obsidian-950 text-zinc-300 hover:border-zinc-700 cursor-pointer'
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
          <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Live Preview</h2>
            <div className="aspect-[4/3] rounded-lg overflow-hidden bg-obsidian-950 border border-zinc-800">
              <ProductMedia
                src={primaryImageUrl}
                alt={title || 'Product preview'}
                visualKey={category.toLowerCase()}
                category={category}
              />
            </div>
            {galleryUrls.length > 0 && (
              <div className="grid grid-cols-4 gap-2">
                {galleryUrls.slice(0, 4).map((url, i) => (
                  <div
                    key={`${url}-${i}`}
                    className="aspect-square rounded overflow-hidden bg-obsidian-950 border border-zinc-800"
                  >
                    <ProductMedia src={url} alt={`Gallery ${i + 1}`} category={category} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Pricing &amp; Inventory</h2>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Regular Price (KES)
              </label>
              <input
                type="number"
                min={0}
                required
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Compare-at Price (KES, 0 for none)
              </label>
              <input
                type="number"
                min={0}
                value={compareAtPrice}
                onChange={(e) => setCompareAtPrice(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">Stock Qty</label>
                <input
                  type="number"
                  min={0}
                  value={stock}
                  onChange={(e) => setStock(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">Low Alert</label>
                <input
                  type="number"
                  min={0}
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-white"
                />
              </div>
            </div>
          </div>

          <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Publishing</h2>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProductStatus)}
                className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white"
              >
                <option value="ACTIVE">Active (Visible on Storefront)</option>
                <option value="DRAFT">Draft (Hidden)</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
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
