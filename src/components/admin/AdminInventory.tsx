import React, { useMemo, useState } from 'react';
import { Download, History, Minus, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { escapeCsvCell } from '../../lib/adminApi';
import { formatDateTime, formatKes, getStockLabel } from '../../lib/format';
import type {
  InventoryAdjustmentType,
  InventoryLogEntry,
  Product as CommerceProduct,
  StockAdjustmentPayload,
} from '../../../types/commerce';
import { ProductMedia } from '../ProductMedia';
import { StatusBadge } from '../StatusText';

interface AdminInventoryProps {
  products: CommerceProduct[];
  logs: InventoryLogEntry[];
  loading: boolean;
  onAdjustStock: (payload: StockAdjustmentPayload) => Promise<void>;
  onUpdateThreshold: (productId: string, threshold: number) => Promise<void>;
}

type InventoryTab = 'ALL' | 'LOW' | 'OUT' | 'LOGS';

export function AdminInventory({
  products,
  logs,
  loading,
  onAdjustStock,
  onUpdateThreshold,
}: AdminInventoryProps) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<InventoryTab>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Restock / Adjust Modal state
  const [modalProduct, setModalProduct] = useState<CommerceProduct | null>(null);
  const [adjustmentType, setAdjustmentType] = useState<InventoryAdjustmentType>('RESTOCK');
  const [quantityInput, setQuantityInput] = useState<number>(5);
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState('');

  const liveProducts = useMemo(
    () => products.filter((p) => p.status !== 'ARCHIVED'),
    [products],
  );

  const summary = useMemo(() => {
    const totalSkus = liveProducts.length;
    const totalUnits = liveProducts.reduce((sum, p) => sum + p.stock, 0);
    const lowStockCount = liveProducts.filter(
      (p) => p.stock > 0 && p.stock <= p.lowStockThreshold,
    ).length;
    const outOfStockCount = liveProducts.filter((p) => p.stock <= 0).length;
    const inventoryValueKes = liveProducts.reduce((sum, p) => sum + p.stock * p.price, 0);
    return { totalSkus, totalUnits, lowStockCount, outOfStockCount, inventoryValueKes };
  }, [liveProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return liveProducts.filter((p) => {
      if (tab === 'LOW' && (p.stock <= 0 || p.stock > p.lowStockThreshold)) return false;
      if (tab === 'OUT' && p.stock > 0) return false;
      if (q) {
        return (
          p.title.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [liveProducts, search, tab]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.productTitle.toLowerCase().includes(q) ||
        l.sku.toLowerCase().includes(q) ||
        l.reason.toLowerCase().includes(q) ||
        l.adjustmentType.toLowerCase().includes(q),
    );
  }, [logs, search]);

  const runQuickDelta = async (product: CommerceProduct, delta: number) => {
    if (delta < 0 && product.stock + delta < 0) return;
    setBusyId(product.id);
    try {
      await onAdjustStock({
        productId: product.id,
        adjustmentType: delta > 0 ? 'RESTOCK' : 'CORRECTION',
        quantityDelta: delta,
        reason: delta > 0 ? 'Inline quick increment' : 'Inline quick decrement',
      });
    } finally {
      setBusyId(null);
    }
  };

  const openModal = (product: CommerceProduct) => {
    setModalProduct(product);
    setAdjustmentType('RESTOCK');
    setQuantityInput(5);
    setReason('');
    setModalError('');
  };

  const computeSignedDelta = () => {
    const raw = Math.round(Number(quantityInput) || 0);
    if (adjustmentType === 'RESTOCK' || adjustmentType === 'RETURN') return Math.abs(raw);
    if (adjustmentType === 'SALE') return -Math.abs(raw);
    return raw;
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalProduct) return;
    setModalError('');

    const delta = computeSignedDelta();
    if (delta === 0) {
      setModalError('Enter a non-zero quantity to adjust.');
      return;
    }
    if (modalProduct.stock + delta < 0) {
      setModalError(
        `Stock cannot drop below 0 (current: ${modalProduct.stock}, adjustment: ${delta}).`,
      );
      return;
    }

    setBusyId(modalProduct.id);
    try {
      await onAdjustStock({
        productId: modalProduct.id,
        adjustmentType,
        quantityDelta: delta,
        reason: reason.trim() || `${adjustmentType} adjustment`,
      });
      setModalProduct(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'SKU',
      'Title',
      'Category',
      'Status',
      'Price (KES)',
      'Stock Units',
      'Low Threshold',
      'Total Value (KES)',
    ];
    const rows = liveProducts.map((p) => [
      p.sku,
      p.title,
      p.category,
      p.status,
      p.price,
      p.stock,
      p.lowStockThreshold,
      p.stock * p.price,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `haibahair-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const previewDelta = computeSignedDelta();
  const previewNewStock = modalProduct ? modalProduct.stock + previewDelta : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-white">
            Inventory Control
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Atomic stock adjustments, alert thresholds, and immutable movement audit trail.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={liveProducts.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-xs font-semibold text-white hover:border-gold-500 hover:text-gold-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* 5 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Total SKUs</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-white mt-1.5">
            {summary.totalSkus}
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Units in Stock</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-white mt-1.5">
            {summary.totalUnits}
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Low-Stock Alerts</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-gold-400 mt-1.5">
            {summary.lowStockCount}
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Out of Stock</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-rose-400 mt-1.5">
            {summary.outOfStockCount}
          </p>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-obsidian-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Inventory Value</p>
          <p className="text-xl font-mono tabular-nums font-semibold text-gold-300 mt-1.5 truncate">
            {formatKes(summary.inventoryValueKes)}
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-xs">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'LOGS' ? 'Search audit logs...' : 'Search SKU or title...'}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-700 bg-obsidian-950 text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-obsidian-950 border border-zinc-800 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'ALL', label: `All Items (${summary.totalSkus})` },
              { id: 'LOW', label: `Low Stock (${summary.lowStockCount})` },
              { id: 'OUT', label: `Out of Stock (${summary.outOfStockCount})` },
              { id: 'LOGS', label: `Movement Log (${logs.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id
                  ? 'bg-gold-500 text-obsidian-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {item.id === 'LOGS' && <History className="w-3.5 h-3.5 shrink-0" />}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Table */}
      <div className="bg-obsidian-900 border border-zinc-800 rounded-xl overflow-hidden">
        {tab === 'LOGS' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-400">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Product &amp; SKU</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Change</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80 text-xs">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sm text-zinc-400">
                      No inventory movements logged yet.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-zinc-800/35">
                      <td className="py-3 px-4 font-mono text-zinc-400 whitespace-nowrap">
                        {formatDateTime(entry.timestamp)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-white truncate max-w-[210px]">
                          {entry.productTitle}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500">{entry.sku}</div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          label={entry.adjustmentType}
                          tone={
                            entry.adjustmentType === 'RESTOCK' || entry.adjustmentType === 'RETURN'
                              ? 'success'
                              : entry.adjustmentType === 'SALE'
                              ? 'warning'
                              : 'neutral'
                          }
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="text-zinc-500">{entry.previousStock} → </span>
                        <span className="font-semibold text-white">{entry.newStock}</span>{' '}
                        <span
                          className={
                            entry.delta > 0 ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          ({entry.delta > 0 ? `+${entry.delta}` : entry.delta})
                        </span>
                      </td>
                      <td className="py-3 px-4 text-zinc-300 max-w-[240px] truncate">
                        {entry.reason}
                      </td>
                      <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">
                        {entry.adminUser}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-400">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Quick Adjust</th>
                  <th className="py-3 px-4 text-center">Low Alert</th>
                  <th className="py-3 px-4 text-right">Unit Value</th>
                  <th className="py-3 px-4 text-right">Stock Value</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80 text-xs">
                {loading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="py-4 px-4" colSpan={7}>
                        <div className="h-8 bg-zinc-800/60 rounded" />
                      </td>
                    </tr>
                  ))
                ) : filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-sm text-zinc-400">
                      No inventory items match the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((product) => {
                    const stockInfo = getStockLabel(product.stock, product.lowStockThreshold);
                    const busy = busyId === product.id;

                    return (
                      <tr key={product.id} className="hover:bg-zinc-800/35">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-9 rounded-md overflow-hidden bg-obsidian-950 border border-zinc-800 shrink-0">
                              <ProductMedia
                                src={product.images?.[0] || ''}
                                alt={product.title}
                                visualKey={product.visualKey}
                                category={product.category}
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-white truncate max-w-[200px]">
                                {product.title}
                              </p>
                              <p className="text-[11px] font-mono text-zinc-500">
                                {product.sku} · {product.category}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusBadge label={stockInfo.label} tone={stockInfo.tone} />
                        </td>

                        <td className="py-3 px-4">
                          <div className="inline-flex items-center border border-zinc-700 rounded-md bg-obsidian-950">
                            <button
                              type="button"
                              disabled={busy || product.stock <= 0}
                              onClick={() => runQuickDelta(product, -1)}
                              aria-label={`Decrease stock for ${product.title}`}
                              className="p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-10 text-center font-mono tabular-nums font-medium text-white">
                              {product.stock}
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => runQuickDelta(product, 1)}
                              aria-label={`Increase stock for ${product.title}`}
                              className="p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>

                        <td className="py-3 px-4 text-center">
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            defaultValue={product.lowStockThreshold}
                            key={`${product.id}-thr-${product.lowStockThreshold}`}
                            onBlur={(e) => {
                              const next = Math.max(0, Math.round(Number(e.target.value) || 0));
                              if (next !== product.lowStockThreshold) {
                                onUpdateThreshold(product.id, next);
                              }
                            }}
                            aria-label={`Low stock threshold for ${product.title}`}
                            className="w-14 px-2 py-1 text-center font-mono tabular-nums text-xs rounded border border-zinc-700 bg-obsidian-950 text-zinc-200 focus:outline-none focus:border-gold-500"
                          />
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                          {formatKes(product.price)}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-gold-300 whitespace-nowrap">
                          {formatKes(product.price * product.stock)}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openModal(product)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gold-500/40 bg-obsidian-950 text-gold-300 hover:bg-gold-500/15 font-medium cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Adjust</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Restock / Adjust Modal */}
      {modalProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Adjust inventory stock"
        >
          <div className="absolute inset-0 bg-black/75" onClick={() => setModalProduct(null)} />
          <form
            onSubmit={handleModalSubmit}
            className="relative z-10 w-full max-w-md bg-obsidian-900 border border-zinc-800 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Restock / Adjust Stock</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {modalProduct.title} · <span className="font-mono">{modalProduct.sku}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalProduct(null)}
                aria-label="Close modal"
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200">
                {modalError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Adjustment Type
                </label>
                <select
                  value={adjustmentType}
                  onChange={(e) => setAdjustmentType(e.target.value as InventoryAdjustmentType)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white"
                >
                  <option value="RESTOCK">RESTOCK (add units)</option>
                  <option value="RETURN">RETURN (add returned units)</option>
                  <option value="SALE">SALE (deduct sold units)</option>
                  <option value="CORRECTION">CORRECTION (signed +/- adjustment)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  {adjustmentType === 'CORRECTION'
                    ? 'Quantity Delta (use negative to subtract)'
                    : 'Quantity'}
                </label>
                <input
                  type="number"
                  required
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Reason / Reference Note
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Supplier delivery batch #HH-14"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white placeholder:text-zinc-500"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-obsidian-950 border border-zinc-800 flex items-center justify-between text-xs">
              <span className="text-zinc-400">Resulting stock balance</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  previewNewStock < 0 ? 'text-rose-400' : 'text-gold-300'
                }`}
              >
                {modalProduct.stock} → {previewNewStock} units
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalProduct(null)}
                className="px-4 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-200 hover:border-zinc-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === modalProduct.id || previewNewStock < 0 || previewDelta === 0}
                className="px-4 py-2 rounded-lg bg-gold-500 text-obsidian-950 text-xs font-semibold hover:bg-gold-400 disabled:opacity-50 cursor-pointer"
              >
                {busyId === modalProduct.id ? 'Saving...' : 'Apply Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
