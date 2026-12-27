import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  MessageCircle,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { escapeCsvCell, fetchInventoryLogsApi } from '../../lib/adminApi';
import { formatDateTime, formatKes, getStockLabel, getWhatsAppHref } from '../../lib/format';
import {
  deleteRestockAlertAdmin,
  fetchRestockAlertsAdmin,
  updateRestockAlertStatusAdmin,
} from '../../lib/storeService';
import type { RestockAlert } from '../../lib/types';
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

type InventoryTab = 'ALL' | 'LOW' | 'OUT' | 'LOGS' | 'ALERTS';
type StatusScope = 'LIVE_AND_DRAFT' | 'ACTIVE' | 'DRAFT' | 'ARCHIVED';
type LogDateRange = 'ALL' | 'TODAY' | '7D' | '30D' | '90D';

const LOGS_PAGE_SIZE = 25;
const ADJUSTMENT_TYPES: InventoryAdjustmentType[] = [
  'RESTOCK',
  'RETURN',
  'SALE',
  'DAMAGED',
  'GIFT',
  'CORRECTION',
];

function getAdjustmentBadgeTone(
  type: InventoryAdjustmentType,
): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (type === 'RESTOCK' || type === 'RETURN') return 'success';
  if (type === 'SALE') return 'warning';
  if (type === 'DAMAGED') return 'danger';
  if (type === 'GIFT') return 'info';
  return 'neutral';
}

function getDateCutoffMs(range: LogDateRange): number | null {
  if (range === 'ALL') return null;
  const now = new Date();
  if (range === 'TODAY') {
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return startOfDay.getTime();
  }
  const days = range === '7D' ? 7 : range === '30D' ? 30 : 90;
  return now.getTime() - days * 24 * 60 * 60 * 1000;
}

export function AdminInventory({
  products,
  logs,
  loading,
  onAdjustStock,
  onUpdateThreshold,
}: AdminInventoryProps) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<InventoryTab>('ALL');
  const [statusScope, setStatusScope] = useState<StatusScope>('LIVE_AND_DRAFT');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Movement log filters & pagination
  const [logTypeFilter, setLogTypeFilter] = useState<'ALL' | InventoryAdjustmentType>('ALL');
  const [logDateFilter, setLogDateFilter] = useState<LogDateRange>('ALL');
  const [logPage, setLogPage] = useState(1);
  const [scopedProduct, setScopedProduct] = useState<CommerceProduct | null>(null);
  const [scopedLogs, setScopedLogs] = useState<InventoryLogEntry[] | null>(null);
  const [loadingScopedLogs, setLoadingScopedLogs] = useState(false);

  // Restock / Adjust Modal state
  const [modalProduct, setModalProduct] = useState<CommerceProduct | null>(null);
  const [modalVariantSku, setModalVariantSku] = useState('');
  const [adjustmentType, setAdjustmentType] = useState<InventoryAdjustmentType>('RESTOCK');
  const [quantityInput, setQuantityInput] = useState<number>(5);
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState('');

  // Back-in-stock Notify List state
  const [alerts, setAlerts] = useState<RestockAlert[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);

  const loadAlerts = async () => {
    setLoadingAlerts(true);
    try {
      const items = await fetchRestockAlertsAdmin();
      setAlerts(items);
    } catch {
      // keep empty if rules not yet deployed
    } finally {
      setLoadingAlerts(false);
    }
  };

  useEffect(() => {
    void loadAlerts();
  }, []);

  // Quick WhatsApp Sale Modal state
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waProductId, setWaProductId] = useState('');
  const [waQuantity, setWaQuantity] = useState(1);
  const [waCustomerRef, setWaCustomerRef] = useState('');
  const [waNote, setWaNote] = useState('');
  const [waError, setWaError] = useState('');
  const [waSaving, setWaSaving] = useState(false);

  const archivedCount = useMemo(
    () => products.filter((p) => p.status === 'ARCHIVED').length,
    [products],
  );
  const activeCount = useMemo(
    () => products.filter((p) => p.status === 'ACTIVE').length,
    [products],
  );
  const draftCount = useMemo(
    () => products.filter((p) => p.status === 'DRAFT').length,
    [products],
  );

  const scopedProducts = useMemo(() => {
    if (statusScope === 'ACTIVE') return products.filter((p) => p.status === 'ACTIVE');
    if (statusScope === 'DRAFT') return products.filter((p) => p.status === 'DRAFT');
    if (statusScope === 'ARCHIVED') return products.filter((p) => p.status === 'ARCHIVED');
    return products.filter((p) => p.status !== 'ARCHIVED');
  }, [products, statusScope]);

  const sellableProducts = useMemo(
    () => products.filter((p) => p.status !== 'ARCHIVED' && p.stock > 0),
    [products],
  );

  const summary = useMemo(() => {
    const totalSkus = scopedProducts.length;
    const totalUnits = scopedProducts.reduce((sum, p) => sum + p.stock, 0);
    const lowStockCount = scopedProducts.filter(
      (p) => p.stock > 0 && p.stock <= p.lowStockThreshold,
    ).length;
    const outOfStockCount = scopedProducts.filter((p) => p.stock <= 0).length;
    const inventoryValueKes = scopedProducts.reduce((sum, p) => sum + p.stock * p.price, 0);
    return { totalSkus, totalUnits, lowStockCount, outOfStockCount, inventoryValueKes };
  }, [scopedProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedProducts.filter((p) => {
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
  }, [scopedProducts, search, tab]);

  const activeLogSource = scopedProduct && scopedLogs !== null ? scopedLogs : logs;

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cutoffMs = getDateCutoffMs(logDateFilter);
    return activeLogSource.filter((l) => {
      if (logTypeFilter !== 'ALL' && l.adjustmentType !== logTypeFilter) return false;
      if (cutoffMs !== null) {
        const ts = Date.parse(l.timestamp);
        if (!Number.isFinite(ts) || ts < cutoffMs) return false;
      }
      if (q) {
        return (
          l.productTitle.toLowerCase().includes(q) ||
          l.sku.toLowerCase().includes(q) ||
          l.reason.toLowerCase().includes(q) ||
          l.adjustmentType.toLowerCase().includes(q) ||
          l.adminUser.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeLogSource, search, logTypeFilter, logDateFilter]);

  const totalLogPages = Math.max(1, Math.ceil(filteredLogs.length / LOGS_PAGE_SIZE));
  const safeLogPage = Math.min(logPage, totalLogPages);
  const paginatedLogs = useMemo(() => {
    const start = (safeLogPage - 1) * LOGS_PAGE_SIZE;
    return filteredLogs.slice(start, start + LOGS_PAGE_SIZE);
  }, [filteredLogs, safeLogPage]);

  const viewProductHistory = async (product: CommerceProduct) => {
    setScopedProduct(product);
    setTab('LOGS');
    setLogPage(1);
    setLoadingScopedLogs(true);
    setScopedLogs(logs.filter((l) => l.productId === product.id));
    try {
      const res = await fetchInventoryLogsApi(product.id, 200);
      setScopedLogs(res.logs);
    } catch {
      // Keep local filtered snapshot if remote scoped fetch transiently fails
    } finally {
      setLoadingScopedLogs(false);
    }
  };

  const clearProductHistory = () => {
    setScopedProduct(null);
    setScopedLogs(null);
    setLogPage(1);
  };

  const runQuickDelta = async (product: CommerceProduct, delta: number) => {
    const nextStock = product.stock + delta;
    if (nextStock < 0 || nextStock > 100_000) return;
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
    const variantKeys = product.variantStock ? Object.keys(product.variantStock) : [];
    setModalVariantSku(variantKeys[0] || '');
    setAdjustmentType('RESTOCK');
    setQuantityInput(5);
    setReason('');
    setModalError('');
  };

  const computeSignedDelta = () => {
    const raw = Math.round(Number(quantityInput) || 0);
    if (adjustmentType === 'CORRECTION') {
      return raw;
    }
    if (raw <= 0) return 0;
    if (adjustmentType === 'RESTOCK' || adjustmentType === 'RETURN') {
      return raw;
    }
    return -raw;
  };

  const openWaModal = () => {
    const defaultProduct = sellableProducts[0];
    setWaProductId(defaultProduct?.id || '');
    setWaQuantity(1);
    setWaCustomerRef('');
    setWaNote('');
    setWaError('');
    setWaModalOpen(true);
  };

  const handleWaSaleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaError('');
    const target = products.find((p) => p.id === waProductId);
    if (!target) {
      setWaError('Select a product to deduct.');
      return;
    }
    const qty = Math.round(Number(waQuantity) || 0);
    if (qty <= 0) {
      setWaError('Enter a sold quantity of at least 1.');
      return;
    }
    if (qty > target.stock) {
      setWaError(`Only ${target.stock} unit${target.stock === 1 ? '' : 's'} available for ${target.sku}.`);
      return;
    }

    const parts = ['[WHATSAPP] Sale'];
    if (waCustomerRef.trim()) parts.push(waCustomerRef.trim());
    if (waNote.trim()) parts.push(waNote.trim());
    const formattedReason = parts.join(' — ').slice(0, 300);

    setWaSaving(true);
    try {
      await onAdjustStock({
        productId: target.id,
        adjustmentType: 'SALE',
        quantityDelta: -qty,
        reason: formattedReason,
      });
      if (scopedProduct && scopedProduct.id === target.id) {
        const res = await fetchInventoryLogsApi(target.id, 200).catch(() => null);
        if (res) setScopedLogs(res.logs);
      }
      setWaModalOpen(false);
    } catch (err) {
      setWaError(err instanceof Error ? err.message : 'Unable to log WhatsApp sale.');
    } finally {
      setWaSaving(false);
    }
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalProduct) return;
    setModalError('');

    const raw = Math.round(Number(quantityInput) || 0);
    if (adjustmentType !== 'CORRECTION' && raw < 0) {
      setModalError(`Enter a positive quantity for ${adjustmentType} adjustments.`);
      return;
    }

    const delta = computeSignedDelta();
    if (delta === 0) {
      setModalError('Enter a non-zero quantity to adjust.');
      return;
    }
    if (Math.abs(delta) > 100_000) {
      setModalError('Adjustment quantity cannot exceed 100,000 units.');
      return;
    }
    if (modalProduct.stock + delta < 0) {
      setModalError(
        `Stock cannot drop below 0 (current: ${modalProduct.stock}, adjustment: ${delta}).`,
      );
      return;
    }
    if (modalProduct.stock + delta > 100_000) {
      setModalError(
        `Stock cannot exceed 100,000 units (current: ${modalProduct.stock}, adjustment: ${delta}).`,
      );
      return;
    }

    setBusyId(modalProduct.id);
    try {
      await onAdjustStock({
        productId: modalProduct.id,
        ...(modalVariantSku ? { variantSku: modalVariantSku } : {}),
        adjustmentType,
        quantityDelta: delta,
        reason: reason.trim() || `${adjustmentType} adjustment`,
      });
      if (scopedProduct && scopedProduct.id === modalProduct.id) {
        const res = await fetchInventoryLogsApi(modalProduct.id, 200).catch(() => null);
        if (res) setScopedLogs(res.logs);
      }
      setModalProduct(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    let csv = '';
    let filename = '';
    const stamp = new Date().toISOString().slice(0, 10);

    if (tab === 'LOGS') {
      const headers = [
        'Timestamp',
        'Product Title',
        'SKU',
        'Type',
        'Previous Stock',
        'Delta',
        'New Stock',
        'Reason',
        'Admin',
      ];
      const rows = filteredLogs.map((l) => [
        l.timestamp,
        l.productTitle,
        l.sku,
        l.adjustmentType,
        l.previousStock,
        l.delta,
        l.newStock,
        l.reason,
        l.adminUser,
      ]);
      csv = [headers, ...rows]
        .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
        .join('\n');
      filename = `haibahair-inventory-logs-${stamp}.csv`;
    } else {
      const headers = [
        'SKU',
        'Title',
        'Category',
        'Status',
        'Price (KES)',
        'Cost Price (KES)',
        'Margin (%)',
        'Stock Units',
        'Low Threshold',
        'Retail Stock Value (KES)',
        'Cost Stock Value (KES)',
      ];
      const rows = filteredProducts.map((p) => {
        const cost = p.costPriceKes ?? 0;
        const marginPct = p.price > 0 && cost > 0 ? Math.round(((p.price - cost) / p.price) * 100) : '';
        return [
          p.sku,
          p.title,
          p.category,
          p.status,
          p.price,
          cost || '',
          marginPct,
          p.stock,
          p.lowStockThreshold,
          p.stock * p.price,
          cost ? p.stock * cost : '',
        ];
      });
      csv = [headers, ...rows]
        .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
        .join('\n');
      filename = `haibahair-inventory-${tab.toLowerCase()}-${stamp}.csv`;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openWaModal}
            disabled={sellableProducts.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Log WhatsApp Sale</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={tab === 'LOGS' ? filteredLogs.length === 0 : filteredProducts.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-xs font-semibold text-white hover:border-gold-500 hover:text-gold-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{tab === 'LOGS' ? 'Export Logs CSV' : 'Export CSV'}</span>
          </button>
        </div>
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
          <p className="text-xs text-zinc-400">Retail Stock Value</p>
          <p className="text-xl font-mono tabular-nums font-semibold text-gold-300 mt-1.5 truncate">
            {formatKes(summary.inventoryValueKes)}
          </p>
        </div>
      </div>

      {/* Filter Tabs, Scope & Search */}
      <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setLogPage(1);
                }}
                placeholder={tab === 'LOGS' ? 'Search audit logs...' : 'Search SKU or title...'}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-700 bg-obsidian-950 text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              />
            </div>

            {tab !== 'LOGS' ? (
              <select
                value={statusScope}
                onChange={(e) => setStatusScope(e.target.value as StatusScope)}
                aria-label="Filter inventory by catalog status"
                className="px-3 py-2 text-xs rounded-lg border border-zinc-700 bg-obsidian-950 text-white focus:outline-none focus:border-gold-500"
              >
                <option value="LIVE_AND_DRAFT">
                  Active + Draft ({activeCount + draftCount})
                </option>
                <option value="ACTIVE">Active Only ({activeCount})</option>
                <option value="DRAFT">Draft Only ({draftCount})</option>
                <option value="ARCHIVED">Archived Only ({archivedCount})</option>
              </select>
            ) : (
              <>
                <select
                  value={logTypeFilter}
                  onChange={(e) => {
                    setLogTypeFilter(e.target.value as 'ALL' | InventoryAdjustmentType);
                    setLogPage(1);
                  }}
                  aria-label="Filter movement logs by type"
                  className="px-3 py-2 text-xs rounded-lg border border-zinc-700 bg-obsidian-950 text-white focus:outline-none focus:border-gold-500"
                >
                  <option value="ALL">All Types</option>
                  {ADJUSTMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                <select
                  value={logDateFilter}
                  onChange={(e) => {
                    setLogDateFilter(e.target.value as LogDateRange);
                    setLogPage(1);
                  }}
                  aria-label="Filter movement logs by date range"
                  className="px-3 py-2 text-xs rounded-lg border border-zinc-700 bg-obsidian-950 text-white focus:outline-none focus:border-gold-500"
                >
                  <option value="ALL">All Dates</option>
                  <option value="TODAY">Today</option>
                  <option value="7D">Last 7 Days</option>
                  <option value="30D">Last 30 Days</option>
                  <option value="90D">Last 90 Days</option>
                </select>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-obsidian-950 border border-zinc-800 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'ALL', label: `All Items (${summary.totalSkus})` },
                { id: 'LOW', label: `Low Stock (${summary.lowStockCount})` },
                { id: 'OUT', label: `Out of Stock (${summary.outOfStockCount})` },
                { id: 'LOGS', label: `Movement Log (${activeLogSource.length})` },
                { id: 'ALERTS', label: `Notify List (${alerts.filter((a) => a.status === 'PENDING').length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  if (item.id === 'LOGS') setLogPage(1);
                  if (item.id === 'ALERTS') void loadAlerts();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-gold-500 text-obsidian-950 font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {item.id === 'LOGS' && <History className="w-3.5 h-3.5 shrink-0" />}
                {item.id === 'ALERTS' && <Bell className="w-3.5 h-3.5 shrink-0" />}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {tab === 'LOGS' && scopedProduct && (
          <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-gold-500/10 border border-gold-500/30 text-xs text-gold-100">
            <span>
              Showing full movement history for{' '}
              <span className="font-semibold text-white">{scopedProduct.title}</span> (
              <span className="font-mono">{scopedProduct.sku}</span>)
            </span>
            <button
              type="button"
              onClick={clearProductHistory}
              className="inline-flex items-center gap-1 text-gold-300 hover:text-white font-medium shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Show All Products</span>
            </button>
          </div>
        )}

        {tab !== 'LOGS' && statusScope === 'ARCHIVED' && (
          <div className="px-3 py-2 rounded-lg bg-zinc-800/60 border border-zinc-700 text-xs text-zinc-300">
            Archived products are hidden from the storefront. Review any remaining units here before restocking or liquidating.
          </div>
        )}
      </div>

      {/* Main Content Table */}
      <div className="bg-obsidian-900 border border-zinc-800 rounded-xl overflow-hidden">
        {tab === 'ALERTS' ? (
          loadingAlerts ? (
            <p className="p-8 text-sm text-zinc-400">Loading restock requests...</p>
          ) : alerts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-7 h-7 text-gold-400/70 mx-auto" />
              <p className="text-sm font-medium text-white">No restock requests yet</p>
              <p className="text-xs text-zinc-400">
                Shoppers who sign up on sold-out product pages appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-400">
                    <th className="py-3 px-4">Requested</th>
                    <th className="py-3 px-4">Product / Variant</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {alerts.map((alert) => (
                    <tr key={alert.id} className="hover:bg-zinc-800/30">
                      <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">
                        {formatDateTime(alert.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-white">{alert.productTitle}</p>
                        <p className="text-[11px] font-mono text-zinc-500">
                          {alert.variantSku || alert.sku}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-200">
                        {alert.channel}: {alert.contact}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          label={alert.status === 'NOTIFIED' ? 'Notified' : 'Pending'}
                          tone={alert.status === 'NOTIFIED' ? 'success' : 'warning'}
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {alert.channel === 'WHATSAPP' && (
                          <a
                            href={getWhatsAppHref(
                              alert.contact,
                              `Hello from HaibaHair! Great news — ${alert.productTitle} (${alert.variantSku || alert.sku}) is back in stock.`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await updateRestockAlertStatusAdmin(
                              alert.id,
                              alert.status === 'NOTIFIED' ? 'PENDING' : 'NOTIFIED',
                            );
                            await loadAlerts();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-700 text-zinc-200 hover:border-gold-500 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{alert.status === 'NOTIFIED' ? 'Reopen' : 'Mark Notified'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteRestockAlertAdmin(alert.id);
                            await loadAlerts();
                          }}
                          aria-label="Delete alert"
                          className="p-1.5 rounded border border-zinc-800 text-zinc-500 hover:text-rose-400 cursor-pointer align-middle"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'LOGS' ? (
          <>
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
                  {loading || loadingScopedLogs ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="py-4 px-4" colSpan={6}>
                          <div className="h-7 bg-zinc-800/60 rounded" />
                        </td>
                      </tr>
                    ))
                  ) : paginatedLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-sm text-zinc-400">
                        {activeLogSource.length === 0
                          ? 'No inventory movements logged yet.'
                          : 'No movement logs match your selected filters.'}
                      </td>
                    </tr>
                  ) : (
                    paginatedLogs.map((entry) => (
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
                            tone={getAdjustmentBadgeTone(entry.adjustmentType)}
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
                        <td className="py-3 px-4 text-zinc-300 max-w-[260px] truncate" title={entry.reason}>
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

            {filteredLogs.length > LOGS_PAGE_SIZE && (
              <div className="px-4 py-3 border-t border-zinc-800 bg-obsidian-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-400">
                <span className="tabular-nums">
                  Showing {(safeLogPage - 1) * LOGS_PAGE_SIZE + 1}–
                  {Math.min(safeLogPage * LOGS_PAGE_SIZE, filteredLogs.length)} of{' '}
                  {filteredLogs.length} entries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeLogPage <= 1}
                    onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-700 bg-obsidian-900 text-zinc-200 hover:border-gold-500 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {safeLogPage} / {totalLogPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeLogPage >= totalLogPages}
                    onClick={() => setLogPage((p) => Math.min(totalLogPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-700 bg-obsidian-900 text-zinc-200 hover:border-gold-500 disabled:opacity-40 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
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
                              <div className="flex items-center gap-1.5">
                                <p className="font-medium text-white truncate max-w-[190px]">
                                  {product.title}
                                </p>
                                {product.status !== 'ACTIVE' && (
                                  <StatusBadge
                                    label={product.status === 'DRAFT' ? 'Draft' : 'Archived'}
                                    tone="neutral"
                                  />
                                )}
                              </div>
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
                              disabled={busy || product.stock >= 100_000}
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
                              const raw = e.target.value.trim();
                              const parsed = Number(raw);
                              if (!raw || !Number.isFinite(parsed) || parsed < 0) {
                                e.target.value = String(product.lowStockThreshold);
                                return;
                              }
                              const next = Math.min(10_000, Math.max(0, Math.round(parsed)));
                              if (next !== parsed) {
                                e.target.value = String(next);
                              }
                              if (next !== product.lowStockThreshold) {
                                void onUpdateThreshold(product.id, next);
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
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void viewProductHistory(product)}
                              title={`View movement history for ${product.sku}`}
                              aria-label={`View movement history for ${product.title}`}
                              className="p-1.5 rounded-md border border-zinc-700 bg-obsidian-950 text-zinc-400 hover:border-gold-500/50 hover:text-gold-300 cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openModal(product)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gold-500/40 bg-obsidian-950 text-gold-300 hover:bg-gold-500/15 font-medium cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span>Adjust</span>
                            </button>
                          </div>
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
              {modalProduct.variantStock && Object.keys(modalProduct.variantStock).length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Variant SKU (optional)
                  </label>
                  <select
                    value={modalVariantSku}
                    onChange={(e) => setModalVariantSku(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-xs font-mono text-white"
                  >
                    <option value="">Overall Product Stock</option>
                    {Object.entries(modalProduct.variantStock).map(([skuKey, count]) => (
                      <option key={skuKey} value={skuKey}>
                        {skuKey} ({count} units)
                      </option>
                    ))}
                  </select>
                </div>
              )}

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
                  <option value="DAMAGED">DAMAGED (deduct damaged/lost units)</option>
                  <option value="GIFT">GIFT (deduct PR/gifted units)</option>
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
                  min={adjustmentType === 'CORRECTION' ? -100000 : 1}
                  max={100000}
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
                disabled={
                  busyId === modalProduct.id ||
                  previewNewStock < 0 ||
                  previewNewStock > 100_000 ||
                  previewDelta === 0
                }
                className="px-4 py-2 rounded-lg bg-gold-500 text-obsidian-950 text-xs font-semibold hover:bg-gold-400 disabled:opacity-50 cursor-pointer"
              >
                {busyId === modalProduct.id ? 'Saving...' : 'Apply Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Quick Log WhatsApp Sale Modal */}
      {waModalOpen && (() => {
        const selectedWaProduct = products.find((p) => p.id === waProductId) || null;
        const waNextStock = selectedWaProduct
          ? selectedWaProduct.stock - Math.round(Number(waQuantity) || 0)
          : 0;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Log WhatsApp sale"
          >
            <div className="absolute inset-0 bg-black/75" onClick={() => setWaModalOpen(false)} />
            <form
              onSubmit={handleWaSaleSubmit}
              className="relative z-10 w-full max-w-md bg-obsidian-900 border border-zinc-800 rounded-xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">Log WhatsApp Sale</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Deduct units sold directly via WhatsApp or walk-in and tag the movement log.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWaModalOpen(false)}
                  aria-label="Close modal"
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {waError && (
                <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200">
                  {waError}
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Product
                  </label>
                  <select
                    value={waProductId}
                    onChange={(e) => setWaProductId(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white"
                  >
                    {sellableProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.sku} · {p.stock} left)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Quantity Sold
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={selectedWaProduct?.stock || 1}
                    value={waQuantity}
                    onChange={(e) => setWaQuantity(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Customer / WhatsApp Phone (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={waCustomerRef}
                    onChange={(e) => setWaCustomerRef(e.target.value)}
                    placeholder="e.g. Amina · 0712 345 678"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white placeholder:text-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Delivery / Payment Note (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={waNote}
                    onChange={(e) => setWaNote(e.target.value)}
                    placeholder="e.g. M-Pesa Till, Nyali boda rider"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-sm text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              {selectedWaProduct && (
                <div className="p-3 rounded-lg bg-obsidian-950 border border-zinc-800 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Resulting stock balance</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      waNextStock < 0 ? 'text-rose-400' : 'text-emerald-300'
                    }`}
                  >
                    {selectedWaProduct.stock} → {waNextStock} units
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWaModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-200 hover:border-zinc-500 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    waSaving ||
                    !selectedWaProduct ||
                    waQuantity < 1 ||
                    waNextStock < 0
                  }
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-obsidian-950 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                >
                  {waSaving ? 'Logging Sale...' : 'Deduct Sale'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
}
