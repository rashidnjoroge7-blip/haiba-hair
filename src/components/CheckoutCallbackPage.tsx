import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { formatKes, getWhatsAppHref } from '../lib/format';
import { fetchWithTimeoutAndRetry } from '../lib/http';
import type { PesapalStatusResult, StorefrontSettings } from '../lib/types';

interface CheckoutCallbackPageProps {
  settings: StorefrontSettings;
  onContinueShopping: () => void;
  onTrackOrder?: () => void;
  onPaymentCompleted?: () => void;
}

interface StoredReceipt {
  merchantReference: string;
  customerName: string;
  totalKes: number;
  deliveryZoneName: string;
}

export function CheckoutCallbackPage({
  settings,
  onContinueShopping,
  onTrackOrder,
  onPaymentCompleted,
}: CheckoutCallbackPageProps) {
  const params = new URLSearchParams(window.location.search);
  const trackingId = params.get('OrderTrackingId') || '';
  const merchantRef = params.get('OrderMerchantReference') || '';

  const [loading, setLoading] = useState(Boolean(trackingId));
  const [statusResult, setStatusResult] = useState<PesapalStatusResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState<StoredReceipt | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const clearedCartRef = useRef(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('haibahair_last_order');
      if (raw) setReceipt(JSON.parse(raw) as StoredReceipt);
    } catch {
      // ignore
    }
  }, []);

  const verifyPayment = async () => {
    if (!trackingId) return;
    if (!/^[a-zA-Z0-9\-_]{4,128}$/.test(trackingId.trim())) {
      setLoading(false);
      setErrorMsg('The payment tracking reference in this link is invalid. Please contact support or track your order manually.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const resp = await fetchWithTimeoutAndRetry(
        `/api/pesapal/status?orderTrackingId=${encodeURIComponent(trackingId.trim())}`,
        { cache: 'no-store' },
        { timeoutMs: 12_000, retries: 1, fallbackMessage: 'Payment status check timed out. Tap Refresh Status to try again.' },
      );
      const data = (await resp.json().catch(() => ({}))) as PesapalStatusResult & { message?: string };
      if (!resp.ok) {
        setErrorMsg(data.message || 'Unable to verify payment status with Pesapal right now.');
      } else {
        setStatusResult(data);
      }
    } catch {
      setErrorMsg('Network error while checking payment status. Please try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (trackingId) {
      verifyPayment();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackingId]);

  const displayRef = statusResult?.merchantReference || merchantRef || receipt?.merchantReference || '—';
  const rawPaymentState = statusResult?.paymentStatus || 'PENDING';
  const hasReceiptMismatch = Boolean(
    rawPaymentState === 'COMPLETED' &&
      statusResult &&
      ((statusResult.currency && statusResult.currency.toUpperCase() !== 'KES') ||
        (receipt?.totalKes && Math.abs(statusResult.amount - receipt.totalKes) > 1)),
  );
  const paymentState = hasReceiptMismatch ? 'PENDING' : rawPaymentState;

  useEffect(() => {
    if (paymentState === 'COMPLETED' && !clearedCartRef.current) {
      clearedCartRef.current = true;
      onPaymentCompleted?.();
    }
  }, [paymentState, onPaymentCompleted]);

  const supportPhone = settings.whatsappPhone || settings.supportPhone;
  const whatsappHref = getWhatsAppHref(
    supportPhone,
    `Hello HaibaHair, I am checking on order ${displayRef}${
      statusResult?.amount || receipt?.totalKes
        ? ` (${formatKes(statusResult?.amount || receipt?.totalKes || 0)})`
        : ''
    }. Status: ${paymentState}.`,
  );

  const handleCopyRef = async () => {
    if (!displayRef || displayRef === '—') return;
    try {
      await navigator.clipboard.writeText(displayRef);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <main className="max-w-xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 sm:p-10 space-y-6">
        {loading ? (
          <div className="text-center py-8 space-y-3">
            <RefreshCw className="w-8 h-8 text-gold-400 animate-spin mx-auto" />
            <h1 className="font-display text-2xl text-zinc-900 dark:text-white">Verifying payment</h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Confirming your transaction directly with Pesapal...
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-4">
              {paymentState === 'COMPLETED' ? (
                <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : paymentState === 'FAILED' || paymentState === 'REVERSED' ? (
                <XCircle className="w-9 h-9 text-rose-600 dark:text-rose-400 shrink-0" />
              ) : (
                <Clock className="w-9 h-9 text-gold-400 shrink-0" />
              )}
              <div>
                <h1 className="font-display text-2xl sm:text-3xl text-zinc-900 dark:text-white">
                  {paymentState === 'COMPLETED'
                    ? 'Payment Confirmed'
                    : paymentState === 'FAILED'
                    ? 'Payment Failed'
                    : paymentState === 'REVERSED'
                    ? 'Payment Reversed'
                    : hasReceiptMismatch
                    ? 'Payment Under Review'
                    : 'Payment Pending'}
                </h1>
                <p className="text-sm text-zinc-700 dark:text-zinc-300 mt-1 leading-relaxed">
                  {paymentState === 'COMPLETED'
                    ? 'Thank you for choosing HaibaHair. Your order is being prepared in signature matte packaging for discreet dispatch.'
                    : paymentState === 'FAILED'
                    ? 'Your payment did not go through. No funds were captured—you may try checking out again.'
                    : hasReceiptMismatch
                    ? 'We received a payment update whose amount or currency needs a quick review by our team. Please share your reference with HaibaHair support.'
                    : 'We are still awaiting final payment confirmation from Pesapal or your mobile money provider.'}
                </p>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-lg bg-gold-500/10 border border-gold-500/30 text-xs text-gold-200">
                {errorMsg}
              </div>
            )}

            <dl className="divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-b border-zinc-200 dark:border-zinc-800 text-sm">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-zinc-600 dark:text-zinc-400">Order Reference</dt>
                <dd className="flex items-center gap-2">
                  <span className="font-mono text-zinc-900 dark:text-white">{displayRef}</span>
                  {displayRef && displayRef !== '—' && (
                    <button
                      type="button"
                      onClick={() => void handleCopyRef()}
                      aria-label="Copy order reference"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 text-[11px] text-zinc-700 dark:text-zinc-300 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                    >
                      {copiedRef ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </dd>
              </div>
              {trackingId && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-600 dark:text-zinc-400">Pesapal Tracking ID</dt>
                  <dd className="font-mono text-xs text-zinc-700 dark:text-zinc-300 truncate max-w-[220px]">{trackingId}</dd>
                </div>
              )}
              {(statusResult?.amount || receipt?.totalKes) ? (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-600 dark:text-zinc-400">Amount</dt>
                  <dd className="font-mono tabular-nums font-medium text-gold-300">
                    {formatKes(statusResult?.amount || receipt?.totalKes || 0)}
                  </dd>
                </div>
              ) : null}
              {statusResult?.paymentMethod && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-600 dark:text-zinc-400">Payment Method</dt>
                  <dd className="text-zinc-900 dark:text-white">{statusResult.paymentMethod}</dd>
                </div>
              )}
              {statusResult?.confirmationCode && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-600 dark:text-zinc-400">Confirmation Code</dt>
                  <dd className="font-mono text-zinc-900 dark:text-white">{statusResult.confirmationCode}</dd>
                </div>
              )}
              {receipt?.deliveryZoneName && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-600 dark:text-zinc-400">Delivery Area</dt>
                  <dd className="text-zinc-900 dark:text-white">{receipt.deliveryZoneName}</dd>
                </div>
              )}
            </dl>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Message Concierge</span>
              </a>
              {onTrackOrder && (
                <button
                  type="button"
                  onClick={onTrackOrder}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
                >
                  <span>Track This Order</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              {trackingId && paymentState === 'PENDING' && (
                <button
                  type="button"
                  onClick={verifyPayment}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white hover:border-gold-500 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Check Status Again</span>
                </button>
              )}
              <button
                type="button"
                onClick={onContinueShopping}
                className="px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-medium hover:border-zinc-600 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
