import { useMemo, useState } from 'react';
import { Archive, Check, Copy, Database, Download, Edit3, ExternalLink, Eye, Plus, Search, Upload, X } from 'lucide-react';
import { escapeCsvCell } from '../../lib/adminApi';
import { formatKes, getStockLabel } from '../../lib/format';
import { PRODUCT_CATEGORIES } from '../../lib/seedData';
import type {
  DatabaseStatus,
  Product as CommerceProduct,
  ProductStatus,
} from '../../../types/commerce';
import { ProductMedia } from '../ProductMedia';
import { StatusBadge } from '../StatusText';
import { CsvImportModal } from './CsvImportModal';

interface AdminProductsProps {
  products: CommerceProduct[];
  databaseStatus: DatabaseStatus | null;
  loading: boolean;
  onNewProduct: () => void;
  onEditProduct: (id: string) => void;
  onDuplicateProduct?: (product: CommerceProduct) => void;
  onQuickAdjustStock?: (productId: string, newStock: number, currentStock: number) => Promise<void>;
  onViewLive: (slug: string) => void;
  onUpdateProduct: (
    id: string,
    patch: Partial<{ status: ProductStatus; featured: boolean }>,
  ) => Promise<void>;
  onArchiveProduct: (id: string) => Promise<void>;
  onSeedCatalog: () => Promise<void>;
  onProductsImported?: () => Promise<void>;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}

type StatusTab = 'ALL' | 'ACTIVE' | 'DRAFT' | 'ARCHIVED';

export function AdminProducts({
  products,
  databaseStatus,
  loading,
  onNewProduct,
  onEditProduct,
  onDuplicateProduct,
  onQuickAdjustStock,
  onViewLive,
  onUpdateProduct,
  onArchiveProduct,
  onSeedCatalog,
  onProductsImported,
  onNotify,
}: AdminProductsProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<CommerceProduct | null>(null);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [stockDraft, setStockDraft] = useState('');

  const handleSaveInlineStock = async (product: CommerceProduct) => {
    if (!onQuickAdjustStock) {
      setEditingStockId(null);
      return;
    }
    if (product.variantStock && Object.keys(product.variantStock).length > 0) {
      onNotify?.('This product tracks per-variant stock. Adjust counts in Edit or Inventory Control.', 'error');
      setEditingStockId(null);
      return;
    }
    const parsed = Math.round(Number(stockDraft));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100_000) {
      onNotify?.('Enter a valid non-negative whole stock count (0–100,000).', 'error');
      return;
    }
    if (parsed === product.stock) {
      setEditingStockId(null);
      return;
    }
    setBusyId(product.id);
    try {
      await onQuickAdjustStock(product.id, parsed, product.stock);
      setEditingStockId(null);
    } catch {
      // Parent displays toast; keep inline input open so admin can correct & retry
    } finally {
      setBusyId(null);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedCatalog();
    } finally {
      setSeeding(false);
    }
  };

  const availableCategories = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORIES.filter((c) => c !== 'All'));
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusTab !== 'ALL' && p.status !== statusTab) return false;
      if (category !== 'All' && p.category !== category) return false;
      if (q) {
        return (
          p.title.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.shortDescription || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q) ||
          (p.texture || '').toLowerCase().includes(q) ||
          (p.laceType || '').toLowerCase().includes(q) ||
          (p.hairOrigin || '').toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)) ||
          (p.colors || []).some((c) => c.toLowerCase().includes(q)) ||
          (p.densities || []).some((d) => d.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [products, search, category, statusTab]);

  const handleExportCsv = () => {
    const rows = filtered;
    if (rows.length === 0) {
      onNotify?.(
        products.length === 0
          ? 'No products available to export.'
          : 'No products match your current filter to export.',
        'error',
      );
      return;
    }
    const headers = [
      'title',
      'sku',
      'slug',
      'category',
      'price',
      'compareAtPrice',
      'costPriceKes',
      'stock',
      'variantStock',
      'lowStockThreshold',
      'status',
      'featured',
      'shortDescription',
      'description',
      'details',
      'tags',
      'lengths',
      'colors',
      'densities',
      'texture',
      'laceType',
      'hairOrigin',
      'capSize',
      'images',
    ];
    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((p) => {
        const serializedVariants =
          p.variantStock && Object.keys(p.variantStock).length > 0
            ? Object.entries(p.variantStock)
                .map(([skuKey, qty]) => `${skuKey}:${qty}`)
                .join('|')
            : '';
        return [
          p.title,
          p.sku,
          p.slug,
          p.category,
          p.price,
          p.compareAtPrice,
          p.costPriceKes ?? '',
          p.stock,
          serializedVariants,
          p.lowStockThreshold,
          p.status,
          p.featured ? 'true' : 'false',
          p.shortDescription || '',
          p.description || '',
          p.details || '',
          (p.tags || []).join(';'),
          (p.lengths || []).join(';'),
          (p.colors || []).join(';'),
          (p.densities || []).join(';'),
          p.texture || '',
          p.laceType || '',
          p.hairOrigin || '',
          p.capSize || '',
          (p.images || []).join(';'),
        ]
          .map(escapeCsvCell)
          .join(',');
      }),
    ];
    const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `haibahair-products-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onNotify?.(`Exported ${rows.length} product${rows.length === 1 ? '' : 's'} to CSV.`);
  };

  const runUpdate = async (
    id: string,
    patch: Partial<{ status: ProductStatus; featured: boolean }>,
  ) => {
    setBusyId(id);
    try {
      await onUpdateProduct(id, patch);
    } catch {
      // Parent handles error toast
    } finally {
      setBusyId(null);
    }
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    setBusyId(archiveTarget.id);
    try {
      await onArchiveProduct(archiveTarget.id);
      setArchiveTarget(null);
    } catch {
      // Parent handles error toast; keep confirmation dialog open for retry
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Products Catalog
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Create, edit, publish, and organize HaibaHair units synced live to the storefront API.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setCsvImportOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={onNewProduct}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Product</span>
          </button>
        </div>
      </div>

      {!loading && databaseStatus && (databaseStatus.usingFallback || databaseStatus.firestoreCount === 0) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 rounded-xl bg-gold-500/10 border border-gold-500/35">
          <div className="flex items-start gap-3">
            <Database className="w-4 h-4 text-gold-300 shrink-0 mt-0.5" />
            <div className="text-xs text-zinc-800 dark:text-zinc-200">
              <span className="font-semibold text-gold-300">Firestore products collection is empty.</span>{' '}
              Showing starter preview items until you seed them into your live database.
              {databaseStatus.lastError && (
                <p className="text-rose-700 dark:text-rose-300 mt-1 break-words">{databaseStatus.lastError}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{seeding ? 'Seeding...' : 'Seed Products to Database'}</span>
          </button>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, SKU, texture, tag..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35"
            />
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
          >
            {availableCategories.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Categories' : c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'ALL', label: `All (${products.length})` },
              { id: 'ACTIVE', label: `Active (${products.filter((p) => p.status === 'ACTIVE').length})` },
              { id: 'DRAFT', label: `Draft (${products.filter((p) => p.status === 'DRAFT').length})` },
              { id: 'ARCHIVED', label: `Archived (${products.filter((p) => p.status === 'ARCHIVED').length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusTab(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                statusTab === tab.id
                  ? 'bg-gold-500 text-[#09090B] font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Price</th>
                <th className="py-3 px-4">Stock</th>
                <th className="py-3 px-4 text-center">Featured</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80 text-xs">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-4 px-4" colSpan={7}>
                      <div className="h-8 bg-zinc-200/60 dark:bg-zinc-800/60 rounded" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-zinc-600 dark:text-zinc-400">
                    No products match your current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((product) => {
                  const stockInfo = getStockLabel(product.stock, product.lowStockThreshold);
                  const busy = busyId === product.id;

                  return (
                    <tr key={product.id} className="hover:bg-zinc-200/35 dark:hover:bg-zinc-800/35">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-9 rounded-md overflow-hidden bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 shrink-0">
                            <ProductMedia
                              src={product.images?.[0] || ''}
                              alt={product.title}
                              visualKey={product.visualKey}
                              category={product.category}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-zinc-900 dark:text-white truncate max-w-[230px]">
                              {product.title}
                            </p>
                            <p className="text-[11px] font-mono text-zinc-500">
                              {product.sku}
                              {(product.images?.length || 0) > 1 && (
                                <span className="ml-2 font-sans text-[10px] text-zinc-600 dark:text-zinc-400">
                                  · {product.images.length} photos
                                </span>
                              )}
                            </p>
                            {(product.texture || product.densities?.length || product.colors?.length) && (
                              <p className="text-[10px] text-zinc-600 dark:text-zinc-400 truncate max-w-[230px] mt-0.5">
                                {[
                                  product.texture,
                                  product.densities?.length ? product.densities.join('/') : '',
                                  product.colors?.length ? `${product.colors.length} shade(s)` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {product.category}
                      </td>

                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div className="text-gold-300 font-medium">{formatKes(product.price)}</div>
                        {product.compareAtPrice > product.price && (
                          <div className="text-[11px] text-zinc-500 line-through">
                            {formatKes(product.compareAtPrice)}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {editingStockId === product.id ? (
                          <form
                            className="inline-flex items-center gap-1"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSaveInlineStock(product);
                            }}
                          >
                            <input
                              type="number"
                              min={0}
                              max={100000}
                              step={1}
                              autoFocus
                              value={stockDraft}
                              onChange={(e) => setStockDraft(e.target.value)}
                              aria-label={`New stock for ${product.title}`}
                              className="w-16 px-2 py-1 text-xs font-mono tabular-nums rounded border border-gold-500/70 bg-obsidian-950 text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-gold-500"
                            />
                            <button
                              type="submit"
                              disabled={busy}
                              aria-label="Save stock"
                              className="p-1 rounded bg-gold-500 text-[#09090B] hover:bg-gold-400 disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingStockId(null)}
                              aria-label="Cancel stock edit"
                              className="p-1 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </form>
                        ) : onQuickAdjustStock &&
                          product.status !== 'ARCHIVED' &&
                          !(product.variantStock && Object.keys(product.variantStock).length > 0) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStockId(product.id);
                              setStockDraft(String(product.stock));
                            }}
                            title="Click to adjust stock (logged in Inventory)"
                            className="cursor-pointer hover:opacity-85 transition-opacity"
                          >
                            <StatusBadge
                              label={
                                stockInfo.label === 'Low Stock'
                                  ? `Low (${product.stock})`
                                  : stockInfo.label === 'Out of Stock'
                                  ? 'Out of Stock'
                                  : `In Stock (${product.stock})`
                              }
                              tone={stockInfo.tone}
                            />
                          </button>
                        ) : (
                          <div
                            className="inline-flex flex-col items-start gap-0.5"
                            title={
                              product.variantStock && Object.keys(product.variantStock).length > 0
                                ? 'Tracks per-variant stock — adjust in Edit or Inventory Control'
                                : undefined
                            }
                          >
                            <StatusBadge
                              label={
                                stockInfo.label === 'Low Stock'
                                  ? `Low (${product.stock})`
                                  : stockInfo.label === 'Out of Stock'
                                  ? 'Out of Stock'
                                  : `In Stock (${product.stock})`
                              }
                              tone={stockInfo.tone}
                            />
                            {product.variantStock && Object.keys(product.variantStock).length > 0 && (
                              <span className="text-[10px] text-zinc-500">
                                {Object.keys(product.variantStock).length} variants
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={busy || product.status === 'ARCHIVED'}
                          onClick={() => runUpdate(product.id, { featured: !product.featured })}
                          aria-label={`Toggle featured for ${product.title}`}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-40 cursor-pointer ${
                            product.featured ? 'bg-white' : 'bg-zinc-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-obsidian-950 transition-transform ${
                              product.featured ? 'translate-x-[18px]' : 'translate-x-[3px]'
                            }`}
                          />
                        </button>
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {product.status === 'ARCHIVED' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => runUpdate(product.id, { status: 'DRAFT' })}
                            className="px-2.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                          >
                            Restore Draft
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runUpdate(product.id, {
                                status: product.status === 'ACTIVE' ? 'DRAFT' : 'ACTIVE',
                              })
                            }
                            className="cursor-pointer"
                          >
                            <StatusBadge
                              label={product.status === 'ACTIVE' ? 'Active' : 'Draft'}
                              tone={product.status === 'ACTIVE' ? 'success' : 'neutral'}
                            />
                          </button>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditProduct(product.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          {onDuplicateProduct && (
                            <button
                              type="button"
                              onClick={() => onDuplicateProduct(product)}
                              title="Duplicate as draft"
                              aria-label={`Duplicate ${product.title}`}
                              className="p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {product.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => onViewLive(product.slug)}
                              title="View live product page"
                              aria-label={`View live ${product.title}`}
                              className="p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onViewLive(product.slug)}
                              title={`Preview ${product.status.toLowerCase()} product`}
                              aria-label={`Preview ${product.title}`}
                              className="p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-gold-300 hover:border-gold-500 hover:text-gold-200 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {product.status !== 'ARCHIVED' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setArchiveTarget(product)}
                              title="Archive product"
                              aria-label={`Archive ${product.title}`}
                              className="p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:text-rose-400 hover:border-rose-500/40 cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Soft-Archive Confirmation Modal */}
      {archiveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm archive product"
        >
          <div className="absolute inset-0 bg-black/75" onClick={() => setArchiveTarget(null)} />
          <div className="relative z-10 w-full max-w-md bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-white">Archive Product?</h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                  This hides <span className="text-zinc-900 dark:text-white font-medium">{archiveTarget.title}</span> from the storefront while preserving historical order records.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                aria-label="Close modal"
                className="p-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-zinc-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === archiveTarget.id}
                onClick={confirmArchive}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
              >
                {busyId === archiveTarget.id ? 'Archiving...' : 'Archive Product'}
              </button>
            </div>
          </div>
        </div>
      )}
      {csvImportOpen && (
        <CsvImportModal
          existingProducts={products}
          onClose={() => setCsvImportOpen(false)}
          onImported={async () => {
            if (onProductsImported) {
              await onProductsImported();
            }
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
