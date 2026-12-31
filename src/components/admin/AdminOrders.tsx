import { useMemo, useState } from 'react';
import { Mail, MessageCircle, Phone, RefreshCw, Search, X } from 'lucide-react';
import { fetchAdminWithAuthRetry } from '../../lib/adminApi';
import { formatDateTime, formatKes, getWhatsAppHref } from '../../lib/format';
import { fetchWithTimeoutAndRetry } from '../../lib/http';
import { isReservationActive } from '../../lib/reservations';
import type {
  FulfillmentStatus,
  Order,
  PaymentStatus,
  PesapalIpnEvent,
  PesapalStatusResult,
  StockReservation,
} from '../../lib/types';
import { formatUserError } from '../../lib/errors';
import { StatusBadge, getFulfillmentTone, getPaymentTone } from '../StatusText';

interface AdminOrdersProps {
  orders: Order[];
  activeReservations?: StockReservation[];
  onUpdateFulfillment: (
    merchantReference: string,
    status: FulfillmentStatus,
    notes: string,
  ) => Promise<void>;
  onUpdatePayment: (
    merchantReference: string,
    payment: {
      orderTrackingId: string;
      paymentStatus: PaymentStatus;
      paymentMethod: string;
      pesapalDescription: string;
    },
  ) => Promise<{ deductedUnits?: number; stockWarnings?: string[] } | void>;
  onRecoverOrderDeduction?: (
    merchantReference: string,
  ) => Promise<{ deductedUnits: number; message: string }>;
  onReleaseOrderHold?: (merchantReference: string) => Promise<void>;
  onRestockOrderItems?: (
    merchantReference: string,
  ) => Promise<{ restockedUnits: number; message: string }>;
  onEmailOrder?: (order: Order) => void;
}

const PAYMENT_FILTERS: Array<'ALL' | PaymentStatus> = ['ALL', 'PENDING', 'COMPLETED', 'FAILED', 'REVERSED'];
const FULFILLMENT_STATES: FulfillmentStatus[] = ['Processing', 'Packed', 'Dispatched', 'Delivered', 'Cancelled'];

export function AdminOrders({
  orders,
  activeReservations = [],
  onUpdateFulfillment,
  onUpdatePayment,
  onRecoverOrderDeduction,
  onReleaseOrderHold,
  onRestockOrderItems,
  onEmailOrder,
}: AdminOrdersProps) {
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'ALL' | FulfillmentStatus>('ALL');
  const [activeOrderRef, setActiveOrderRef] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [trackingIdDraft, setTrackingIdDraft] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [reconcilingAll, setReconcilingAll] = useState(false);
  const [reconcileSummary, setReconcileSummary] = useState('');
  const [savingFulfillment, setSavingFulfillment] = useState(false);
  const [restockingOrder, setRestockingOrder] = useState(false);
  const [recoveringStock, setRecoveringStock] = useState(false);
  const [releasingHold, setReleasingHold] = useState(false);

  const activeOrder = orders.find((o) => o.merchantReference === activeOrderRef) || null;
  const activeHold = useMemo(() => {
    if (!activeOrder) return null;
    const match = activeReservations.find((r) => r.id === activeOrder.merchantReference);
    return match && isReservationActive(match) ? match : null;
  }, [activeOrder, activeReservations]);
  const pendingOrders = useMemo(
    () => orders.filter((o) => o.paymentStatus === 'PENDING'),
    [orders],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (paymentFilter !== 'ALL' && o.paymentStatus !== paymentFilter) return false;
      if (fulfillmentFilter !== 'ALL' && o.fulfillmentStatus !== fulfillmentFilter) return false;
      if (q) {
        return (
          o.merchantReference.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.customerEmail.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, search, paymentFilter, fulfillmentFilter]);

  const openOrder = (order: Order) => {
    setActiveOrderRef(order.merchantReference);
    setNotesDraft(order.notes || '');
    setTrackingIdDraft(order.orderTrackingId || '');
    setVerifyFeedback('');
  };

  const handleFulfillmentChange = async (status: FulfillmentStatus) => {
    if (!activeOrder) return;
    setSavingFulfillment(true);
    setVerifyFeedback('');
    try {
      await onUpdateFulfillment(activeOrder.merchantReference, status, notesDraft);
      setVerifyFeedback(`Updated fulfillment status to ${status}.`);
    } catch (err) {
      setVerifyFeedback(formatUserError(err, 'Could not update fulfillment status.'));
    } finally {
      setSavingFulfillment(false);
    }
  };

  const extractOrderTrackingId = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.includes('OrderTrackingId=')) {
      try {
        const candidateUrl = trimmed.startsWith('http')
          ? new URL(trimmed)
          : new URL(trimmed.startsWith('/') ? trimmed : `/${trimmed}`, window.location.origin);
        const param = candidateUrl.searchParams.get('OrderTrackingId');
        if (param) return param.trim();
      } catch {
        const match = trimmed.match(/OrderTrackingId=([a-zA-Z0-9\-_]{4,128})/i);
        if (match) return match[1];
      }
    }
    return trimmed;
  };

  const verifyByTrackingId = async (trackingId: string) => {
    if (!activeOrder) return;
    const cleanTrackingId = extractOrderTrackingId(trackingId);
    if (!cleanTrackingId || !/^[a-zA-Z0-9\-_]{4,128}$/.test(cleanTrackingId)) {
      setVerifyFeedback('Enter a valid Pesapal OrderTrackingId UUID (or paste the full /checkout/callback URL).');
      return;
    }
    if (cleanTrackingId !== trackingIdDraft) {
      setTrackingIdDraft(cleanTrackingId);
    }

    setVerifying(true);
    setVerifyFeedback('');
    try {
      const resp = await fetchWithTimeoutAndRetry(
        `/api/pesapal/status?orderTrackingId=${encodeURIComponent(cleanTrackingId)}`,
        { cache: 'no-store' },
        { timeoutMs: 12_000, retries: 1, fallbackMessage: 'Pesapal status check timed out.' },
      );
      const data = (await resp.json().catch(() => ({}))) as PesapalStatusResult & { message?: string };
      if (!resp.ok) {
        setVerifyFeedback(data.message || 'Could not reach Pesapal status service.');
        return;
      }

      if (
        data.merchantReference &&
        data.merchantReference !== activeOrder.merchantReference
      ) {
        setVerifyFeedback(
          `Reference mismatch: Pesapal returned ${data.merchantReference}, expected ${activeOrder.merchantReference}. Order was NOT updated.`,
        );
        return;
      }

      if (data.paymentStatus === 'COMPLETED') {
        const currencyOk = (data.currency || '').toUpperCase() === 'KES';
        const amountOk =
          typeof data.amount === 'number' && data.amount >= activeOrder.totalKes - 0.01;
        if (!currencyOk || !amountOk) {
          setVerifyFeedback(
            `Amount/currency mismatch: Pesapal reports ${data.currency || 'unknown'} ${data.amount}, expected KES ${activeOrder.totalKes}. Kept order Pending for manual review.`,
          );
          return;
        }
      }

      const syncResult = await onUpdatePayment(activeOrder.merchantReference, {
        orderTrackingId: data.orderTrackingId,
        paymentStatus: data.paymentStatus,
        paymentMethod: data.paymentMethod,
        pesapalDescription: data.description,
      });
      setTrackingIdDraft(data.orderTrackingId);
      const stockSuffix =
        syncResult?.deductedUnits && syncResult.deductedUnits > 0
          ? ` Deducted ${syncResult.deductedUnits} unit${syncResult.deductedUnits === 1 ? '' : 's'} from inventory.`
          : '';
      const warningSuffix =
        syncResult?.stockWarnings && syncResult.stockWarnings.length > 0
          ? ` Review: ${syncResult.stockWarnings.join(' ')}`
          : '';
      setVerifyFeedback(
        `Verified with Pesapal: ${data.paymentStatus} (${data.paymentMethod}, ${data.currency} ${data.amount}).${stockSuffix}${warningSuffix}`,
      );
    } catch (err) {
      setVerifyFeedback(formatUserError(err, 'Unable to verify or update payment status.'));
    } finally {
      setVerifying(false);
    }
  };

  const handleReverify = async () => {
    if (!activeOrder) return;
    await verifyByTrackingId(trackingIdDraft || activeOrder.orderTrackingId);
  };

  const handleMatchFromIpn = async () => {
    if (!activeOrder) return;
    setVerifying(true);
    setVerifyFeedback('');
    try {
      const resp = await fetchAdminWithAuthRetry(
        '/api/pesapal/ipn-events',
        { method: 'GET', cache: 'no-store' },
        { timeoutMs: 10_000, retries: 1, fallbackMessage: 'Unable to check recent IPN events.' },
      );
      const data = (await resp.json()) as { events?: PesapalIpnEvent[]; message?: string };
      if (!resp.ok) {
        setVerifyFeedback(data.message || 'Unable to check recent IPN events.');
        return;
      }
      const match = (data.events || []).find(
        (ev) => ev.merchantReference === activeOrder.merchantReference && ev.orderTrackingId,
      );
      if (!match) {
        setVerifyFeedback(
          `No recent IPN webhook found for ${activeOrder.merchantReference}. You can paste the OrderTrackingId manually above.`,
        );
        return;
      }
      setTrackingIdDraft(match.orderTrackingId);
      setVerifying(false);
      await verifyByTrackingId(match.orderTrackingId);
    } catch {
      setVerifyFeedback('Network error while checking recent IPN events.');
    } finally {
      setVerifying(false);
    }
  };

  const handleReconcilePending = async () => {
    if (pendingOrders.length === 0) return;
    setReconcilingAll(true);
    setReconcileSummary('');
    try {
      let ipnEvents: PesapalIpnEvent[] = [];
      try {
        const ipnResp = await fetchAdminWithAuthRetry(
          '/api/pesapal/ipn-events',
          { method: 'GET', cache: 'no-store' },
          { timeoutMs: 10_000, retries: 1, fallbackMessage: 'Unable to check recent IPN events.' },
        );
        if (ipnResp.ok) {
          const ipnData = (await ipnResp.json()) as { events?: PesapalIpnEvent[] };
          ipnEvents = ipnData.events || [];
        }
      } catch {
        // Proceed with orderTrackingIds stored directly on orders
      }

      let confirmed = 0;
      let failed = 0;
      let stillPending = 0;
      let skippedNoId = 0;
      let deductedTotal = 0;
      let reviewFlags = 0;

      for (const order of pendingOrders) {
        const matchedIpn = ipnEvents.find(
          (ev) => ev.merchantReference === order.merchantReference && ev.orderTrackingId,
        );
        const trackingId = (order.orderTrackingId || matchedIpn?.orderTrackingId || '').trim();
        if (!trackingId || !/^[a-zA-Z0-9\-_]{4,128}$/.test(trackingId)) {
          skippedNoId += 1;
          continue;
        }

        try {
          const resp = await fetchWithTimeoutAndRetry(
            `/api/pesapal/status?orderTrackingId=${encodeURIComponent(trackingId)}`,
            { cache: 'no-store' },
            { timeoutMs: 12_000, retries: 1, fallbackMessage: 'Pesapal status check timed out.' },
          );
          if (!resp.ok) {
            stillPending += 1;
            continue;
          }
          const data = (await resp.json().catch(() => ({}))) as PesapalStatusResult;
          if (data.merchantReference && data.merchantReference !== order.merchantReference) {
            reviewFlags += 1;
            continue;
          }
          if (data.paymentStatus === 'COMPLETED') {
            const currencyOk = (data.currency || '').toUpperCase() === 'KES';
            const amountOk =
              typeof data.amount === 'number' && data.amount >= order.totalKes - 0.01;
            if (!currencyOk || !amountOk) {
              reviewFlags += 1;
              continue;
            }
            const syncResult = await onUpdatePayment(order.merchantReference, {
              orderTrackingId: data.orderTrackingId,
              paymentStatus: data.paymentStatus,
              paymentMethod: data.paymentMethod,
              pesapalDescription: data.description,
            });
            confirmed += 1;
            deductedTotal += syncResult?.deductedUnits || 0;
            if (syncResult?.stockWarnings?.length) {
              reviewFlags += syncResult.stockWarnings.length;
            }
          } else if (data.paymentStatus === 'FAILED' || data.paymentStatus === 'REVERSED') {
            await onUpdatePayment(order.merchantReference, {
              orderTrackingId: data.orderTrackingId,
              paymentStatus: data.paymentStatus,
              paymentMethod: data.paymentMethod,
              pesapalDescription: data.description,
            });
            failed += 1;
          } else {
            stillPending += 1;
          }
        } catch {
          stillPending += 1;
        }
      }

      const parts = [`Checked ${pendingOrders.length} pending order${pendingOrders.length === 1 ? '' : 's'}`];
      if (confirmed > 0) {
        parts.push(
          `${confirmed} confirmed${deductedTotal > 0 ? ` (${deductedTotal} units deducted)` : ''}`,
        );
      }
      if (failed > 0) parts.push(`${failed} failed/reversed`);
      if (stillPending > 0) parts.push(`${stillPending} still pending`);
      if (skippedNoId > 0) parts.push(`${skippedNoId} missing tracking ID`);
      if (reviewFlags > 0) parts.push(`${reviewFlags} flagged for manual review`);
      setReconcileSummary(parts.join(' · ') + '.');
    } catch (err) {
      setReconcileSummary(formatUserError(err, 'Could not reconcile pending payments right now.'));
    } finally {
      setReconcilingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Orders &amp; Fulfillment
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Inspect discreet Kenya dispatches, message buyers on WhatsApp, and reconcile pending Pesapal payments with automatic stock deduction.
          </p>
        </div>

        {pendingOrders.length > 0 && (
          <button
            type="button"
            disabled={reconcilingAll}
            onClick={handleReconcilePending}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-gold-500/45 bg-gold-500/10 text-xs font-semibold text-gold-200 hover:bg-gold-500/20 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reconcilingAll ? 'animate-spin' : ''}`} />
            <span>
              {reconcilingAll
                ? 'Reconciling...'
                : `Reconcile Pending (${pendingOrders.length})`}
            </span>
          </button>
        )}
      </div>

      {reconcileSummary && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg bg-gold-500/10 border border-gold-500/35 text-xs text-gold-100 flex items-center justify-between gap-3"
        >
          <span>{reconcileSummary}</span>
          <button
            type="button"
            onClick={() => setReconcileSummary('')}
            aria-label="Dismiss summary"
            className="text-gold-300/80 hover:text-gold-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference, phone, or email..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as 'ALL' | PaymentStatus)}
            className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white"
          >
            {PAYMENT_FILTERS.map((p) => (
              <option key={p} value={p}>
                {p === 'ALL' ? 'All Payment States' : p}
              </option>
            ))}
          </select>

          <select
            value={fulfillmentFilter}
            onChange={(e) => setFulfillmentFilter(e.target.value as 'ALL' | FulfillmentStatus)}
            className="px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white"
          >
            <option value="ALL">All Fulfillment States</option>
            {FULFILLMENT_STATES.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Delivery Area</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Fulfillment</th>
                <th className="py-3 px-4 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-sm text-zinc-600 dark:text-zinc-400">
                    No matching orders found.
                  </td>
                </tr>
              ) : (
                filtered.map((order) => (
                  <tr
                    key={order.merchantReference}
                    onClick={() => openOrder(order)}
                    className="hover:bg-zinc-200/40 dark:hover:bg-zinc-800/40 cursor-pointer"
                  >
                    <td className="py-3.5 px-4 font-mono text-zinc-900 dark:text-white whitespace-nowrap">
                      <div>{order.merchantReference}</div>
                      <div className="text-[11px] text-zinc-500 font-sans">
                        {formatDateTime(order.createdAt)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-zinc-900 dark:text-white">{order.customerName}</div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono">{order.customerPhone}</div>
                    </td>
                    <td className="py-3.5 px-4 text-zinc-700 dark:text-zinc-300">{order.deliveryZoneName}</td>
                    <td className="py-3.5 px-4">
                      <StatusBadge
                        label={order.paymentStatus}
                        tone={getPaymentTone(order.paymentStatus)}
                      />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge
                        label={order.fulfillmentStatus}
                        tone={getFulfillmentTone(order.fulfillmentStatus)}
                      />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-gold-300 whitespace-nowrap">
                      {formatKes(order.totalKes)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {activeOrder && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/70" onClick={() => setActiveOrderRef(null)} />
          <aside className="relative z-10 w-full max-w-lg bg-obsidian-950 h-full border-l border-zinc-200 dark:border-zinc-800 flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h2 className="font-mono text-base font-semibold text-zinc-900 dark:text-white">
                  {activeOrder.merchantReference}
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">{formatDateTime(activeOrder.createdAt)}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveOrderRef(null)}
                className="p-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">Customer &amp; Delivery</h3>
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">{activeOrder.customerName}</p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">{activeOrder.customerEmail}</p>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 pt-1">
                  <span className="font-medium text-zinc-900 dark:text-white">{activeOrder.deliveryZoneName}:</span>{' '}
                  {activeOrder.deliveryAddress}
                </p>
                <div className="pt-2 flex flex-wrap gap-2">
                  <a
                    href={`tel:${activeOrder.customerPhone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call {activeOrder.customerPhone}</span>
                  </a>
                  <a
                    href={getWhatsAppHref(
                      activeOrder.customerPhone,
                      `Hello ${activeOrder.customerName}, regarding your HaibaHair order ${activeOrder.merchantReference}...`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/15 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                  {onEmailOrder && (
                    <button
                      type="button"
                      onClick={() => onEmailOrder(activeOrder)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gold-500/40 bg-gold-500/10 text-xs font-medium text-gold-300 hover:bg-gold-500/20 cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Send Email</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-5 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">Pesapal Payment</h3>
                  <StatusBadge
                    label={activeOrder.paymentStatus}
                    tone={getPaymentTone(activeOrder.paymentStatus)}
                  />
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Method: <span className="font-medium text-zinc-900 dark:text-white">{activeOrder.paymentMethod}</span>
                </p>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Pesapal OrderTrackingId
                  </label>
                  <input
                    type="text"
                    value={trackingIdDraft}
                    onChange={(e) => setTrackingIdDraft(e.target.value)}
                    placeholder="Paste OrderTrackingId from IPN or receipt..."
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-mono text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={handleReverify}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-gold-500/40 bg-obsidian-900 text-xs font-medium text-gold-300 hover:bg-gold-500/10 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                    <span>{verifying ? 'Checking Pesapal...' : 'Re-verify Payment with Pesapal'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={handleMatchFromIpn}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 disabled:opacity-50 cursor-pointer"
                  >
                    <span>Find in Recent IPNs</span>
                  </button>
                  {onRecoverOrderDeduction && activeOrder.paymentStatus === 'COMPLETED' && (
                    <button
                      type="button"
                      disabled={recoveringStock}
                      onClick={async () => {
                        setRecoveringStock(true);
                        setVerifyFeedback('');
                        try {
                          const res = await onRecoverOrderDeduction(activeOrder.merchantReference);
                          setVerifyFeedback(res.message);
                        } catch (err) {
                          setVerifyFeedback(
                            formatUserError(err, 'Could not sync stock deduction.'),
                          );
                        } finally {
                          setRecoveringStock(false);
                        }
                      }}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${recoveringStock ? 'animate-spin' : ''}`}
                      />
                      <span>{recoveringStock ? 'Syncing Stock...' : 'Sync / Recover Stock'}</span>
                    </button>
                  )}
                  {onReleaseOrderHold && activeHold && (
                    <button
                      type="button"
                      disabled={releasingHold}
                      onClick={async () => {
                        setReleasingHold(true);
                        setVerifyFeedback('');
                        try {
                          await onReleaseOrderHold(activeOrder.merchantReference);
                          setVerifyFeedback('Released active checkout stock hold.');
                        } catch (err) {
                          setVerifyFeedback(
                            formatUserError(err, 'Could not release checkout hold.'),
                          );
                        } finally {
                          setReleasingHold(false);
                        }
                      }}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
                    >
                      <span>{releasingHold ? 'Releasing...' : 'Release Checkout Hold'}</span>
                    </button>
                  )}
                </div>
                {activeHold && (
                  <p className="text-[11px] text-gold-300">
                    Active checkout stock hold until{' '}
                    {formatDateTime(activeHold.expiresAt)}.
                  </p>
                )}
                {verifyFeedback && (
                  <p className="text-xs text-gold-200 bg-gold-500/10 border border-gold-500/30 rounded-md p-2.5">
                    {verifyFeedback}
                  </p>
                )}
              </div>

              <div className="pt-5 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <h3 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">Items</h3>
                <ul className="divide-y divide-zinc-200 dark:divide-zinc-800 text-xs">
                  {activeOrder.items.map((item) => (
                    <li key={`${item.productId}-${item.sku}`} className="py-2.5 flex justify-between gap-3">
                      <div>
                        <p className="font-medium text-zinc-900 dark:text-white">{item.title}</p>
                        <p className="text-zinc-600 dark:text-zinc-400">Qty {item.quantity} · {formatKes(item.unitPriceKes)}</p>
                      </div>
                      <span className="font-mono tabular-nums text-gold-300">
                        {formatKes(item.lineTotalKes)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5 text-xs">
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums text-zinc-900 dark:text-white">{formatKes(activeOrder.subtotalKes)}</span>
                  </div>
                  {(activeOrder.discountKes ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                      <span>
                        Discount{activeOrder.promoCode ? ` (${activeOrder.promoCode})` : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatKes(activeOrder.discountKes)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                    <span>Delivery Fee</span>
                    <span className="font-mono tabular-nums text-zinc-900 dark:text-white">{formatKes(activeOrder.deliveryFeeKes)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-semibold text-zinc-900 dark:text-white pt-1">
                    <span>Total</span>
                    <span className="font-mono tabular-nums text-gold-300">{formatKes(activeOrder.totalKes)}</span>
                  </div>
                </div>
              </div>

              <div className="pt-5 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <h3 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">Fulfillment Status</h3>
                <div className="flex flex-wrap gap-2">
                  {FULFILLMENT_STATES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={savingFulfillment}
                      onClick={() => handleFulfillmentChange(st)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        activeOrder.fulfillmentStatus === st
                          ? 'bg-gold-500 text-[#09090B] border-gold-500 font-semibold'
                          : 'bg-obsidian-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-gold-500/60'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                {onRestockOrderItems &&
                  (activeOrder.paymentStatus === 'REVERSED' ||
                    activeOrder.paymentStatus === 'FAILED' ||
                    activeOrder.fulfillmentStatus === 'Cancelled' ||
                    activeOrder.fulfillmentStatus === 'Delivered') && (
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={restockingOrder}
                        onClick={async () => {
                          setRestockingOrder(true);
                          setVerifyFeedback('');
                          try {
                            const res = await onRestockOrderItems(activeOrder.merchantReference);
                            setVerifyFeedback(res.message);
                          } catch (err) {
                            setVerifyFeedback(
                              formatUserError(err, 'Could not restock order items.'),
                            );
                          } finally {
                            setRestockingOrder(false);
                          }
                        }}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${restockingOrder ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {restockingOrder ? 'Restocking...' : 'Restock Order Items'}
                        </span>
                      </button>
                    </div>
                  )}
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">Internal Notes</label>
                  <textarea
                    rows={2}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    onBlur={() => {
                      if (notesDraft !== (activeOrder.notes || '')) {
                        void handleFulfillmentChange(activeOrder.fulfillmentStatus);
                      }
                    }}
                    placeholder="Rider name, courier waybill number, or delivery notes..."
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
                  />
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
