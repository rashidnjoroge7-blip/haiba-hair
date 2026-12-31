import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MessageCircle,
  Package,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { loadTrackingHint } from '../lib/checkoutPrefs';
import { formatDateTime, formatKes, getWhatsAppHref } from '../lib/format';
import { fetchOrderTrackingPublic } from '../lib/storeService';
import type { FulfillmentStatus, OrderTrackingRecord, StorefrontSettings } from '../lib/types';

interface TrackOrderPageProps {
  settings: StorefrontSettings;
  onBack: () => void;
}

const STEPS: FulfillmentStatus[] = ['Processing', 'Packed', 'Dispatched', 'Delivered'];

export function TrackOrderPage({ settings, onBack }: TrackOrderPageProps) {
  const [initialHint] = useState(() => loadTrackingHint());
  const [reference, setReference] = useState(initialHint?.reference || '');
  const [phoneLast4, setPhoneLast4] = useState(initialHint?.phoneLast4 || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [record, setRecord] = useState<OrderTrackingRecord | null>(null);

  const performLookup = async (rawRef: string, rawDigits: string) => {
    setError('');
    setRecord(null);

    const cleanRef = rawRef.trim().toUpperCase();
    const cleanDigits = rawDigits.replace(/\D/g, '').slice(-4);
    if (cleanRef.length < 4) {
      setError('Enter your HaibaHair order reference (e.g. HBH-...).');
      return;
    }
    if (cleanDigits.length !== 4) {
      setError('Enter the last 4 digits of the phone number used at checkout.');
      return;
    }

    setLoading(true);
    try {
      const found = await fetchOrderTrackingPublic(cleanRef);
      if (!found) {
        setError('No order found with that reference. Double-check the reference code or message us on WhatsApp.');
        return;
      }
      if (found.phoneLast4 !== cleanDigits) {
        setError('The last 4 phone digits do not match this order reference.');
        return;
      }
      setRecord(found);
    } catch {
      setError('Unable to check order status right now. Please try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialHint) {
      void performLookup(initialHint.reference, initialHint.phoneLast4);
    }
  }, [initialHint]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await performLookup(reference, phoneLast4);
  };

  const activeStepIdx = record ? STEPS.indexOf(record.fulfillmentStatus) : -1;
  const isCancelled = record?.fulfillmentStatus === 'Cancelled';

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-gold-300 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Storefront</span>
      </button>

      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-400 mb-2">
          Order Status
        </p>
        <h1 className="font-display text-3xl sm:text-4xl text-zinc-900 dark:text-white">Track Your Order</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2">
          Enter your order reference and the last 4 digits of your checkout phone number to check dispatch progress.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="sm:col-span-2 block">
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5 block">Order Reference</span>
            <input
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              value={reference}
              onChange={(e) => setReference(e.target.value.toUpperCase())}
              placeholder="e.g. HBH-123456-ABCD"
              maxLength={64}
              className="w-full px-3.5 py-2.5 rounded-lg bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-sm font-mono text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5 block">Phone Last 4 Digits</span>
            <input
              type="text"
              autoComplete="off"
              inputMode="numeric"
              pattern="[0-9]*"
              value={phoneLast4}
              onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="5678"
              maxLength={4}
              className="w-full px-3.5 py-2.5 rounded-lg bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-sm font-mono text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
            />
          </label>
        </div>

        {error && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3.5 py-2.5">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? 'Checking...' : 'Check Status'}</span>
        </button>
      </form>

      {record && (
        <section className="mt-8 rounded-2xl border border-gold-500/30 bg-obsidian-900 p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-zinc-500">Order Reference</p>
              <p className="font-mono text-lg text-zinc-900 dark:text-white font-semibold mt-0.5">
                {record.merchantReference}
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                {record.itemCount} {record.itemCount === 1 ? 'item' : 'items'} ·{' '}
                <span className="font-mono tabular-nums text-gold-300">{formatKes(record.totalKes)}</span>
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Payment:{' '}
                <span className={record.paymentStatus === 'COMPLETED' ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-gold-300 font-medium'}>
                  {record.paymentStatus}
                </span>
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                Zone: <span className="text-zinc-900 dark:text-white">{record.deliveryZoneName}</span>
              </p>
              {record.deliveryEta && (
                <p className="text-[11px] text-zinc-500 mt-0.5">ETA: {record.deliveryEta}</p>
              )}
            </div>
          </div>

          {isCancelled ? (
            <div className="flex items-center gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-800 dark:text-rose-200">
              <XCircle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>This order has been cancelled. Contact our concierge if you need help.</span>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {STEPS.map((step, idx) => {
                const done = activeStepIdx >= idx;
                const Icon =
                  step === 'Processing'
                    ? Clock
                    : step === 'Packed'
                    ? Package
                    : step === 'Dispatched'
                    ? Truck
                    : CheckCircle2;
                return (
                  <div
                    key={step}
                    className={`rounded-xl border p-3.5 text-center ${
                      done
                        ? 'border-gold-500/50 bg-gold-500/10 text-zinc-900 dark:text-white'
                        : 'border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-zinc-500'
                    }`}
                  >
                    <Icon
                      className={`w-5 h-5 mx-auto mb-1.5 ${
                        done ? 'text-gold-400' : 'text-zinc-600'
                      }`}
                    />
                    <p className="text-xs font-medium">{step}</p>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">
              Last updated: {formatDateTime(record.updatedAt || record.createdAt)}
            </p>
            <a
              href={getWhatsAppHref(
                settings.whatsappPhone,
                `Hello HaibaHair, I am checking on order ${record.merchantReference}.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-[#4ade80] hover:underline"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Message concierge on WhatsApp</span>
            </a>
          </div>
        </section>
      )}
    </main>
  );
}
