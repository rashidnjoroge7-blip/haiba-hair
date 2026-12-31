import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Copy, ExternalLink, MessageCircle, X } from 'lucide-react';
import {
  getMombasaDispatchEta,
  loadCheckoutPrefs,
  saveCheckoutPrefs,
} from '../lib/checkoutPrefs';
import {
  buildWhatsAppOrderMessage,
  formatKes,
  getWhatsAppHref,
  type WhatsAppOrderItem,
} from '../lib/format';
import type { StorefrontSettings } from '../lib/types';

interface WhatsAppCheckoutPanelProps {
  items: WhatsAppOrderItem[];
  settings: StorefrontSettings;
  disabled?: boolean;
  compact?: boolean;
  buttonLabel?: string;
  promoCode?: string;
  discountKes?: number;
  preferredZoneId?: string;
}

export function WhatsAppCheckoutPanel({
  items,
  settings,
  disabled = false,
  compact = false,
  buttonLabel = 'Checkout via WhatsApp',
  promoCode = '',
  discountKes = 0,
  preferredZoneId,
}: WhatsAppCheckoutPanelProps) {
  const enabledZones = useMemo(
    () => settings.deliveryZones.filter((z) => z.enabled),
    [settings.deliveryZones],
  );
  const etaInfo = useMemo(() => getMombasaDispatchEta(), []);

  const [open, setOpen] = useState(false);
  const [customerName, setCustomerName] = useState(() => loadCheckoutPrefs().fullName || '');
  const [zoneId, setZoneId] = useState(() => {
    const savedZone = loadCheckoutPrefs().deliveryZoneId;
    if (savedZone && enabledZones.some((z) => z.id === savedZone)) return savedZone;
    return enabledZones[0]?.id || '';
  });
  const [deliveryAddress, setDeliveryAddress] = useState(
    () => loadCheckoutPrefs().deliveryAddress || '',
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (preferredZoneId && enabledZones.some((z) => z.id === preferredZoneId)) {
      setZoneId(preferredZoneId);
    }
  }, [preferredZoneId, enabledZones]);

  useEffect(() => {
    if (!open) return;
    const prefs = loadCheckoutPrefs();
    if (prefs.fullName !== undefined) setCustomerName((curr) => curr || prefs.fullName || '');
    if (prefs.deliveryAddress !== undefined) {
      setDeliveryAddress((curr) => curr || prefs.deliveryAddress || '');
    }
    if (!preferredZoneId && prefs.deliveryZoneId && enabledZones.some((z) => z.id === prefs.deliveryZoneId)) {
      setZoneId(prefs.deliveryZoneId);
    }
  }, [open, preferredZoneId, enabledZones]);

  useEffect(() => {
    if (!enabledZones.some((z) => z.id === zoneId) && enabledZones[0]?.id) {
      setZoneId(enabledZones[0].id);
    }
  }, [enabledZones, zoneId]);

  const selectedZone = enabledZones.find((z) => z.id === zoneId) || enabledZones[0];
  const subtotalKes = items.reduce((sum, item) => sum + item.unitPriceKes * item.quantity, 0);
  const safeDiscountKes = Math.min(subtotalKes, Math.max(0, Math.round(discountKes || 0)));
  const deliveryFeeKes = selectedZone?.feeKes ?? 0;
  const totalKes = Math.max(0, subtotalKes - safeDiscountKes) + deliveryFeeKes;

  const formattedMessage = useMemo(
    () =>
      buildWhatsAppOrderMessage({
        items,
        deliveryZoneName: selectedZone?.name,
        deliveryFeeKes,
        deliveryAddress,
        customerName,
        discountKes: safeDiscountKes,
        promoCode,
      }),
    [items, selectedZone?.name, deliveryFeeKes, deliveryAddress, customerName, safeDiscountKes, promoCode],
  );

  const supportPhone = settings.whatsappPhone || settings.supportPhone;
  const whatsappHref = getWhatsAppHref(supportPhone, formattedMessage);
  const hasAddress = deliveryAddress.trim().length >= 5;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled || items.length === 0}
        onClick={() => setOpen(true)}
        className={`w-full inline-flex items-center justify-center gap-2 rounded-lg border border-gold-500/40 bg-obsidian-900 text-gold-200 font-medium hover:bg-gold-500/10 hover:border-gold-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
          compact ? 'py-2.5 px-3 text-xs' : 'py-3 px-4 text-sm'
        }`}
      >
        <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-[#4ade80] shrink-0" />
        <span>{buttonLabel}</span>
      </button>
    );
  }

  return (
    <div
      className={`rounded-xl border border-gold-500/35 bg-obsidian-900 p-4 space-y-3.5 text-left ${
        compact ? 'max-h-[42vh] overflow-y-auto' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-[#4ade80] shrink-0" />
          <div>
            <p className="text-xs font-semibold text-zinc-900 dark:text-white">Order via WhatsApp</p>
            <p className="text-[11px] text-gold-300 font-mono">{supportPhone}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close WhatsApp checkout"
          className="p-1 rounded text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="flex items-center gap-1.5 text-[11px] text-gold-200/90 bg-gold-500/10 border border-gold-500/25 rounded-md px-2.5 py-1.5">
        <Clock className="w-3.5 h-3.5 text-gold-400 shrink-0" />
        <span>{etaInfo.label}</span>
      </p>

      <div className="space-y-2.5">
        <div>
          <label className="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Your Name (optional)
          </label>
          <input
            type="text"
            autoComplete="name"
            value={customerName}
            onChange={(e) => {
              setCustomerName(e.target.value);
              saveCheckoutPrefs({ fullName: e.target.value });
            }}
            placeholder="e.g. Amina Hassan"
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
          />
        </div>

        {enabledZones.length > 0 && (
          <div>
            <label className="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Delivery Area
            </label>
            <select
              value={selectedZone?.id || ''}
              onChange={(e) => {
                setZoneId(e.target.value);
                saveCheckoutPrefs({ deliveryZoneId: e.target.value });
              }}
              className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
            >
              {enabledZones.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.name} — {formatKes(zone.feeKes)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Delivery Address / Landmark
          </label>
          <textarea
            rows={2}
            autoComplete="street-address"
            value={deliveryAddress}
            onChange={(e) => {
              setDeliveryAddress(e.target.value);
              saveCheckoutPrefs({ deliveryAddress: e.target.value });
            }}
            placeholder="Building, estate, street, or courier pickup branch"
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
          />
        </div>
      </div>

      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1 text-xs">
        {safeDiscountKes > 0 && (
          <div className="flex items-baseline justify-between text-emerald-700 dark:text-emerald-300">
            <span>Promo{promoCode ? ` (${promoCode})` : ''}</span>
            <span className="font-mono tabular-nums">-{formatKes(safeDiscountKes)}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between">
          <span className="text-zinc-600 dark:text-zinc-400">
            Total ({items.reduce((s, i) => s + i.quantity, 0)} item
            {items.reduce((s, i) => s + i.quantity, 0) === 1 ? '' : 's'} + delivery)
          </span>
          <span className="font-mono tabular-nums font-semibold text-gold-300">
            {formatKes(totalKes)}
          </span>
        </div>
      </div>

      <details className="text-[11px] text-zinc-600 dark:text-zinc-400">
        <summary className="cursor-pointer hover:text-zinc-950 dark:hover:text-white font-medium select-none">
          Preview pre-filled message
        </summary>
        <pre className="mt-2 p-2.5 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono whitespace-pre-wrap text-zinc-700 dark:text-zinc-300 max-h-40 overflow-y-auto">
          {formattedMessage}
        </pre>
      </details>

      <div className="flex items-center gap-2">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 transition-colors whitespace-nowrap"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          <span>{hasAddress ? 'Open WhatsApp Order' : 'Send on WhatsApp'}</span>
        </a>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy formatted order message"
          title="Copy order message"
          className="p-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-800 dark:text-zinc-200 hover:border-gold-500 transition-colors cursor-pointer shrink-0"
        >
          {copied ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
        </button>
      </div>

      {!hasAddress && (
        <p className="text-[11px] text-zinc-500">
          Add your delivery address above to include it in the WhatsApp message.
        </p>
      )}
    </div>
  );
}
