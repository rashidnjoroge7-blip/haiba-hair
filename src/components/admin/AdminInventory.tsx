import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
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
import { computeReservedTotals } from '../../lib/reservations';
import type { RestockAlert, StockReservation } from '../../lib/types';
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
  activeReservations?: StockReservation[];
  loading: boolean;
  onAdjustStock: (payload: StockAdjustmentPayload) => Promise<void>;
  onUpdateThreshold: (productId: string, threshold: number) => Promise<void>;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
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
  activeReservations = [],
  loading,
  onAdjustStock,
  onUpdateThreshold,
  onNotify,
}: AdminInventoryProps) {
  const reservedTotals = useMemo(
    () => computeReservedTotals(activeReservations),
    [activeReservations],
  );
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
  const [alertsError, setAlertsError] = useState('');
  const [alertBusyId, setAlertBusyId] = useState<string | null>(null);

  const loadAlerts = async () => {
    setLoadingAlerts(true);
    setAlertsError('');
    try {
      const items = await fetchRestockAlertsAdmin();
      setAlerts(items);
    } catch (err) {
      setAlertsError(
        err instanceof Error ? err.message : 'Unable to load restock requests right now.',
      );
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
  const [waVariantSku, setWaVariantSku] = useState('');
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

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return alerts;
    return alerts.filter(
      (a) =>
        a.productTitle.toLowerCase().includes(q) ||
        a.sku.toLowerCase().includes(q) ||
        (a.variantSku || '').toLowerCase().includes(q) ||
        a.contact.toLowerCase().includes(q) ||
        a.channel.toLowerCase().includes(q) ||
        a.status.toLowerCase().includes(q),
    );
  }, [alerts, search]);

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

  const hasVariantTracking = (product: CommerceProduct | null | undefined) =>
    Boolean(product?.variantStock && Object.keys(product.variantStock).length > 0);

  const pickFirstInStockVariant = (product: CommerceProduct | undefined): string => {
    if (!product?.variantStock) return '';
    const entries = Object.entries(product.variantStock);
    const inStock = entries.find(([, qty]) => qty > 0);
    return inStock ? inStock[0] : entries[0]?.[0] || '';
  };

  const runQuickDelta = async (product: CommerceProduct, delta: number) => {
    if (hasVariantTracking(product)) {
      openModal(product);
      return;
    }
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
      if (scopedProduct && scopedProduct.id === product.id) {
        const res = await fetchInventoryLogsApi(product.id, 200).catch(() => null);
        if (res) setScopedLogs(res.logs);
      }
    } catch {
      // Parent displays error toast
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
    setWaVariantSku(pickFirstInStockVariant(defaultProduct));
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
    const tracksVariants = hasVariantTracking(target);
    if (tracksVariants && (!waVariantSku || !(target.variantStock && waVariantSku in target.variantStock))) {
      setWaError('Select a variant SKU for this product.');
      return;
    }
    const availableStock =
      tracksVariants && target.variantStock
        ? Math.max(0, Math.round(target.variantStock[waVariantSku] ?? 0))
        : target.stock;
    const labelSku = tracksVariants ? waVariantSku : target.sku;
    const qty = Math.round(Number(waQuantity) || 0);
    if (qty <= 0) {
      setWaError('Enter a sold quantity of at least 1.');
      return;
    }
    if (qty > availableStock) {
      setWaError(`Only ${availableStock} unit${availableStock === 1 ? '' : 's'} available for ${labelSku}.`);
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
        ...(tracksVariants ? { variantSku: waVariantSku } : {}),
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

    const tracksVariants = hasVariantTracking(modalProduct);
    if (
      tracksVariants &&
      (!modalVariantSku || !(modalProduct.variantStock && modalVariantSku in modalProduct.variantStock))
    ) {
      setModalError('Select a specific variant SKU to adjust.');
      return;
    }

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

    const currentBalance =
      tracksVariants && modalProduct.variantStock
        ? Math.max(0, Math.round(modalProduct.variantStock[modalVariantSku] ?? 0))
        : modalProduct.stock;
    const balanceLabel = tracksVariants ? `variant ${modalVariantSku}` : 'stock';

    if (currentBalance + delta < 0) {
      setModalError(
        `${balanceLabel} cannot drop below 0 (current: ${currentBalance}, adjustment: ${delta}).`,
      );
      return;
    }
    if (currentBalance + delta > 100_000) {
      setModalError(
        `${balanceLabel} cannot exceed 100,000 units (current: ${currentBalance}, adjustment: ${delta}).`,
      );
      return;
    }
    if (tracksVariants && modalProduct.stock + delta > 100_000) {
      setModalError(
        `Combined product stock cannot exceed 100,000 units (current total: ${modalProduct.stock}, adjustment: ${delta}).`,
      );
      return;
    }

    setBusyId(modalProduct.id);
    try {
      await onAdjustStock({
        productId: modalProduct.id,
        ...(tracksVariants ? { variantSku: modalVariantSku } : {}),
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
    } else if (tab === 'ALERTS') {
      const headers = ['Requested', 'Product Title', 'SKU', 'Variant SKU', 'Channel', 'Contact', 'Status'];
      const rows = filteredAlerts.map((a) => [
        a.createdAt,
        a.productTitle,
        a.sku,
        a.variantSku || '',
        a.channel,
        a.contact,
        a.status,
      ]);
      csv = [headers, ...rows]
        .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
        .join('\n');
      filename = `haibahair-restock-alerts-${stamp}.csv`;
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
  const modalTracksVariants = hasVariantTracking(modalProduct);
  const modalCurrentBalance =
    modalProduct && modalTracksVariants && modalProduct.variantStock
      ? Math.max(0, Math.round(modalProduct.variantStock[modalVariantSku] ?? 0))
      : modalProduct?.stock ?? 0;
  const previewNewStock = modalCurrentBalance + previewDelta;
  const previewTotalStock = modalProduct ? modalProduct.stock + previewDelta : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Inventory Control
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Atomic stock adjustments, alert thresholds, and immutable movement audit trail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openWaModal}
            disabled={sellableProducts.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Log WhatsApp Sale</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={
              tab === 'LOGS'
                ? filteredLogs.length === 0
                : tab === 'ALERTS'
                ? filteredAlerts.length === 0
                : filteredProducts.length === 0
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-semibold text-zinc-900 dark:text-white hover:border-gold-500 hover:text-gold-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>
              {tab === 'LOGS'
                ? 'Export Logs CSV'
                : tab === 'ALERTS'
                ? 'Export Alerts CSV'
                : 'Export CSV'}
            </span>
          </button>
        </div>
      </div>

      {/* 5 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Total SKUs</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-900 dark:text-white mt-1.5">
            {summary.totalSkus}
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Units in Stock</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-900 dark:text-white mt-1.5">
            {summary.totalUnits}
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Low-Stock Alerts</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-gold-400 mt-1.5">
            {summary.lowStockCount}
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Out of Stock</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400 mt-1.5">
            {summary.outOfStockCount}
          </p>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Retail Stock Value</p>
          <p className="text-xl font-mono tabular-nums font-semibold text-gold-300 mt-1.5 truncate">
            {formatKes(summary.inventoryValueKes)}
          </p>
        </div>
      </div>

      {/* Filter Tabs, Scope & Search */}
      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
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
                placeholder={
                  tab === 'LOGS'
                    ? 'Search audit logs...'
                    : tab === 'ALERTS'
                    ? 'Search product, SKU, or contact...'
                    : 'Search SKU or title...'
                }
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              />
            </div>

            {tab !== 'LOGS' && tab !== 'ALERTS' ? (
              <select
                value={statusScope}
                onChange={(e) => setStatusScope(e.target.value as StatusScope)}
                aria-label="Filter inventory by catalog status"
                className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white focus:outline-none focus:border-gold-500"
              >
                <option value="LIVE_AND_DRAFT">
                  Active + Draft ({activeCount + draftCount})
                </option>
                <option value="ACTIVE">Active Only ({activeCount})</option>
                <option value="DRAFT">Draft Only ({draftCount})</option>
                <option value="ARCHIVED">Archived Only ({archivedCount})</option>
              </select>
            ) : tab === 'ALERTS' ? null : (
              <>
                <select
                  value={logTypeFilter}
                  onChange={(e) => {
                    setLogTypeFilter(e.target.value as 'ALL' | InventoryAdjustmentType);
                    setLogPage(1);
                  }}
                  aria-label="Filter movement logs by type"
                  className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white focus:outline-none focus:border-gold-500"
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
                  className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white focus:outline-none focus:border-gold-500"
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

          <div className="flex items-center gap-1 p-1 bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto">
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
                    ? 'bg-gold-500 text-[#09090B] font-semibold'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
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
              <span className="font-semibold text-zinc-900 dark:text-white">{scopedProduct.title}</span> (
              <span className="font-mono">{scopedProduct.sku}</span>)
            </span>
            <button
              type="button"
              onClick={clearProductHistory}
              className="inline-flex items-center gap-1 text-gold-300 hover:text-zinc-950 dark:hover:text-white font-medium shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Show All Products</span>
            </button>
          </div>
        )}

        {tab !== 'LOGS' && statusScope === 'ARCHIVED' && (
          <div className="px-3 py-2 rounded-lg bg-zinc-200/60 dark:bg-zinc-800/60 border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-700 dark:text-zinc-300">
            Archived products are hidden from the storefront. Review any remaining units here before restocking or liquidating.
          </div>
        )}
      </div>

      {/* Main Content Table */}
      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        {tab === 'ALERTS' ? (
          loadingAlerts ? (
            <p className="p-8 text-sm text-zinc-600 dark:text-zinc-400">Loading restock requests...</p>
          ) : alertsError ? (
            <div className="p-8 text-center space-y-3">
              <AlertCircle className="w-7 h-7 text-rose-600 dark:text-rose-400 mx-auto" />
              <p className="text-sm font-medium text-zinc-900 dark:text-white">Could not load restock requests</p>
              <p className="text-xs text-rose-700 dark:text-rose-300 max-w-md mx-auto">{alertsError}</p>
              <button
                type="button"
                onClick={() => void loadAlerts()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : filteredAlerts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-7 h-7 text-gold-400/70 mx-auto" />
              <p className="text-sm font-medium text-zinc-900 dark:text-white">
                {alerts.length === 0
                  ? 'No restock requests yet'
                  : 'No restock requests match your search'}
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Shoppers who sign up on sold-out product pages appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                    <th className="py-3 px-4">Requested</th>
                    <th className="py-3 px-4">Product / Variant</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {filteredAlerts.map((alert) => {
                    const alertBusy = alertBusyId === alert.id;
                    return (
                      <tr key={alert.id} className="hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30">
                        <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                          {formatDateTime(alert.createdAt)}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-zinc-900 dark:text-white">{alert.productTitle}</p>
                          <p className="text-[11px] font-mono text-zinc-500">
                            {alert.variantSku || alert.sku}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono text-zinc-800 dark:text-zinc-200">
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={alertBusy}
                            onClick={async () => {
                              setAlertBusyId(alert.id);
                              try {
                                await updateRestockAlertStatusAdmin(
                                  alert.id,
                                  alert.status === 'NOTIFIED' ? 'PENDING' : 'NOTIFIED',
                                );
                                await loadAlerts();
                                onNotify?.(
                                  alert.status === 'NOTIFIED'
                                    ? 'Alert reopened.'
                                    : 'Marked customer as notified.',
                                );
                              } catch (err) {
                                onNotify?.(
                                  err instanceof Error ? err.message : 'Unable to update alert status.',
                                  'error',
                                );
                              } finally {
                                setAlertBusyId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500 disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{alert.status === 'NOTIFIED' ? 'Reopen' : 'Mark Notified'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={alertBusy}
                            onClick={async () => {
                              setAlertBusyId(alert.id);
                              try {
                                await deleteRestockAlertAdmin(alert.id);
                                await loadAlerts();
                                onNotify?.('Restock alert removed.');
                              } catch (err) {
                                onNotify?.(
                                  err instanceof Error ? err.message : 'Unable to delete alert.',
                                  'error',
                                );
                              } finally {
                                setAlertBusyId(null);
                              }
                            }}
                            aria-label="Delete alert"
                            className="p-1.5 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-rose-400 disabled:opacity-50 cursor-pointer align-middle"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'LOGS' ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Product &amp; SKU</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Change</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80 text-xs">
                  {loading || loadingScopedLogs ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="py-4 px-4" colSpan={6}>
                          <div className="h-7 bg-zinc-200/60 dark:bg-zinc-800/60 rounded" />
                        </td>
                      </tr>
                    ))
                  ) : paginatedLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-sm text-zinc-600 dark:text-zinc-400">
                        {activeLogSource.length === 0
                          ? 'No inventory movements logged yet.'
                          : 'No movement logs match your selected filters.'}
                      </td>
                    </tr>
                  ) : (
                    paginatedLogs.map((entry) => (
                      <tr key={entry.id} className="hover:bg-zinc-200/35 dark:hover:bg-zinc-800/35">
                        <td className="py-3 px-4 font-mono text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                          {formatDateTime(entry.timestamp)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-zinc-900 dark:text-white truncate max-w-[210px]">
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
                          <span className="font-semibold text-zinc-900 dark:text-white">{entry.newStock}</span>{' '}
                          <span
                            className={
                              entry.delta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            ({entry.delta > 0 ? `+${entry.delta}` : entry.delta})
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300 max-w-[260px] truncate" title={entry.reason}>
                          {entry.reason}
                        </td>
                        <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                          {entry.adminUser}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredLogs.length > LOGS_PAGE_SIZE && (
              <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-obsidian-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-800 dark:text-zinc-200 hover:border-gold-500 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                    {safeLogPage} / {totalLogPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeLogPage >= totalLogPages}
                    onClick={() => setLogPage((p) => Math.min(totalLogPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-800 dark:text-zinc-200 hover:border-gold-500 disabled:opacity-40 cursor-pointer"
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
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Quick Adjust</th>
                  <th className="py-3 px-4 text-center">Low Alert</th>
                  <th className="py-3 px-4 text-right">Unit Value</th>
                  <th className="py-3 px-4 text-right">Stock Value</th>
                  <th className="py-3 px-4 text-right">Action</th>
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
                ) : filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-sm text-zinc-600 dark:text-zinc-400">
                      No inventory items match the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((product) => {
                    const stockInfo = getStockLabel(product.stock, product.lowStockThreshold);
                    const busy = busyId === product.id;

                    return (
                      <tr key={product.id} className="hover:bg-zinc-200/35 dark:hover:bg-zinc-800/35">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-9 rounded-md overflow-hidden bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 shrink-0">
                              <ProductMedia
                                src={product.images?.[0] || ''}
                                alt={product.title}
                                visualKey={product.visualKey}
                                category={product.category}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="font-medium text-zinc-900 dark:text-white truncate max-w-[190px]">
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
                          {hasVariantTracking(product) ? (
                            <button
                              type="button"
                              onClick={() => openModal(product)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-[11px] font-mono tabular-nums text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                              title="Pick a variant SKU to adjust stock"
                            >
                              <span className="font-semibold text-zinc-900 dark:text-white">{product.stock}</span>
                              <span className="text-zinc-500">
                                ({Object.keys(product.variantStock!).length} var)
                              </span>
                            </button>
                          ) : (
                            <div className="inline-flex items-center border border-zinc-300 dark:border-zinc-700 rounded-md bg-obsidian-950">
                              <button
                                type="button"
                                disabled={busy || product.stock <= 0}
                                onClick={() => runQuickDelta(product, -1)}
                                aria-label={`Decrease stock for ${product.title}`}
                                className="p-1.5 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-10 text-center font-mono tabular-nums font-medium text-zinc-900 dark:text-white">
                                {product.stock}
                              </span>
                              <button
                                type="button"
                                disabled={busy || product.stock >= 100_000}
                                onClick={() => runQuickDelta(product, 1)}
                                aria-label={`Increase stock for ${product.title}`}
                                className="p-1.5 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                          {(reservedTotals.byProduct.get(product.id) || 0) > 0 && (
                            <p className="mt-1 text-[10px] font-mono text-gold-300 whitespace-nowrap">
                              {reservedTotals.byProduct.get(product.id)} held in checkout
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-4 text-center">
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            defaultValue={product.lowStockThreshold}
                            key={`${product.id}-thr-${product.lowStockThreshold}`}
                            onBlur={async (e) => {
                              const inputEl = e.currentTarget;
                              const raw = inputEl.value.trim();
                              const parsed = Number(raw);
                              if (!raw || !Number.isFinite(parsed) || parsed < 0) {
                                inputEl.value = String(product.lowStockThreshold);
                                return;
                              }
                              const next = Math.min(10_000, Math.max(0, Math.round(parsed)));
                              if (next !== parsed) {
                                inputEl.value = String(next);
                              }
                              if (next !== product.lowStockThreshold) {
                                try {
                                  await onUpdateThreshold(product.id, next);
                                } catch {
                                  inputEl.value = String(product.lowStockThreshold);
                                }
                              }
                            }}
                            aria-label={`Low stock threshold for ${product.title}`}
                            className="w-14 px-2 py-1 text-center font-mono tabular-nums text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-gold-500"
                          />
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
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
                              className="p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-600 dark:text-zinc-400 hover:border-gold-500/50 hover:text-gold-300 cursor-pointer"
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
            className="relative z-10 w-full max-w-md bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-white">Restock / Adjust Stock</h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  {modalProduct.title} · <span className="font-mono">{modalProduct.sku}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalProduct(null)}
                aria-label="Close modal"
                className="p-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
                {modalError}
              </div>
            )}

            <div className="space-y-3">
              {modalTracksVariants && modalProduct.variantStock && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Variant SKU (required)
                  </label>
                  <select
                    required
                    value={modalVariantSku}
                    onChange={(e) => {
                      setModalVariantSku(e.target.value);
                      setModalError('');
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-mono text-zinc-900 dark:text-white"
                  >
                    {Object.entries(modalProduct.variantStock).map(([skuKey, count]) => (
                      <option key={skuKey} value={skuKey}>
                        {skuKey} ({count} units)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Adjustment Type
                </label>
                <select
                  value={adjustmentType}
                  onChange={(e) => {
                    const nextType = e.target.value as InventoryAdjustmentType;
                    setAdjustmentType(nextType);
                    setModalError('');
                    if (nextType !== 'CORRECTION') {
                      setQuantityInput((prev) => {
                        const abs = Math.abs(Math.round(Number(prev) || 0));
                        return abs > 0 ? abs : 1;
                      });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white"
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
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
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
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-zinc-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Reason / Reference Note
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Supplier delivery batch #HH-14"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-600 dark:text-zinc-400">
                  {modalTracksVariants ? `${modalVariantSku} balance` : 'Resulting stock balance'}
                </span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    previewNewStock < 0 || previewNewStock > 100_000
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-gold-300'
                  }`}
                >
                  {modalCurrentBalance} → {previewNewStock} units
                </span>
              </div>
              {modalTracksVariants && (
                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span>Combined product total</span>
                  <span
                    className={`font-mono tabular-nums ${
                      previewTotalStock > 100_000 ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {modalProduct.stock} → {previewTotalStock} units
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalProduct(null)}
                className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-zinc-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  busyId === modalProduct.id ||
                  previewNewStock < 0 ||
                  previewNewStock > 100_000 ||
                  previewTotalStock > 100_000 ||
                  previewDelta === 0
                }
                className="px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-50 cursor-pointer"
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
        const waTracksVariants = hasVariantTracking(selectedWaProduct);
        const waCurrentStock =
          selectedWaProduct && waTracksVariants && selectedWaProduct.variantStock
            ? Math.max(0, Math.round(selectedWaProduct.variantStock[waVariantSku] ?? 0))
            : selectedWaProduct?.stock ?? 0;
        const waNextStock = waCurrentStock - Math.round(Number(waQuantity) || 0);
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
              className="relative z-10 w-full max-w-md bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-white">Log WhatsApp Sale</h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                    Deduct units sold directly via WhatsApp or walk-in and tag the movement log.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWaModalOpen(false)}
                  aria-label="Close modal"
                  className="p-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {waError && (
                <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
                  {waError}
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Product
                  </label>
                  <select
                    value={waProductId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const nextProd = products.find((p) => p.id === nextId);
                      setWaProductId(nextId);
                      setWaVariantSku(pickFirstInStockVariant(nextProd));
                      setWaQuantity(1);
                      setWaError('');
                    }}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white"
                  >
                    {sellableProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.sku} · {p.stock} left)
                      </option>
                    ))}
                  </select>
                </div>

                {selectedWaProduct && waTracksVariants && selectedWaProduct.variantStock && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Variant SKU (required)
                    </label>
                    <select
                      required
                      value={waVariantSku}
                      onChange={(e) => {
                        setWaVariantSku(e.target.value);
                        setWaError('');
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-mono text-zinc-900 dark:text-white"
                    >
                      {Object.entries(selectedWaProduct.variantStock).map(([skuKey, count]) => (
                        <option key={skuKey} value={skuKey} disabled={count <= 0}>
                          {skuKey} ({count} left)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Quantity Sold
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={Math.max(1, waCurrentStock)}
                    value={waQuantity}
                    onChange={(e) => setWaQuantity(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm font-mono tabular-nums text-zinc-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Customer / WhatsApp Phone (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={waCustomerRef}
                    onChange={(e) => setWaCustomerRef(e.target.value)}
                    placeholder="e.g. Amina · 0712 345 678"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Delivery / Payment Note (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={waNote}
                    onChange={(e) => setWaNote(e.target.value)}
                    placeholder="e.g. M-Pesa Till, Nyali boda rider"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
                  />
                </div>
              </div>

              {selectedWaProduct && (
                <div className="p-3 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
                  <span className="text-zinc-600 dark:text-zinc-400">
                    {waTracksVariants ? `${waVariantSku} balance` : 'Resulting stock balance'}
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      waNextStock < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {waCurrentStock} → {waNextStock} units
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWaModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-zinc-500 cursor-pointer"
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
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-[#09090B] text-xs font-semibold hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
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
