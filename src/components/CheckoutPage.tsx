import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, AlertCircle, Lock, RefreshCw, ShieldCheck, Tag, X } from 'lucide-react';
import { validatePromoCodeApi } from '../lib/adminApi';
import { formatUserError } from '../lib/errors';
import { auth } from '../lib/firebase';
import { formatKes, isValidKenyanPhone, normalizeKenyanPhone } from '../lib/format';
import { extractRequestId, fetchWithTimeoutAndRetry } from '../lib/http';
import { createOrder } from '../lib/storeService';
import type {
  CartItem,
  CheckoutItemIssue,
  Order,
  PesapalConfigStatus,
  StorefrontSettings,
} from '../lib/types';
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
  onApplyCartRecovery?: (issues: CheckoutItemIssue[]) => void;
}

export function CheckoutPage({
  items,
  settings,
  onBackToCart,
  onOrderCreated,
  onClearCart,
  onApplyCartRecovery,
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [cartIssues, setCartIssues] = useState<CheckoutItemIssue[]>([]);
  const [savedPendingOrder, setSavedPendingOrder] = useState<{ reference: string; message: string } | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<PesapalConfigStatus | null>(null);
  const [promoInput, setPromoInput] = useState(() => {
    try {
      return sessionStorage.getItem('haibahair_promo_code') || '';
    } catch {
      return '';
    }
  });
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discountKes: number } | null>(null);
  const [promoMsg, setPromoMsg] = useState('');
  const [checkingPromo, setCheckingPromo] = useState(false);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const fieldRing = (key: string) =>
    fieldErrors[key]
      ? 'border-rose-500/70 focus:ring-rose-500/35 focus:border-rose-400'
      : 'border-zinc-700 focus:ring-gold-500/35 focus:border-gold-500';

  const renderFieldError = (key: string) =>
    fieldErrors[key] ? (
      <p role="alert" className="mt-1 text-xs text-rose-300 leading-snug">
        {fieldErrors[key]}
      </p>
    ) : null;

  useEffect(() => {
    let active = true;
    fetchWithTimeoutAndRetry(
      '/api/pesapal/config',
      { cache: 'no-store' },
      { timeoutMs: 8_000, retries: 1 },
    )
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
  const discountKes = appliedPromo ? Math.min(subtotal, appliedPromo.discountKes) : 0;
  const deliveryFee = selectedZone?.feeKes ?? 0;
  const totalKes = Math.max(0, subtotal - discountKes) + deliveryFee;

  useEffect(() => {
    const savedCode = promoInput.trim().toUpperCase();
    if (!savedCode || subtotal <= 0) return;
    if (appliedPromo && appliedPromo.code !== savedCode) return;
    let active = true;
    validatePromoCodeApi(savedCode, subtotal)
      .then((res) => {
        if (!active) return;
        if (res.valid) {
          setAppliedPromo({ code: res.code, discountKes: res.discountKes });
          setPromoMsg(`Code ${res.code} applied (-${formatKes(res.discountKes)}).`);
        } else {
          setAppliedPromo(null);
        }
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, [subtotal]);

  const handleApplyPromo = async () => {
    const clean = promoInput.trim().toUpperCase();
    if (!clean) return;
    setCheckingPromo(true);
    setPromoMsg('');
    try {
      const res = await validatePromoCodeApi(clean, subtotal);
      if (res.valid) {
        setAppliedPromo({ code: res.code, discountKes: res.discountKes });
        setPromoMsg(`Code ${res.code} applied (-${formatKes(res.discountKes)}).`);
        try {
          sessionStorage.setItem('haibahair_promo_code', res.code);
        } catch {
          // ignore
        }
      } else {
        setAppliedPromo(null);
        setPromoMsg(res.message || 'Promo code could not be applied.');
      }
    } finally {
      setCheckingPromo(false);
    }
  };

  const handleClearPromo = () => {
    setAppliedPromo(null);
    setPromoInput('');
    setPromoMsg('');
    try {
      sessionStorage.removeItem('haibahair_promo_code');
    } catch {
      // ignore
    }
  };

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
    setFieldErrors({});
    setCartIssues([]);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const normalizedPhone = normalizeKenyanPhone(phone);
    const trimmedAddress = address.trim();

    const nextErrors: Record<string, string> = {};
    if (trimmedName.length < 2) {
      nextErrors.customerName = 'Please enter your full name.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.customerEmail = 'Please enter a valid email address for your receipt.';
    }
    if (!isValidKenyanPhone(normalizedPhone)) {
      nextErrors.customerPhone =
        'Enter a valid Kenyan phone number (for example 0712345678, 0112345678, or +254712345678).';
    }
    if (!selectedZone) {
      nextErrors.deliveryZoneId = 'Please select a delivery zone.';
    }
    if (trimmedAddress.length < 5) {
      nextErrors.deliveryAddress = 'Please enter your delivery building, estate, or landmark.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setErrorMsg(Object.values(nextErrors)[0]);
      return;
    }

    setSubmitting(true);
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const randomSuffix = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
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
      discountKes,
      promoCode: appliedPromo?.code || '',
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
      const resp = await fetchWithTimeoutAndRetry(
        '/api/pesapal/checkout',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchantReference,
            deliveryZoneId: selectedZone.id,
            promoCode: appliedPromo?.code || undefined,
            items: order.items.map((item) => ({
              productId: item.productId,
              sku: item.sku,
              quantity: item.quantity,
              expectedUnitPriceKes: item.unitPriceKes,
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
        },
        {
          timeoutMs: 20_000,
          retries: 0,
          fallbackMessage: 'Checkout timed out while reaching our server. Please check your connection before retrying.',
        },
      );

      const data = (await resp.json().catch(() => ({}))) as {
        redirectUrl?: string;
        orderTrackingId?: string;
        amountKes?: number;
        subtotalKes?: number;
        discountKes?: number;
        promoCode?: string;
        deliveryFeeKes?: number;
        error?: string;
        message?: string;
        requestId?: string;
        productId?: string;
        issues?: CheckoutItemIssue[];
        fieldErrors?: Record<string, string>;
      };
      const requestId = extractRequestId(resp, data);

      if (!resp.ok || !data.redirectUrl) {
        if (resp.status >= 400 && resp.status < 500) {
          if (Array.isArray(data.issues) && data.issues.length > 0) {
            setCartIssues(data.issues);
          } else if (data.productId) {
            const fallbackReason =
              data.error === 'INSUFFICIENT_STOCK'
                ? 'INSUFFICIENT_STOCK'
                : data.error === 'PRICE_CHANGED'
                ? 'PRICE_CHANGED'
                : 'UNAVAILABLE';
            setCartIssues([{ productId: data.productId, reason: fallbackReason }]);
          }
          if (data.fieldErrors && typeof data.fieldErrors === 'object') {
            const mapped: Record<string, string> = {};
            const keyMap: Record<string, string> = {
              'customer.fullName': 'customerName',
              'customer.email': 'customerEmail',
              'customer.phone': 'customerPhone',
              'customer.address': 'deliveryAddress',
              deliveryZoneId: 'deliveryZoneId',
            };
            for (const [k, v] of Object.entries(data.fieldErrors)) {
              const target = keyMap[k] || k;
              if (typeof v === 'string' && v.trim()) {
                mapped[target] = v;
              }
            }
            if (Object.keys(mapped).length > 0) {
              setFieldErrors(mapped);
            }
          }
          setErrorMsg(
            data.message || 'Please review your order details and try again.',
          );
          setSubmitting(false);
          return;
        }
        await createOrder(order, selectedZone.eta);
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
        const refSuffix = requestId && resp.status >= 500 ? ` (Ref: ${requestId})` : '';
        setSavedPendingOrder({
          reference: merchantReference,
          message:
            (data.message ||
              'Your HaibaHair order is saved as Pending, waiting for Pesapal API credentials to be configured.') +
            refSuffix,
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
      const serverDiscount =
        typeof data.discountKes === 'number' &&
        Number.isFinite(data.discountKes) &&
        data.discountKes >= 0
          ? Math.min(serverSubtotal, Math.round(data.discountKes))
          : Math.round(order.discountKes);
      const serverPromo =
        typeof data.promoCode === 'string' && data.promoCode.trim()
          ? data.promoCode.trim().toUpperCase()
          : serverDiscount > 0
          ? order.promoCode
          : '';
      const serverDeliveryFee =
        typeof data.deliveryFeeKes === 'number' &&
        Number.isFinite(data.deliveryFeeKes) &&
        data.deliveryFeeKes >= 0
          ? Math.round(data.deliveryFeeKes)
          : Math.round(order.deliveryFeeKes);
      const serverTotal = Math.max(0, serverSubtotal - serverDiscount) + serverDeliveryFee;

      const persistedOrder: Order = {
        ...order,
        orderTrackingId: safeTrackingId,
        subtotalKes: serverSubtotal,
        discountKes: serverDiscount,
        promoCode: serverPromo,
        deliveryFeeKes: serverDeliveryFee,
        totalKes: serverTotal,
        pesapalDescription: safeTrackingId
          ? 'Redirected to Pesapal hosted checkout'
          : order.pesapalDescription,
      };

      await createOrder(persistedOrder, selectedZone.eta);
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
        formatUserError(err, 'Could not submit your order right now. Please try again.'),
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

      <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-7 space-y-6">
          {errorMsg && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-rose-500/15 border border-rose-500/35 text-sm text-rose-200 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
              {cartIssues.length > 0 && onApplyCartRecovery && (
                <div className="flex flex-wrap items-center gap-2.5 pl-6">
                  <button
                    type="button"
                    onClick={() => {
                      onApplyCartRecovery(cartIssues);
                      setCartIssues([]);
                      setErrorMsg('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold-500 text-obsidian-950 text-xs font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Update bag &amp; continue</span>
                  </button>
                  <button
                    type="button"
                    onClick={onBackToCart}
                    className="px-3 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-200 hover:border-gold-500 cursor-pointer"
                  >
                    Review Bag
                  </button>
                </div>
              )}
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
                aria-invalid={Boolean(fieldErrors.customerName)}
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  clearFieldError('customerName');
                }}
                placeholder="Amina Hassan"
                className={`w-full px-3.5 py-2.5 rounded-lg border bg-obsidian-900 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 ${fieldRing('customerName')}`}
              />
              {renderFieldError('customerName')}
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
                  aria-invalid={Boolean(fieldErrors.customerEmail)}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError('customerEmail');
                  }}
                  placeholder="amina@haibahair.co.ke"
                  className={`w-full px-3.5 py-2.5 rounded-lg border bg-obsidian-900 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 ${fieldRing('customerEmail')}`}
                />
                {renderFieldError('customerEmail')}
              </div>
              <div>
                <label htmlFor="phone" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Phone Number (M-Pesa / Kenyan format)
                </label>
                <input
                  id="phone"
                  type="tel"
                  required
                  aria-invalid={Boolean(fieldErrors.customerPhone)}
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearFieldError('customerPhone');
                  }}
                  placeholder="0712 345 678 or +254712345678"
                  className={`w-full px-3.5 py-2.5 rounded-lg border bg-obsidian-900 text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 ${fieldRing('customerPhone')}`}
                />
                {renderFieldError('customerPhone')}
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
                aria-invalid={Boolean(fieldErrors.deliveryZoneId)}
                value={zoneId}
                onChange={(e) => {
                  setZoneId(e.target.value);
                  clearFieldError('deliveryZoneId');
                }}
                className={`w-full px-3.5 py-2.5 rounded-lg border bg-obsidian-900 text-sm text-white focus:outline-none focus:ring-2 ${fieldRing('deliveryZoneId')}`}
              >
                {enabledZones.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name} — {formatKes(zone.feeKes)} ({zone.eta})
                  </option>
                ))}
              </select>
              {renderFieldError('deliveryZoneId')}
            </div>

            <div>
              <label htmlFor="address" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Delivery Address / Landmark
              </label>
              <textarea
                id="address"
                required
                rows={3}
                aria-invalid={Boolean(fieldErrors.deliveryAddress)}
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  clearFieldError('deliveryAddress');
                }}
                placeholder="Building / Office, Estate, Road, or Courier pickup branch"
                className={`w-full px-3.5 py-2.5 rounded-lg border bg-obsidian-900 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 ${fieldRing('deliveryAddress')}`}
              />
              {renderFieldError('deliveryAddress')}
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
            {items.map(({ cartKey, product, quantity, variantLabel, unitPriceKes, sku }) => {
              const unitPrice = unitPriceKes ?? product.priceKes;
              const matchedIssue = cartIssues.find(
                (issue) =>
                  issue.productId === product.id &&
                  (!issue.sku || !sku || issue.sku === sku),
              );
              const issueLabel = matchedIssue
                ? matchedIssue.reason === 'PRICE_CHANGED'
                  ? `Price updated: ${formatKes(matchedIssue.expectedPriceKes ?? unitPrice)} → ${formatKes(matchedIssue.currentPriceKes ?? unitPrice)}`
                  : matchedIssue.reason === 'INSUFFICIENT_STOCK'
                  ? `Only ${matchedIssue.availableStock ?? 0} left in stock`
                  : matchedIssue.reason === 'OUT_OF_STOCK'
                  ? 'Out of stock — will be removed'
                  : matchedIssue.reason === 'INVALID_VARIANT'
                  ? 'Selected option unavailable — will be removed'
                  : 'No longer available — will be removed'
                : null;
              const isPriceOnly = matchedIssue?.reason === 'PRICE_CHANGED';
              return (
                <li
                  key={cartKey}
                  className={`py-3 flex items-start justify-between gap-3 ${
                    matchedIssue
                      ? isPriceOnly
                        ? 'px-2.5 -mx-2.5 rounded-lg bg-gold-500/10 border border-gold-500/40'
                        : 'px-2.5 -mx-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40'
                      : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-medium text-white truncate">{product.title}</p>
                    <p className="text-xs text-zinc-400">
                      {variantLabel ? `${variantLabel} · ` : ''}Qty {quantity} · {formatKes(unitPrice)}
                    </p>
                    {issueLabel && (
                      <p
                        className={`mt-1 text-[11px] font-medium ${
                          isPriceOnly ? 'text-gold-300' : 'text-rose-300'
                        }`}
                      >
                        {issueLabel}
                      </p>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-gold-300 shrink-0">
                    {formatKes(unitPrice * quantity)}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="pt-3 border-t border-zinc-800 space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <Tag className="w-3.5 h-3.5 text-gold-400" />
              <span>Promo Code</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleApplyPromo();
                  }
                }}
                placeholder="e.g. HAIBA10"
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-950 text-xs font-mono uppercase text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
              />
              {appliedPromo ? (
                <button
                  type="button"
                  onClick={handleClearPromo}
                  aria-label="Remove promo code"
                  className="px-3 py-2 rounded-lg border border-zinc-700 text-xs text-zinc-300 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={checkingPromo || !promoInput.trim()}
                  onClick={() => void handleApplyPromo()}
                  className="px-3.5 py-2 rounded-lg border border-gold-500/50 bg-gold-500/10 text-xs font-semibold text-gold-300 hover:bg-gold-500/20 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  {checkingPromo ? '...' : 'Apply'}
                </button>
              )}
            </div>
            {promoMsg && (
              <p className={`text-[11px] ${appliedPromo ? 'text-emerald-300' : 'text-rose-300'}`}>
                {promoMsg}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-zinc-800 space-y-2.5 text-sm">
            <div className="flex justify-between text-zinc-400">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums text-white">{formatKes(subtotal)}</span>
            </div>
            {discountKes > 0 && (
              <div className="flex justify-between text-emerald-300">
                <span>Discount ({appliedPromo?.code})</span>
                <span className="font-mono tabular-nums">-{formatKes(discountKes)}</span>
              </div>
            )}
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
