import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, AlertCircle, Lock, ShieldCheck } from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatKes, isValidKenyanPhone, normalizeKenyanPhone } from '../lib/format';
import { createOrder } from '../lib/storeService';
import type { CartItem, Order, PesapalConfigStatus, StorefrontSettings } from '../lib/types';
import { PaymentBadges } from './PaymentBadges';

function isTrustedPesapalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      (host === 'pesapal.com' || host.endsWith('.pesapal.com'))
    );
  } catch {
    return false;
  }
}

interface CheckoutPageProps {
  items: CartItem[];
  settings: StorefrontSettings;
  onBackToCart: () => void;
  onOrderCreated: (order: Order) => void;
  onClearCart: () => void;
}

export function CheckoutPage({
  items,
  settings,
  onBackToCart,
  onOrderCreated,
  onClearCart,
}: CheckoutPageProps) {
  const enabledZones = useMemo(
    () => settings.deliveryZones.filter((z) => z.enabled),
    [settings.deliveryZones],
  );

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(auth.currentUser?.email || '');
  const [phone, setPhone] = useState('');
  const [zoneId, setZoneId] = useState(enabledZones[0]?.id || 'nyali');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedPendingOrder, setSavedPendingOrder] = useState<{ reference: string; message: string } | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<PesapalConfigStatus | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/pesapal/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PesapalConfigStatus | null) => {
        if (active && data) setGatewayStatus(data);
      })
      .catch(() => {
        // leave null; fallback to neutral copy
      });
    return () => {
      active = false;
    };
  }, []);

  const isPesapalReady = Boolean(
    gatewayStatus?.ready ??
      (gatewayStatus?.credentialsConfigured && gatewayStatus?.ipnConfigured),
  );

  const selectedZone = enabledZones.find((z) => z.id === zoneId) || enabledZones[0];
  const subtotal = items.reduce(
    (sum, i) => sum + (i.unitPriceKes ?? i.product.priceKes) * i.quantity,
    0,
  );
  const deliveryFee = selectedZone?.feeKes ?? 0;
  const totalKes = subtotal + deliveryFee;

  if (items.length === 0 && !savedPendingOrder) {
    return (
      <main className="max-w-xl mx-auto px-4 py-24 text-center">
        <h1 className="font-display text-3xl text-white mb-3">Nothing to check out</h1>
        <p className="text-sm text-zinc-400 mb-6">Your shopping bag is currently empty.</p>
        <button
          type="button"
          onClick={onBackToCart}
          className="px-5 py-2.5 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 cursor-pointer"
        >
          Return to Storefront
        </button>
      </main>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const normalizedPhone = normalizeKenyanPhone(phone);
    const trimmedAddress = address.trim();

    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address for your receipt.');
      return;
    }
    if (!isValidKenyanPhone(normalizedPhone)) {
      setErrorMsg('Enter a valid Kenyan phone number (for example 0712345678, 0112345678, or +254712345678).');
      return;
    }
    if (trimmedAddress.length < 5) {
      setErrorMsg('Please enter your delivery building, estate, or landmark.');
      return;
    }
    if (!selectedZone) {
      setErrorMsg('Please select a delivery zone.');
      return;
    }

    setSubmitting(true);
    const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const merchantReference = `HBH-${Date.now().toString().slice(-6)}-${randomSuffix}`;

    const order: Order = {
      merchantReference,
      orderTrackingId: '',
      customerUid: auth.currentUser?.uid || 'guest',
      customerName: trimmedName,
      customerEmail: trimmedEmail,
      customerPhone: normalizedPhone,
      deliveryZoneId: selectedZone.id,
      deliveryZoneName: selectedZone.name,
      deliveryAddress: trimmedAddress,
      deliveryFeeKes: deliveryFee,
      subtotalKes: subtotal,
      totalKes,
      items: items.map(({ product, quantity, variantLabel, unitPriceKes, sku }) => {
        const unitPrice = unitPriceKes ?? product.priceKes;
        return {
          productId: product.id,
          title: variantLabel ? `${product.title} (${variantLabel})` : product.title,
          sku: sku ?? product.sku,
          slug: product.slug,
          imageUrl: product.imageUrl,
          visualKey: product.visualKey,
          quantity,
          unitPriceKes: unitPrice,
          lineTotalKes: unitPrice * quantity,
        };
      }),
      paymentStatus: 'PENDING',
      paymentMethod: 'Pesapal (Pending)',
      pesapalDescription: 'Awaiting Pesapal checkout redirect',
      fulfillmentStatus: 'Processing',
      notes: notes.trim(),
    };

    try {
      const resp = await fetch('/api/pesapal/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchantReference,
          deliveryZoneId: selectedZone.id,
          items: order.items.map((item) => ({
            productId: item.productId,
            sku: item.sku,
            quantity: item.quantity,
          })),
          description: `HaibaHair Order ${merchantReference}`,
          customer: {
            fullName: trimmedName,
            email: trimmedEmail,
            phone: normalizedPhone,
            address: trimmedAddress,
            city: selectedZone.id === 'outside-mombasa' ? 'Kenya' : 'Mombasa',
          },
        }),
      });

      const data = (await resp.json()) as {
        redirectUrl?: string;
        orderTrackingId?: string;
        amountKes?: number;
        subtotalKes?: number;
        deliveryFeeKes?: number;
        error?: string;
        message?: string;
      };

      if (!resp.ok || !data.redirectUrl) {
        if (resp.status >= 400 && resp.status < 500) {
          setErrorMsg(
            data.message || 'Please review your order details and try again.',
          );
          setSubmitting(false);
          return;
        }
        await createOrder(order);
        onOrderCreated(order);
        try {
          sessionStorage.setItem(
            'haibahair_last_order',
            JSON.stringify({
              merchantReference: order.merchantReference,
              customerName: order.customerName,
              totalKes: order.totalKes,
              deliveryZoneName: order.deliveryZoneName,
              items: order.items,
            }),
          );
        } catch {
          // Non-blocking
        }
        onClearCart();
        setSavedPendingOrder({
          reference: merchantReference,
          message:
            data.message ||
            'Your HaibaHair order is saved as Pending, waiting for Pesapal API credentials to be configured.',
        });
        setSubmitting(false);
        return;
      }

      if (!isTrustedPesapalUrl(data.redirectUrl)) {
        setErrorMsg('Received an unexpected payment link. Please contact HaibaHair support before retrying.');
        setSubmitting(false);
        return;
      }

      const rawTrackingId = (data.orderTrackingId || '').trim();
      const safeTrackingId = /^[a-zA-Z0-9\-_]{4,128}$/.test(rawTrackingId) ? rawTrackingId : '';
      const serverSubtotal =
        typeof data.subtotalKes === 'number' && Number.isFinite(data.subtotalKes) && data.subtotalKes > 0
          ? Math.round(data.subtotalKes)
          : Math.round(order.subtotalKes);
      const serverDeliveryFee =
        typeof data.deliveryFeeKes === 'number' &&
        Number.isFinite(data.deliveryFeeKes) &&
        data.deliveryFeeKes >= 0
          ? Math.round(data.deliveryFeeKes)
          : Math.round(order.deliveryFeeKes);
      const serverTotal = serverSubtotal + serverDeliveryFee;

      const persistedOrder: Order = {
        ...order,
        orderTrackingId: safeTrackingId,
        subtotalKes: serverSubtotal,
        deliveryFeeKes: serverDeliveryFee,
        totalKes: serverTotal,
        pesapalDescription: safeTrackingId
          ? 'Redirected to Pesapal hosted checkout'
          : order.pesapalDescription,
      };

      await createOrder(persistedOrder);
      onOrderCreated(persistedOrder);

      try {
        sessionStorage.setItem(
          'haibahair_last_order',
          JSON.stringify({
            merchantReference: persistedOrder.merchantReference,
            orderTrackingId: persistedOrder.orderTrackingId,
            customerName: persistedOrder.customerName,
            totalKes: persistedOrder.totalKes,
            deliveryZoneName: persistedOrder.deliveryZoneName,
            items: persistedOrder.items,
          }),
        );
      } catch {
        // Non-blocking
      }

      onClearCart();
      window.location.href = data.redirectUrl;
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not submit your order right now. Please try again.',
      );
      setSubmitting(false);
    }
  };

  if (savedPendingOrder) {
    return (
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-8 space-y-5">
          <p className="text-xs font-mono text-gold-300 bg-gold-500/15 border border-gold-500/35 px-2.5 py-1 rounded inline-block">
            Order Saved · Payment Pending
          </p>
          <h1 className="font-display text-2xl sm:text-3xl text-white">
            Reference {savedPendingOrder.reference}
          </h1>
          <p className="text-sm text-zinc-300 leading-relaxed">{savedPendingOrder.message}</p>
          <div className="pt-4 border-t border-zinc-800 flex flex-wrap gap-3">
            <a
              href={`/checkout/callback?OrderMerchantReference=${encodeURIComponent(savedPendingOrder.reference)}`}
              className="px-4 py-2.5 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400"
            >
              View Order Status Page
            </a>
            <button
              type="button"
              onClick={onBackToCart}
              className="px-4 py-2.5 rounded-lg border border-zinc-700 text-white text-sm font-medium hover:border-gold-500 cursor-pointer"
            >
              Back to Storefront
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <button
        type="button"
        onClick={onBackToCart}
        className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-gold-300 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Bag</span>
      </button>

      <h1 className="font-display text-3xl font-medium text-white mb-8">Checkout</h1>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-7 space-y-6">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-4 rounded-lg bg-rose-500/15 border border-rose-500/35 text-sm text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white pb-2 border-b border-zinc-800">
              Contact Details
            </h2>
            <div>
              <label htmlFor="fullName" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Full Name
              </label>
              <input
                id="fullName"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Amina Hassan"
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="email" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Email Address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="amina@haibahair.co.ke"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
                />
              </div>
              <div>
                <label htmlFor="phone" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Phone Number (M-Pesa / Kenyan format)
                </label>
                <input
                  id="phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0712 345 678 or +254712345678"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            <h2 className="text-base font-semibold text-white pb-2 border-b border-zinc-800">
              Discreet Delivery Across Kenya
            </h2>
            <div>
              <label htmlFor="zone" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Delivery Area
              </label>
              <select
                id="zone"
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-sm text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
              >
                {enabledZones.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name} — {formatKes(zone.feeKes)} ({zone.eta})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="address" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Delivery Address / Landmark
              </label>
              <textarea
                id="address"
                required
                rows={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Building / Office, Estate, Road, or Courier pickup branch"
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
              />
            </div>

            <div>
              <label htmlFor="notes" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Delivery Notes (Optional)
              </label>
              <input
                id="notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Reception drop-off, preferred window, or gift note"
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
              />
            </div>
          </div>
        </div>

        {/* Order Summary */}
        <div className="lg:col-span-5 bg-obsidian-900 border border-zinc-800 rounded-xl p-6 space-y-5 lg:sticky lg:top-28">
          <h2 className="text-base font-semibold text-white">Order Summary</h2>

          <ul className="divide-y divide-zinc-800 text-sm max-h-64 overflow-y-auto pr-1">
            {items.map(({ cartKey, product, quantity, variantLabel, unitPriceKes }) => {
              const unitPrice = unitPriceKes ?? product.priceKes;
              return (
                <li key={cartKey} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-white truncate">{product.title}</p>
                    <p className="text-xs text-zinc-400">
                      {variantLabel ? `${variantLabel} · ` : ''}Qty {quantity} · {formatKes(unitPrice)}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-gold-300 shrink-0">
                    {formatKes(unitPrice * quantity)}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="pt-3 border-t border-zinc-800 space-y-2.5 text-sm">
            <div className="flex justify-between text-zinc-400">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums text-white">{formatKes(subtotal)}</span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Delivery ({selectedZone?.name})</span>
              <span className="font-mono tabular-nums text-white">{formatKes(deliveryFee)}</span>
            </div>
            <div className="pt-3 border-t border-zinc-800 flex justify-between text-base font-semibold text-white">
              <span>Total Due</span>
              <span className="font-mono tabular-nums text-gold-300">{formatKes(totalKes)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 px-4 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              {submitting
                ? 'Connecting to Pesapal...'
                : 'Pay Securely with M-Pesa / Visa (Pesapal)'}
            </span>
          </button>

          <PaymentBadges compact />
          {isPesapalReady ? (
            <p className="flex items-start gap-2 text-[11px] text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-3 py-2 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <span className="font-semibold text-emerald-300">
                  Pesapal {gatewayStatus?.mode === 'LIVE' ? 'Live' : 'Sandbox'} ready:
                </span>{' '}
                Totals are verified on our server before redirecting you to Pesapal’s encrypted hosted checkout for M-Pesa, Visa, or Mastercard.
              </span>
            </p>
          ) : (
            <p className="text-[11px] text-gold-200 bg-gold-500/10 border border-gold-500/30 rounded-md px-3 py-2 leading-relaxed">
              <span className="font-semibold text-gold-300">Pesapal setup pending:</span> Online M-Pesa/card processing activates automatically once credentials and IPN ID are set in Secrets. Submitting saves your order as Pending, or use <span className="font-medium text-white">Checkout via WhatsApp</span> from your bag.
            </p>
          )}
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            We never store card numbers or M-Pesa PINs. All payments are processed directly by Pesapal.
          </p>
        </div>
      </form>
    </main>
  );
}
