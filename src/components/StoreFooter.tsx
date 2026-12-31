import React, { useEffect, useState } from 'react';
import { MessageCircle, Phone, MapPin, Globe } from 'lucide-react';
import { getWhatsAppHref } from '../lib/format';
import { openPrivacyPreferences } from '../lib/privacy';
import { DEFAULT_SOCIAL_LINKS } from '../lib/seedData';
import type { SocialLinks, StorefrontSettings } from '../lib/types';
import { LengthLaceGuideModal } from './LengthLaceGuideModal';
import { PaymentBadges } from './PaymentBadges';
import { PWAInstallButton } from './PWAInstallButton';

const SOCIAL_PLATFORMS: Array<{
  key: keyof SocialLinks;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    key: 'tiktok',
    label: 'TikTok',
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.34 0 .66.06.96.16V8.99a6.34 6.34 0 0 0-.96-.08A6.34 6.34 0 0 0 3.15 15.25 6.34 6.34 0 0 0 9.49 21.6a6.34 6.34 0 0 0 6.34-6.34V8.69a8.26 8.26 0 0 0 4.76 1.52V6.76a4.8 4.8 0 0 1-1-.07Z" />
      </svg>
    ),
  },
  {
    key: 'instagram',
    label: 'Instagram',
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" />
      </svg>
    ),
  },
  {
    key: 'linkedin',
    label: 'LinkedIn',
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
        <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5C4.14 3.5 3.25 4.39 3.25 5.5C3.25 6.6 4.14 7.5 5.25 7.5C6.35 7.5 7.25 6.6 7.25 5.5C7.25 4.39 6.35 3.5 5.25 3.5ZM20.44 13.02C20.44 9.88 18.76 8.22 16.16 8.22C14.37 8.22 13.48 9.2 13.01 9.95V8.5H9.65C9.7 9.48 9.65 19.5 9.65 19.5H13.01V13.36C13.01 13.02 13.04 12.69 13.14 12.45C13.41 11.78 14.03 11.09 15.07 11.09C16.41 11.09 17.06 12.11 17.06 13.6V19.5H20.44V13.02Z" />
      </svg>
    ),
  },
  {
    key: 'facebook',
    label: 'Facebook',
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
        <path d="M13.5 21.5V13.1H16.3L16.72 9.85H13.5V7.78C13.5 6.84 13.76 6.2 15.11 6.2H16.83V3.29C16.53 3.25 15.51 3.16 14.32 3.16C11.84 3.16 10.14 4.67 10.14 7.46V9.85H7.32V13.1H10.14V21.5H13.5Z" />
      </svg>
    ),
  },
];

function getSafeSocialHref(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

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
    <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-obsidian-900 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-3 gap-10">
        <div>
          <p className="font-display text-2xl text-zinc-900 dark:text-white mb-3">
            Haiba<span className="text-gold-400">Hair</span>
          </p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xs">
            Midrange 100% human hair units, virgin bundles, and invisible HD closures tailored for career women, public figures, and discerning buyers across Kenya.
          </p>
          <div className="mt-5 space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-gold-400 shrink-0" />
              <span>{settings.storeLocation}</span>
            </div>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-gold-400 shrink-0" />
              <span>haibahair.co.ke</span>
            </div>
          </div>
          {(() => {
            const links = settings.socialLinks ?? DEFAULT_SOCIAL_LINKS;
            const visible = SOCIAL_PLATFORMS.map((platform) => ({
              ...platform,
              href: getSafeSocialHref(links[platform.key] || ''),
            })).filter((entry): entry is typeof entry & { href: string } => Boolean(entry.href));
            if (visible.length === 0) return null;
            return (
              <div className="mt-5 flex items-center gap-2.5" aria-label="Social media links">
                {visible.map((item) => (
                  <a
                    key={item.key}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Follow HaibaHair on ${item.label}`}
                    title={item.label}
                    className="w-10 h-10 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-700 dark:text-zinc-300 inline-flex items-center justify-center hover:border-gold-500/60 hover:text-gold-300 transition-colors"
                  >
                    {item.icon}
                  </a>
                ))}
              </div>
            );
          })()}
        </div>

        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white mb-3">Private Concierge &amp; Policies</h3>
          <div className="space-y-2.5 text-sm text-zinc-700 dark:text-zinc-300">
            <a
              href={getWhatsAppHref(
                settings.whatsappPhone,
                'Hello HaibaHair, I would like advice on selecting a human hair unit.',
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 hover:text-gold-300 transition-colors"
            >
              <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-[#4ade80] shrink-0" />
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
            <div className="pt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs">
              {policyLinks.map((link) => (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => onNavigate(link.path)}
                  className="py-1 text-zinc-600 dark:text-zinc-400 hover:text-gold-300 transition-colors cursor-pointer"
                >
                  {link.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="py-1 text-zinc-600 dark:text-zinc-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                Length &amp; Lace Guide
              </button>
              <button
                type="button"
                onClick={() => openPrivacyPreferences()}
                className="py-1 text-zinc-600 dark:text-zinc-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                Privacy Preferences
              </button>
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white mb-3">Payment Options</h3>
          <PaymentBadges />
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-3 leading-relaxed">
            {onlinePaymentsLive
              ? 'Direct WhatsApp ordering and instant M-Pesa, Visa, and Mastercard checkout via Pesapal are both active.'
              : onlinePaymentsLive === false
              ? 'Direct WhatsApp ordering is active now. Online M-Pesa, Visa, and Mastercard checkout via Pesapal is currently awaiting activation.'
              : 'Direct WhatsApp ordering is active now. M-Pesa, Visa, and Mastercard checkout is powered by Pesapal.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <PWAInstallButton compact />
          </div>
        </div>
      </div>
      <div className="border-t border-zinc-200/80 dark:border-zinc-800/80 py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-zinc-500">
          <span>© {new Date().getFullYear()} HaibaHair · haibahair.co.ke. All prices in Kenyan Shillings (KES).</span>
          <span>Mombasa same-day dispatch · Nationwide Kenya courier</span>
        </div>
      </div>
      <LengthLaceGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </footer>
  );
}
