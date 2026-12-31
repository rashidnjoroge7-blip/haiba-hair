import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileJson,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import { escapeCsvCell } from '../../lib/adminApi';
import { formatUserError } from '../../lib/errors';
import { formatDateTime, formatKes } from '../../lib/format';
import {
  anonymizeOrderPiiAdmin,
  deleteDataRequestAdmin,
  deleteRestockAlertAdmin,
  fetchDataRequestsAdmin,
  fetchRestockAlertsAdmin,
  REDACTED_ORDER_FIELDS,
  updateDataRequestAdmin,
} from '../../lib/storeService';
import type {
  DataRequest,
  DataRequestStatus,
  DataRequestType,
  Order,
  RestockAlert,
} from '../../lib/types';

interface AdminDataProtectionProps {
  orders: Order[];
  onOrdersChanged: () => Promise<void> | void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type TabId = 'requests' | 'lookup' | 'compliance';

const REQUEST_TYPE_LABELS: Record<DataRequestType, string> = {
  ACCESS: 'Access / Export',
  CORRECTION: 'Correction',
  ERASURE: 'Erasure',
  OPT_OUT: 'Opt-out',
};

const REQUEST_STATUS_STYLES: Record<DataRequestStatus, string> = {
  PENDING: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  IN_REVIEW: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  COMPLETED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  REJECTED: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
};

function toDateValue(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    if ('toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
      return (value as { toDate: () => Date }).toDate().toISOString();
    }
    if ('seconds' in value && typeof (value as { seconds: unknown }).seconds === 'number') {
      return new Date((value as { seconds: number }).seconds * 1000).toISOString();
    }
  }
  return '';
}

function normalizePhoneDigits(value: string): string {
  return value.replace(/\D/g, '').replace(/^254/, '0');
}

function isOrderRedacted(order: Order): boolean {
  return (
    order.customerEmail === REDACTED_ORDER_FIELDS.customerEmail &&
    order.customerName === REDACTED_ORDER_FIELDS.customerName
  );
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type ConfirmAction =
  | { kind: 'delete-request'; request: DataRequest }
  | { kind: 'delete-alert'; alert: RestockAlert }
  | { kind: 'anonymize-order'; order: Order };

export function AdminDataProtection({
  orders,
  onOrdersChanged,
  onNotify,
}: AdminDataProtectionProps) {
  const [tab, setTab] = useState<TabId>('requests');
  const [requests, setRequests] = useState<DataRequest[]>([]);
  const [alerts, setAlerts] = useState<RestockAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // DSAR filters & notes
  const [statusFilter, setStatusFilter] = useState<'ALL' | DataRequestStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | DataRequestType>('ALL');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Customer lookup
  const [lookupQuery, setLookupQuery] = useState('');

  // Inline confirmation modal
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [reqList, alertList] = await Promise.all([
        fetchDataRequestsAdmin(),
        fetchRestockAlertsAdmin(),
      ]);
      setRequests(reqList);
      setAlerts(alertList);
      setNoteDrafts((prev) => {
        const next = { ...prev };
        for (const req of reqList) {
          if (next[req.id] === undefined) {
            next[req.id] = req.resolutionNote || '';
          }
        }
        return next;
      });
    } catch (err) {
      setError(formatUserError(err, 'Could not load data protection records.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (statusFilter !== 'ALL' && req.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && req.requestType !== typeFilter) return false;
      return true;
    });
  }, [requests, statusFilter, typeFilter]);

  const lookupResults = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    const digits = normalizePhoneDigits(q);
    if (!q) return { matchedOrders: [] as Order[], matchedAlerts: [] as RestockAlert[] };

    const matchedOrders = orders.filter((order) => {
      if (order.merchantReference.toLowerCase().includes(q)) return true;
      if (order.customerEmail.toLowerCase().includes(q)) return true;
      if (order.customerName.toLowerCase().includes(q)) return true;
      if (digits.length >= 4 && normalizePhoneDigits(order.customerPhone).includes(digits)) {
        return true;
      }
      return false;
    });

    const matchedAlerts = alerts.filter((alert) => {
      if (alert.contact.toLowerCase().includes(q)) return true;
      if (digits.length >= 4 && normalizePhoneDigits(alert.contact).includes(digits)) {
        return true;
      }
      return false;
    });

    return { matchedOrders, matchedAlerts };
  }, [orders, alerts, lookupQuery]);

  const stats = useMemo(() => {
    const pending = requests.filter((r) => r.status === 'PENDING').length;
    const inReview = requests.filter((r) => r.status === 'IN_REVIEW').length;
    const redactedOrders = orders.filter(isOrderRedacted).length;
    return {
      pending,
      inReview,
      totalRequests: requests.length,
      redactedOrders,
      alertsCount: alerts.length,
    };
  }, [requests, orders, alerts]);

  const handleUpdateRequest = async (req: DataRequest, nextStatus: DataRequestStatus) => {
    setBusyId(req.id);
    const resolutionNote = (noteDrafts[req.id] ?? req.resolutionNote ?? '').trim().slice(0, 400);
    try {
      await updateDataRequestAdmin(req.id, nextStatus, resolutionNote);
      setRequests((prev) =>
        prev.map((item) =>
          item.id === req.id
            ? { ...item, status: nextStatus, resolutionNote, updatedAt: new Date().toISOString() }
            : item,
        ),
      );
      onNotify(`Updated ${req.id} to ${nextStatus.replace('_', ' ')}`);
    } catch (err) {
      onNotify(formatUserError(err, 'Could not update data request.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportJson = () => {
    const queryLabel = lookupQuery.trim();
    const payload = {
      exportedAt: new Date().toISOString(),
      query: queryLabel,
      orders: lookupResults.matchedOrders.map((o) => ({
        merchantReference: o.merchantReference,
        createdAt: toDateValue(o.createdAt),
        customerName: o.customerName,
        customerEmail: o.customerEmail,
        customerPhone: o.customerPhone,
        deliveryZoneName: o.deliveryZoneName,
        deliveryAddress: o.deliveryAddress,
        subtotalKes: o.subtotalKes,
        discountKes: o.discountKes,
        deliveryFeeKes: o.deliveryFeeKes,
        totalKes: o.totalKes,
        paymentStatus: o.paymentStatus,
        fulfillmentStatus: o.fulfillmentStatus,
        items: o.items.map((i) => ({
          sku: i.sku,
          title: i.title,
          quantity: i.quantity,
          unitPriceKes: i.unitPriceKes,
          lineTotalKes: i.lineTotalKes,
        })),
      })),
      restockAlerts: lookupResults.matchedAlerts.map((a) => ({
        id: a.id,
        productTitle: a.productTitle,
        sku: a.sku,
        variantSku: a.variantSku,
        contact: a.contact,
        channel: a.channel,
        status: a.status,
        createdAt: toDateValue(a.createdAt),
      })),
    };
    const safeSlug = queryLabel.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'customer';
    downloadFile(
      `haibahair-kdpa-export-${safeSlug}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    );
    onNotify('Exported customer data JSON');
  };

  const handleExportCsv = () => {
    const header = [
      'Record Type',
      'Reference / ID',
      'Date',
      'Name',
      'Contact / Email',
      'Phone',
      'Zone / Channel',
      'Address / Product',
      'Amount (KES)',
      'Status',
    ]
      .map(escapeCsvCell)
      .join(',');

    const orderRows = lookupResults.matchedOrders.map((o) =>
      [
        'ORDER',
        o.merchantReference,
        toDateValue(o.createdAt),
        o.customerName,
        o.customerEmail,
        o.customerPhone,
        o.deliveryZoneName,
        o.deliveryAddress,
        o.totalKes,
        `${o.paymentStatus} / ${o.fulfillmentStatus}`,
      ]
        .map(escapeCsvCell)
        .join(','),
    );

    const alertRows = lookupResults.matchedAlerts.map((a) =>
      [
        'RESTOCK_ALERT',
        a.id,
        toDateValue(a.createdAt),
        '',
        a.contact,
        '',
        a.channel,
        a.variantSku ? `${a.productTitle} (${a.variantSku})` : a.productTitle,
        '',
        a.status,
      ]
        .map(escapeCsvCell)
        .join(','),
    );

    const safeSlug = lookupQuery.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'customer';
    downloadFile(
      `haibahair-kdpa-export-${safeSlug}.csv`,
      [header, ...orderRows, ...alertRows].join('\n'),
      'text/csv;charset=utf-8',
    );
    onNotify('Exported customer data CSV');
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.kind === 'delete-request') {
        await deleteDataRequestAdmin(confirmAction.request.id);
        setRequests((prev) => prev.filter((r) => r.id !== confirmAction.request.id));
        onNotify(`Deleted request ${confirmAction.request.id}`);
      } else if (confirmAction.kind === 'delete-alert') {
        await deleteRestockAlertAdmin(confirmAction.alert.id);
        setAlerts((prev) => prev.filter((a) => a.id !== confirmAction.alert.id));
        onNotify('Removed restock alert contact');
      } else if (confirmAction.kind === 'anonymize-order') {
        await anonymizeOrderPiiAdmin(
          confirmAction.order.merchantReference,
          `Customer PII anonymized on ${new Date().toISOString().slice(0, 10)} under KDPA 2019 request.`,
        );
        await onOrdersChanged();
        onNotify(`Anonymized PII for order ${confirmAction.order.merchantReference}`);
      }
      setConfirmAction(null);
    } catch (err) {
      onNotify(formatUserError(err, 'Action failed. Please try again.'), 'error');
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Data Protection (KDPA)
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Handle Kenya Data Protection Act (2019) access, correction, erasure, and opt-out requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-gold-300 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Pending Requests</p>
          <p className="text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums mt-1">{stats.pending}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">In Review</p>
          <p className="text-2xl font-semibold text-sky-300 tabular-nums mt-1">{stats.inReview}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Redacted Orders</p>
          <p className="text-2xl font-semibold text-gold-300 tabular-nums mt-1">
            {stats.redactedOrders}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Restock Alerts Stored</p>
          <p className="text-2xl font-semibold text-zinc-900 dark:text-white tabular-nums mt-1">{stats.alertsCount}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-3">
        {[
          { id: 'requests' as TabId, label: `Data Requests (${stats.totalRequests})` },
          { id: 'lookup' as TabId, label: 'Customer Lookup & Erasure' },
          { id: 'compliance' as TabId, label: 'Retention & Compliance' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              tab === item.id
                ? 'bg-gold-500 text-[#09090B]'
                : 'bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-600 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Tab 1: DSAR Queue */}
      {tab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | DataRequestStatus)}
              className="px-3 py-2 rounded-lg bg-obsidian-900 border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-gold-500"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="IN_REVIEW">In Review</option>
              <option value="COMPLETED">Completed</option>
              <option value="REJECTED">Rejected</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | DataRequestType)}
              className="px-3 py-2 rounded-lg bg-obsidian-900 border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-gold-500"
            >
              <option value="ALL">All Request Types</option>
              <option value="ACCESS">Access / Export</option>
              <option value="CORRECTION">Correction</option>
              <option value="ERASURE">Erasure</option>
              <option value="OPT_OUT">Opt-out</option>
            </select>
          </div>

          {loading ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-8 text-sm text-zinc-600 dark:text-zinc-400">
              Loading data requests...
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-10 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-gold-400/70 mx-auto" />
              <p className="text-sm font-medium text-zinc-900 dark:text-white">No data requests match this filter</p>
              <p className="text-xs text-zinc-500">
                Requests submitted on the public Privacy Policy page will appear here privately.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-gold-300">{req.id}</span>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded border ${REQUEST_STATUS_STYLES[req.status]}`}
                        >
                          {req.status.replace('_', ' ')}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 bg-obsidian-950">
                          {REQUEST_TYPE_LABELS[req.requestType]}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-zinc-900 dark:text-white break-all">{req.contact}</p>
                      <p className="text-xs text-zinc-500">
                        Submitted: {formatDateTime(toDateValue(req.createdAt))}
                        {req.orderReference ? ` · Order Ref: ${req.orderReference}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setLookupQuery(req.orderReference || req.contact);
                          setTab('lookup');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>Lookup</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction({ kind: 'delete-request', request: req })}
                        aria-label={`Delete request ${req.id}`}
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-rose-300 hover:border-rose-500/40 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {req.details && (
                    <p className="text-xs text-zinc-700 dark:text-zinc-300 bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 rounded-lg p-3 leading-relaxed">
                      {req.details}
                    </p>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3 items-end pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Resolution Note
                      </label>
                      <input
                        type="text"
                        maxLength={400}
                        value={noteDrafts[req.id] ?? req.resolutionNote ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Record verification method or action taken..."
                        className="w-full px-3 py-2 rounded-lg bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(['IN_REVIEW', 'COMPLETED', 'REJECTED'] as DataRequestStatus[]).map(
                        (nextStatus) => (
                          <button
                            key={nextStatus}
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => void handleUpdateRequest(req, nextStatus)}
                            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors disabled:opacity-60 cursor-pointer ${
                              req.status === nextStatus
                                ? 'bg-gold-500/20 border-gold-500/60 text-gold-200'
                                : 'bg-obsidian-950 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-zinc-500 hover:text-zinc-950 dark:hover:text-white'
                            }`}
                          >
                            {nextStatus === 'IN_REVIEW'
                              ? 'Mark In Review'
                              : nextStatus === 'COMPLETED'
                                ? 'Mark Completed'
                                : 'Reject'}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Customer Lookup, Export & Erasure */}
      {tab === 'lookup' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4 sm:p-5 space-y-3">
            <label htmlFor="kdpa-lookup" className="block text-sm font-medium text-zinc-900 dark:text-white">
              Search Customer Records
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="kdpa-lookup"
                  type="text"
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Enter customer email, phone number, name, or order reference..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
                />
              </div>
              {(lookupResults.matchedOrders.length > 0 ||
                lookupResults.matchedAlerts.length > 0) && (
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                  >
                    <FileJson className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              )}
            </div>
            <p className="text-[11px] text-zinc-500">
              Exports are sanitized against spreadsheet formula injection. Anonymizing an order scrubs personal details while keeping SKUs and KES totals intact for accounting.
            </p>
          </div>

          {!lookupQuery.trim() ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-8 text-center text-xs text-zinc-500">
              Enter a customer email, phone number, or order reference above to inspect, export, or redact matching records.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Matched Orders */}
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Matched Orders ({lookupResults.matchedOrders.length})
                </h2>
                {lookupResults.matchedOrders.length === 0 ? (
                  <p className="text-xs text-zinc-500">No orders matched this search.</p>
                ) : (
                  <div className="space-y-2.5">
                    {lookupResults.matchedOrders.map((order) => {
                      const redacted = isOrderRedacted(order);
                      return (
                        <div
                          key={order.merchantReference}
                          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-gold-300">
                                {order.merchantReference}
                              </span>
                              <span className="text-xs text-zinc-500 tabular-nums">
                                {formatKes(order.totalKes)}
                              </span>
                              {redacted && (
                                <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300">
                                  PII Redacted
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-zinc-900 dark:text-white">
                              {order.customerName} · <span className="text-zinc-600 dark:text-zinc-400">{order.customerEmail}</span>
                            </p>
                            <p className="text-xs text-zinc-500">
                              {order.customerPhone} · {order.deliveryZoneName} · {order.deliveryAddress}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={redacted}
                            onClick={() => setConfirmAction({ kind: 'anonymize-order', order })}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-800 dark:text-rose-200 hover:bg-rose-500/20 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>{redacted ? 'Already Redacted' : 'Anonymize PII'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Matched Restock Alerts */}
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Matched Restock Alerts ({lookupResults.matchedAlerts.length})
                </h2>
                {lookupResults.matchedAlerts.length === 0 ? (
                  <p className="text-xs text-zinc-500">No restock alerts matched this search.</p>
                ) : (
                  <div className="space-y-2.5">
                    {lookupResults.matchedAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-sm font-medium text-zinc-900 dark:text-white break-all">{alert.contact}</p>
                          <p className="text-xs text-zinc-600 dark:text-zinc-400">
                            {alert.productTitle}
                            {alert.variantSku ? ` (${alert.variantSku})` : ''} · {alert.channel} · {alert.status}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ kind: 'delete-alert', alert })}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-800 dark:text-rose-200 hover:bg-rose-500/20 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Erase Alert</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Retention & Compliance Overview */}
      {tab === 'compliance' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-5 space-y-2">
            <div className="flex items-center gap-2 text-gold-300">
              <Database className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold">Stored Collections &amp; Access Scope</h2>
            </div>
            <ul className="text-xs text-zinc-700 dark:text-zinc-300 space-y-1.5 leading-relaxed pt-1">
              <li><span className="font-mono text-zinc-800 dark:text-zinc-200">orders</span> — Admin or owning signed-in buyer only; supports PII redaction.</li>
              <li><span className="font-mono text-zinc-800 dark:text-zinc-200">orderTracking</span> — Public lookup by exact reference only; phoneLast4 scrubbed to <span className="font-mono">0000</span> on redaction.</li>
              <li><span className="font-mono text-zinc-800 dark:text-zinc-200">restockAlerts</span> — Public create-only; read &amp; delete restricted to admins.</li>
              <li><span className="font-mono text-zinc-800 dark:text-zinc-200">dataRequests</span> — Public create-only as PENDING; admin-only queue management.</li>
              <li><span className="font-mono text-zinc-800 dark:text-zinc-200">stockReservations</span> — Zero PII (product ID, SKU, quantity only; 15 min TTL).</li>
            </ul>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-5 space-y-2">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold">Payment &amp; Browser Data Minimization</h2>
            </div>
            <ul className="text-xs text-zinc-700 dark:text-zinc-300 space-y-1.5 leading-relaxed pt-1">
              <li>Zero credit card numbers, CVVs, or M-Pesa PINs are stored by HaibaHair (processed by Pesapal).</li>
              <li>No third-party advertising trackers or cross-site tracking cookies are installed.</li>
              <li>Checkout autofill and wishlist browser storage respect the visitor&apos;s Privacy Preferences toggle.</li>
              <li>Order totals, SKUs, and inventory logs are preserved when order PII is anonymized for statutory accounting.</li>
            </ul>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-5 space-y-2 md:col-span-2">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Recommended Retention Schedule</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-3">
                <p className="font-semibold text-gold-300">Restock Alerts</p>
                <p className="text-zinc-600 dark:text-zinc-400 mt-1">Erase promptly once notified or upon opt-out; review pending alerts quarterly.</p>
              </div>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-3">
                <p className="font-semibold text-gold-300">Data Rights Requests</p>
                <p className="text-zinc-600 dark:text-zinc-400 mt-1">Respond within KDPA timelines (target 7–21 days). Delete closed tickets after audit review.</p>
              </div>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-3">
                <p className="font-semibold text-gold-300">Order Accounting Records</p>
                <p className="text-zinc-600 dark:text-zinc-400 mt-1">Keep KES totals &amp; SKUs for statutory tax retention; redact personal contact fields on valid erasure requests.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Confirmation Modal */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={() => !confirmBusy && setConfirmAction(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                {confirmAction.kind === 'anonymize-order'
                  ? 'Anonymize Order PII?'
                  : confirmAction.kind === 'delete-alert'
                    ? 'Erase Restock Alert?'
                    : 'Delete Data Request?'}
              </h3>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="p-1 rounded text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {confirmAction.kind === 'anonymize-order'
                ? `This permanently replaces the customer's name, email, phone number, delivery address, and public tracking last-4 digits on order ${confirmAction.order.merchantReference} with redacted placeholders. Order SKUs and KES accounting totals remain intact.`
                : confirmAction.kind === 'delete-alert'
                  ? `This permanently removes ${confirmAction.alert.contact} from the restock notification list for ${confirmAction.alert.productTitle}.`
                  : `This permanently deletes ticket ${confirmAction.request.id}. Ensure any required customer follow-up is completed first.`}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void executeConfirmAction()}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
              >
                {confirmBusy
                  ? 'Processing...'
                  : confirmAction.kind === 'anonymize-order'
                    ? 'Confirm Anonymization'
                    : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
