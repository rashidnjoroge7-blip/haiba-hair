import { useEffect, useState } from 'react';
import { MessageCircle, Phone, MapPin, Globe } from 'lucide-react';
import { getWhatsAppHref } from '../lib/format';
import { openPrivacyPreferences } from '../lib/privacy';
import type { StorefrontSettings } from '../lib/types';
import { LengthLaceGuideModal } from './LengthLaceGuideModal';
import { PaymentBadges } from './PaymentBadges';
import { PWAInstallButton } from './PWAInstallButton';

interface StoreFooterProps {
  settings: StorefrontSettings;
  onNavigate: (path: string) => void;
}

export function StoreFooter({ settings, onNavigate }: StoreFooterProps) {
  const [onlinePaymentsLive, setOnlinePaymentsLive] = useState<boolean | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/pesapal/config', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { mode?: string; ready?: boolean } | null) => {
        if (!active || !data) return;
        setOnlinePaymentsLive(Boolean(data.ready && data.mode === 'LIVE'));
      })
      .catch(() => {
        // Keep neutral copy if status endpoint is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const policyLinks = [
    { label: 'Track Order', path: '/track' },
    { label: 'Shipping & Delivery', path: '/shipping' },
    { label: 'Returns & Exchanges', path: '/returns' },
    { label: 'Privacy Policy', path: '/privacy' },
    { label: 'Terms of Service', path: '/terms' },
  ];

  return (
    <footer className="border-t border-zinc-800 bg-obsidian-900 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-3 gap-10">
        <div>
          <p className="font-display text-2xl text-white mb-3">
            Haiba<span className="text-gold-400">Hair</span>
          </p>
          <p className="text-sm text-zinc-400 leading-relaxed max-w-xs">
            Midrange 100% human hair units, virgin bundles, and invisible HD closures tailored for career women, public figures, and discerning buyers across Kenya.
          </p>
          <div className="mt-5 space-y-2 text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-gold-400 shrink-0" />
              <span>{settings.storeLocation}</span>
            </div>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-gold-400 shrink-0" />
              <span>haibahair.co.ke</span>
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Private Concierge &amp; Policies</h3>
          <div className="space-y-2.5 text-sm text-zinc-300">
            <a
              href={getWhatsAppHref(
                settings.whatsappPhone,
                'Hello HaibaHair, I would like advice on selecting a human hair unit.',
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 hover:text-gold-300 transition-colors"
            >
              <MessageCircle className="w-4 h-4 text-[#4ade80] shrink-0" />
              <span>WhatsApp: {settings.whatsappPhone}</span>
            </a>
            <a
              href={`tel:${settings.supportPhone}`}
              className="flex items-center gap-2 hover:text-gold-300 transition-colors"
            >
              <Phone className="w-4 h-4 text-gold-400 shrink-0" />
              <span>Call: {settings.supportPhone}</span>
            </a>
            <p className="text-xs text-zinc-500 pt-1">
              Mon–Sat, 8:30 AM – 7:00 PM EAT · Discreet luxury packaging on every dispatch
            </p>
            <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
              {policyLinks.map((link) => (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => onNavigate(link.path)}
                  className="text-zinc-400 hover:text-gold-300 transition-colors cursor-pointer"
                >
                  {link.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="text-zinc-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                Length &amp; Lace Guide
              </button>
              <button
                type="button"
                onClick={() => openPrivacyPreferences()}
                className="text-zinc-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                Privacy Preferences
              </button>
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Payment Options</h3>
          <PaymentBadges />
          <p className="text-xs text-zinc-400 mt-3 leading-relaxed">
            {onlinePaymentsLive
              ? 'Direct WhatsApp ordering and instant M-Pesa, Visa, and Mastercard checkout via Pesapal are both active.'
              : onlinePaymentsLive === false
              ? 'Direct WhatsApp ordering is active now. Online M-Pesa, Visa, and Mastercard checkout via Pesapal is currently awaiting activation.'
              : 'Direct WhatsApp ordering is active now. M-Pesa, Visa, and Mastercard checkout is powered by Pesapal.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="text-xs font-medium text-gold-300 hover:text-gold-200 underline underline-offset-4 cursor-pointer"
            >
              Store Admin Portal
            </button>
          </div>
        </div>
      </div>
      <div className="border-t border-zinc-800/80 py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-zinc-500">
          <span>© {new Date().getFullYear()} HaibaHair · haibahair.co.ke. All prices in Kenyan Shillings (KES).</span>
          <span>Mombasa same-day dispatch · Nationwide Kenya courier</span>
        </div>
      </div>
      <LengthLaceGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </footer>
  );
}
