import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import { formatKes } from '../lib/format';
import type { PesapalStatusResult } from '../lib/types';

interface CheckoutCallbackPageProps {
  onContinueShopping: () => void;
}

interface StoredReceipt {
  merchantReference: string;
  customerName: string;
  totalKes: number;
  deliveryZoneName: string;
}

export function CheckoutCallbackPage({ onContinueShopping }: CheckoutCallbackPageProps) {
  const params = new URLSearchParams(window.location.search);
  const trackingId = params.get('OrderTrackingId') || '';
  const merchantRef = params.get('OrderMerchantReference') || '';

  const [loading, setLoading] = useState(Boolean(trackingId));
  const [statusResult, setStatusResult] = useState<PesapalStatusResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState<StoredReceipt | null>(null);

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
    setLoading(true);
    setErrorMsg('');
    try {
      const resp = await fetch(
        `/api/pesapal/status?orderTrackingId=${encodeURIComponent(trackingId)}`,
      );
      const data = (await resp.json()) as PesapalStatusResult & { message?: string };
      if (!resp.ok) {
        setErrorMsg(data.message || 'Unable to verify payment status with Pesapal right now.');
      } else {
        setStatusResult(data);
      }
    } catch {
      setErrorMsg('Network error while checking payment status.');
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

  return (
    <main className="max-w-xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
      <div className="bg-obsidian-900 border border-zinc-800 rounded-2xl p-8 sm:p-10 space-y-6">
        {loading ? (
          <div className="text-center py-8 space-y-3">
            <RefreshCw className="w-8 h-8 text-gold-400 animate-spin mx-auto" />
            <h1 className="font-display text-2xl text-white">Verifying payment</h1>
            <p className="text-sm text-zinc-400">
              Confirming your transaction directly with Pesapal...
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-4">
              {paymentState === 'COMPLETED' ? (
                <CheckCircle2 className="w-9 h-9 text-emerald-400 shrink-0" />
              ) : paymentState === 'FAILED' || paymentState === 'REVERSED' ? (
                <XCircle className="w-9 h-9 text-rose-400 shrink-0" />
              ) : (
                <Clock className="w-9 h-9 text-gold-400 shrink-0" />
              )}
              <div>
                <h1 className="font-display text-2xl sm:text-3xl text-white">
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
                <p className="text-sm text-zinc-300 mt-1 leading-relaxed">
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

            <dl className="divide-y divide-zinc-800 border-t border-b border-zinc-800 text-sm">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-zinc-400">Order Reference</dt>
                <dd className="font-mono text-white">{displayRef}</dd>
              </div>
              {trackingId && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-400">Pesapal Tracking ID</dt>
                  <dd className="font-mono text-xs text-zinc-300 truncate max-w-[220px]">{trackingId}</dd>
                </div>
              )}
              {(statusResult?.amount || receipt?.totalKes) ? (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-400">Amount</dt>
                  <dd className="font-mono tabular-nums font-medium text-gold-300">
                    {formatKes(statusResult?.amount || receipt?.totalKes || 0)}
                  </dd>
                </div>
              ) : null}
              {statusResult?.paymentMethod && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-400">Payment Method</dt>
                  <dd className="text-white">{statusResult.paymentMethod}</dd>
                </div>
              )}
              {statusResult?.confirmationCode && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-400">Confirmation Code</dt>
                  <dd className="font-mono text-white">{statusResult.confirmationCode}</dd>
                </div>
              )}
              {receipt?.deliveryZoneName && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-zinc-400">Delivery Area</dt>
                  <dd className="text-white">{receipt.deliveryZoneName}</dd>
                </div>
              )}
            </dl>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {trackingId && paymentState === 'PENDING' && (
                <button
                  type="button"
                  onClick={verifyPayment}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 text-sm font-medium text-white hover:border-gold-500 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Check Status Again</span>
                </button>
              )}
              <button
                type="button"
                onClick={onContinueShopping}
                className="px-5 py-2.5 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 cursor-pointer"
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
