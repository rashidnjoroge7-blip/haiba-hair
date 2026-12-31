import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { escapeCsvCell } from '../../lib/adminApi';
import {
  buildCustomerProfiles,
  matchesCustomerSearch,
  VIP_SPEND_THRESHOLD_KES,
  type CustomerProfile,
  type CustomerSegment,
} from '../../lib/crm';
import { formatUserError } from '../../lib/errors';
import { formatDateTime, formatKes, getWhatsAppHref } from '../../lib/format';
import {
  fetchRestockAlertsAdmin,
  updateRestockAlertStatusAdmin,
} from '../../lib/storeService';
import type { Order, RestockAlert } from '../../lib/types';
import type { InventoryLogEntry } from '../../../types/commerce';
import { StatusBadge } from '../StatusText';

interface AdminCustomersProps {
  orders: Order[];
  inventoryLogs: InventoryLogEntry[];
  loading?: boolean;
  onEmailCustomer?: (email: string, name: string) => void;
  onOpenOrders?: () => void;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}

type CrmTab = 'buyers' | 'leads';
type SegmentFilter = 'ALL' | CustomerSegment;
type SortOption = 'verifiedSpend' | 'orders' | 'recent' | 'name';

const SEGMENT_LABELS: Record<CustomerSegment, string> = {
  VIP: 'VIP',
  REPEAT: 'Repeat',
  NEEDS_FOLLOW_UP: 'Pending Payment',
  NEW: 'Single Order',
};

const SEGMENT_STYLES: Record<CustomerSegment, string> = {
  VIP: 'bg-gold-500/15 text-gold-300 border-gold-500/40',
  REPEAT: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  NEEDS_FOLLOW_UP: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  NEW: 'bg-zinc-200/80 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700',
};

export function AdminCustomers({
  orders = [],
  inventoryLogs = [],
  loading = false,
  onEmailCustomer,
  onOpenOrders,
  onNotify,
}: AdminCustomersProps) {
  const [tab, setTab] = useState<CrmTab>('buyers');
  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilter>('ALL');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('verifiedSpend');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Lazy-loaded warm leads from restock alerts (zero extra reads until Leads tab is opened)
  const [leads, setLeads] = useState<RestockAlert[] | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState('');
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);

  const crm = useMemo(() => buildCustomerProfiles(orders), [orders]);

  const whatsappSalesStats = useMemo(() => {
    const safeLogs = Array.isArray(inventoryLogs) ? inventoryLogs : [];
    const entries = safeLogs.filter(
      (l) => l && l.adjustmentType === 'SALE' && String(l.reason || '').includes('[WHATSAPP]'),
    );
    const units = entries.reduce((sum, l) => sum + Math.abs(Number(l.delta) || 0), 0);
    return { entries: entries.length, units };
  }, [inventoryLogs]);

  const loadLeads = useCallback(async () => {
    setLeadsLoading(true);
    setLeadsError('');
    try {
      const items = await fetchRestockAlertsAdmin();
      setLeads(items);
    } catch (err) {
      setLeadsError(formatUserError(err, 'Could not load restock alert leads.'));
    } finally {
      setLeadsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'leads' && leads === null && !leadsLoading) {
      void loadLeads();
    }
  }, [tab, leads, leadsLoading, loadLeads]);

  const filtered = useMemo(() => {
    const result = crm.customers.filter((c) => {
      if (segmentFilter !== 'ALL' && c.segment !== segmentFilter) return false;
      if (zoneFilter !== 'ALL' && c.zone !== zoneFilter) return false;
      return matchesCustomerSearch(c, search);
    });

    return [...result].sort((a, b) => {
      if (sortBy === 'orders') {
        return b.completedOrderCount - a.completedOrderCount || b.orderCount - a.orderCount || b.verifiedSpendKes - a.verifiedSpendKes;
      }
      if (sortBy === 'recent') {
        return b.lastOrderMs - a.lastOrderMs;
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      return b.verifiedSpendKes - a.verifiedSpendKes || b.pendingSpendKes - a.pendingSpendKes || b.lastOrderMs - a.lastOrderMs;
    });
  }, [crm.customers, search, segmentFilter, zoneFilter, sortBy]);

  const selectedCustomer: CustomerProfile | null = useMemo(() => {
    if (!selectedKey) return null;
    return crm.customers.find((c) => c.key === selectedKey) || null;
  }, [crm.customers, selectedKey]);

  const filteredLeads = useMemo(() => {
    if (!leads) return [];
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (a) =>
        a.contact.toLowerCase().includes(q) ||
        a.productTitle.toLowerCase().includes(q) ||
        a.sku.toLowerCase().includes(q) ||
        a.variantSku.toLowerCase().includes(q),
    );
  }, [leads, search]);

  const handleToggleLeadStatus = async (alert: RestockAlert) => {
    const nextStatus = alert.status === 'PENDING' ? 'NOTIFIED' : 'PENDING';
    setBusyLeadId(alert.id);
    try {
      await updateRestockAlertStatusAdmin(alert.id, nextStatus);
      setLeads((prev) =>
        prev ? prev.map((item) => (item.id === alert.id ? { ...item, status: nextStatus } : item)) : prev,
      );
      onNotify?.(`Marked lead as ${nextStatus.toLowerCase()}`);
    } catch (err) {
      onNotify?.(formatUserError(err, 'Could not update lead status.'), 'error');
    } finally {
      setBusyLeadId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Name',
      'Segment',
      'Phone',
      'Email',
      'Zone',
      'Last Address',
      'Completed Orders',
      'Pending Orders',
      'Cancelled/Failed Orders',
      'Total Orders',
      'Verified Spend (KES)',
      'Pending Spend (KES)',
      'Gross Order Value (KES)',
      'Last Order Date',
      'Preferred Pieces',
    ];
    const rows = filtered.map((c) => [
      c.name,
      SEGMENT_LABELS[c.segment],
      c.phone,
      c.email,
      c.zone,
      c.lastAddress,
      c.completedOrderCount,
      c.pendingOrderCount,
      c.cancelledOrFailedCount,
      c.orderCount,
      c.verifiedSpendKes,
      c.pendingSpendKes,
      c.totalOrderValueKes,
      c.lastOrderAt,
      c.preferredItems.join('; '),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `haibahair-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Customers &amp; CRM
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Deduplicated buyer profiles, verified revenue, pending follow-ups, and restock leads.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          {tab === 'leads' && (
            <button
              type="button"
              onClick={() => void loadLeads()}
              disabled={leadsLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${leadsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={tab !== 'buyers' || filtered.length === 0 || loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-semibold text-zinc-900 dark:text-white hover:border-gold-500 hover:text-gold-300 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Accurate CRM KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Active Buyers</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-900 dark:text-white mt-1.5">
            {crm.customers.length}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            {crm.vipBuyerCount} VIP (KES {VIP_SPEND_THRESHOLD_KES.toLocaleString()}+)
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Verified Revenue</p>
          <p className="text-xl sm:text-2xl font-mono tabular-nums font-semibold text-gold-300 mt-1.5">
            {formatKes(crm.totalVerifiedRevenueKes)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">Paid, non-cancelled orders</p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Repeat Buyers</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 mt-1.5">
            {crm.repeatBuyerCount}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            {crm.pendingFollowUpCount} awaiting payment
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">WhatsApp Sales Logged</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-900 dark:text-white mt-1.5">
            {whatsappSalesStats.units}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Units across {whatsappSalesStats.entries} log {whatsappSalesStats.entries === 1 ? 'entry' : 'entries'}
          </p>
        </div>
      </div>

      {crm.redactedOrderCount > 0 && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-900/70 text-xs text-zinc-600 dark:text-zinc-400">
          <ShieldCheck className="w-4 h-4 text-gold-400 shrink-0" />
          <span>
            {crm.redactedOrderCount} KDPA-anonymized {crm.redactedOrderCount === 1 ? 'order is' : 'orders are'} excluded from customer profiles, outreach buttons, and CSV exports.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-3">
        <button
          type="button"
          onClick={() => setTab('buyers')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'buyers'
              ? 'bg-gold-500 text-[#09090B]'
              : 'bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-600 hover:text-zinc-950 dark:hover:text-white'
          }`}
        >
          Checkout Buyers ({crm.customers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('leads')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'leads'
              ? 'bg-gold-500 text-[#09090B]'
              : 'bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-600 hover:text-zinc-950 dark:hover:text-white'
          }`}
        >
          Restock Leads{leads !== null ? ` (${leads.length})` : ''}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'buyers'
                ? 'Search name, 07xx/+254 phone, email, zone, unit, or ref...'
                : 'Search contact, product title, or SKU...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
          />
        </div>

        {tab === 'buyers' && (
          <div className="flex flex-wrap gap-2.5">
            <select
              value={segmentFilter}
              onChange={(e) => setSegmentFilter(e.target.value as SegmentFilter)}
              aria-label="Filter by segment"
              className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-gold-500"
            >
              <option value="ALL">All Segments</option>
              <option value="VIP">VIP (KES {VIP_SPEND_THRESHOLD_KES.toLocaleString()}+)</option>
              <option value="REPEAT">Repeat (2+ Paid)</option>
              <option value="NEEDS_FOLLOW_UP">Pending Payment</option>
              <option value="NEW">Single Order</option>
            </select>

            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              aria-label="Filter by delivery zone"
              className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-gold-500"
            >
              <option value="ALL">All Zones</option>
              {crm.zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort customers"
              className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-gold-500"
            >
              <option value="verifiedSpend">Sort: Verified Spend</option>
              <option value="orders">Sort: Paid Orders</option>
              <option value="recent">Sort: Most Recent</option>
              <option value="name">Sort: Name (A–Z)</option>
            </select>
          </div>
        )}
      </div>

      {/* Buyers Tab */}
      {tab === 'buyers' && (
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-zinc-200/60 dark:bg-zinc-800/60 animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-7 h-7 text-gold-400/70 mx-auto" />
              <p className="text-sm font-medium text-zinc-900 dark:text-white">No customer profiles found</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                {crm.customers.length > 0
                  ? 'Try clearing your search or segment filter.'
                  : 'Checkout orders are grouped automatically by normalized phone number and email.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Segment</th>
                    <th className="py-3 px-4">Zone</th>
                    <th className="py-3 px-4">Preferred Units</th>
                    <th className="py-3 px-4 text-center">Orders</th>
                    <th className="py-3 px-4 text-right">Verified Spend</th>
                    <th className="py-3 px-4">Last Order</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {filtered.map((customer) => (
                    <tr
                      key={customer.key}
                      onClick={() => setSelectedKey(customer.key)}
                      className="hover:bg-zinc-200/35 dark:hover:bg-zinc-800/35 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-medium text-zinc-900 dark:text-white">{customer.name}</p>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400 space-y-0.5 mt-0.5">
                          {customer.phone && <p className="font-mono">{customer.phone}</p>}
                          {customer.email && <p className="truncate max-w-[200px]">{customer.email}</p>}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium ${SEGMENT_STYLES[customer.segment]}`}
                        >
                          {SEGMENT_LABELS[customer.segment]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {customer.zone || '—'}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400 max-w-[210px] truncate">
                        {customer.preferredItems.join(', ') || '—'}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <p className="font-mono tabular-nums text-zinc-900 dark:text-white">
                          {customer.completedOrderCount} paid
                        </p>
                        {(customer.pendingOrderCount > 0 || customer.cancelledOrFailedCount > 0) && (
                          <p className="text-[10px] text-zinc-500 tabular-nums">
                            {customer.pendingOrderCount > 0
                              ? `${customer.pendingOrderCount} pending`
                              : ''}
                            {customer.pendingOrderCount > 0 && customer.cancelledOrFailedCount > 0
                              ? ' · '
                              : ''}
                            {customer.cancelledOrFailedCount > 0
                              ? `${customer.cancelledOrFailedCount} void`
                              : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <p className="font-mono tabular-nums font-medium text-gold-300">
                          {formatKes(customer.verifiedSpendKes)}
                        </p>
                        {customer.pendingSpendKes > 0 && (
                          <p className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-300/90">
                            +{formatKes(customer.pendingSpendKes)} pend.
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                        {formatDateTime(customer.lastOrderAt)}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap space-x-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {customer.phone && (
                          <a
                            href={getWhatsAppHref(
                              customer.phone,
                              `Hello ${customer.name}, thank you for shopping with HaibaHair! Let us know if we can help with your next unit.`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        {customer.email && onEmailCustomer && (
                          <button
                            type="button"
                            onClick={() => onEmailCustomer(customer.email, customer.name)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Email</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Restock Leads Tab */}
      {tab === 'leads' && (
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          {leadsError ? (
            <div className="p-6 text-xs text-rose-800 dark:text-rose-200 bg-rose-500/10">{leadsError}</div>
          ) : leadsLoading || leads === null ? (
            <div className="p-8 space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-11 rounded-lg bg-zinc-200/60 dark:bg-zinc-800/60 animate-pulse" />
              ))}
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-7 h-7 text-gold-400/70 mx-auto" />
              <p className="text-sm font-medium text-zinc-900 dark:text-white">No restock alert leads found</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Shoppers who request back-in-stock notifications on product pages appear here for follow-up.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Requested Unit</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Requested On</th>
                    <th className="py-3 px-4 text-right">Follow-Up</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {filteredLeads.map((alert) => (
                    <tr key={alert.id} className="hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30">
                      <td className="py-3 px-4 font-mono text-zinc-900 dark:text-white break-all">{alert.contact}</td>
                      <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300">{alert.channel}</td>
                      <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300">
                        <p className="font-medium text-zinc-900 dark:text-white">{alert.productTitle}</p>
                        <p className="text-[11px] font-mono text-zinc-500">
                          {alert.variantSku || alert.sku}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          label={alert.status}
                          tone={alert.status === 'NOTIFIED' ? 'success' : 'warning'}
                        />
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                        {formatDateTime(alert.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {alert.channel === 'WHATSAPP' && (
                          <a
                            href={getWhatsAppHref(
                              alert.contact,
                              `Hello from HaibaHair! The ${alert.productTitle}${alert.variantSku ? ` (${alert.variantSku})` : ''} you requested is available.`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Notify</span>
                          </a>
                        )}
                        {alert.channel === 'EMAIL' && onEmailCustomer && (
                          <button
                            type="button"
                            onClick={() => onEmailCustomer(alert.contact, 'Valued Client')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Email</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyLeadId === alert.id}
                          onClick={() => void handleToggleLeadStatus(alert)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-gold-500 hover:text-gold-300 disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{alert.status === 'PENDING' ? 'Mark Notified' : 'Reopen'}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Customer Profile Detail Drawer */}
      {selectedCustomer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Customer profile for ${selectedCustomer.name}`}
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
          onClick={() => setSelectedKey(null)}
        >
          <div
            className="w-full max-w-lg h-full bg-obsidian-950 border-l border-zinc-200 dark:border-zinc-800 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3 bg-obsidian-900">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-xl text-zinc-900 dark:text-white truncate">
                    {selectedCustomer.name}
                  </h2>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded border font-medium ${SEGMENT_STYLES[selectedCustomer.segment]}`}
                  >
                    {SEGMENT_LABELS[selectedCustomer.segment]}
                  </span>
                </div>
                <p className="text-xs font-mono text-zinc-600 dark:text-zinc-400 mt-1">
                  {selectedCustomer.phone || 'No phone'}
                  {selectedCustomer.email ? ` · ${selectedCustomer.email}` : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close customer profile"
                onClick={() => setSelectedKey(null)}
                className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-3">
                  <p className="text-zinc-500">Verified Spend</p>
                  <p className="font-mono tabular-nums text-gold-300 font-semibold mt-1">
                    {formatKes(selectedCustomer.verifiedSpendKes)}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-3">
                  <p className="text-zinc-500">Pending Value</p>
                  <p className="font-mono tabular-nums text-amber-700 dark:text-amber-300 font-semibold mt-1">
                    {formatKes(selectedCustomer.pendingSpendKes)}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-3">
                  <p className="text-zinc-500">Paid / Total</p>
                  <p className="font-mono tabular-nums text-zinc-900 dark:text-white font-semibold mt-1">
                    {selectedCustomer.completedOrderCount} / {selectedCustomer.orderCount}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4 space-y-1.5 text-xs">
                <p className="font-semibold text-zinc-900 dark:text-white">Latest Delivery Details</p>
                <p className="text-zinc-700 dark:text-zinc-300">{selectedCustomer.zone || '—'}</p>
                <p className="text-zinc-600 dark:text-zinc-400">{selectedCustomer.lastAddress || '—'}</p>
                {selectedCustomer.preferredItems.length > 0 && (
                  <p className="text-zinc-600 dark:text-zinc-400 pt-1">
                    <span className="text-zinc-500">Preferred units: </span>
                    {selectedCustomer.preferredItems.join(', ')}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedCustomer.phone && (
                  <a
                    href={getWhatsAppHref(
                      selectedCustomer.phone,
                      `Hello ${selectedCustomer.name}, thank you for choosing HaibaHair! Let us know how we can assist with your order or next unit.`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-600/30"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Message on WhatsApp</span>
                  </a>
                )}
                {selectedCustomer.email && onEmailCustomer && (
                  <button
                    type="button"
                    onClick={() => onEmailCustomer(selectedCustomer.email, selectedCustomer.name)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Send Email</span>
                  </button>
                )}
                {onOpenOrders && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedKey(null);
                      onOpenOrders();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Orders</span>
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
                  Order History ({selectedCustomer.orders.length})
                </h3>
                {selectedCustomer.orders.map((order) => (
                  <div
                    key={order.merchantReference}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-gold-300">{order.merchantReference}</span>
                      <span className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-white">
                        {formatKes(order.totalKes)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        label={order.paymentStatus}
                        tone={
                          order.paymentStatus === 'COMPLETED'
                            ? 'success'
                            : order.paymentStatus === 'PENDING'
                              ? 'warning'
                              : 'danger'
                        }
                      />
                      <StatusBadge
                        label={order.fulfillmentStatus}
                        tone={
                          order.fulfillmentStatus === 'Delivered'
                            ? 'success'
                            : order.fulfillmentStatus === 'Cancelled'
                              ? 'danger'
                              : 'info'
                        }
                      />
                      <span className="text-[11px] text-zinc-500 ml-auto">
                        {formatDateTime(order.createdAt)}
                      </span>
                    </div>
                    <ul className="text-[11px] text-zinc-600 dark:text-zinc-400 space-y-0.5 pt-1 border-t border-zinc-200/80 dark:border-zinc-800/80">
                      {order.items.map((item, idx) => (
                        <li key={`${item.sku || item.productId}-${idx}`} className="flex justify-between gap-2">
                          <span className="truncate">
                            {item.quantity}× {item.title}
                          </span>
                          <span className="font-mono tabular-nums shrink-0 text-zinc-700 dark:text-zinc-300">
                            {formatKes(item.lineTotalKes)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
