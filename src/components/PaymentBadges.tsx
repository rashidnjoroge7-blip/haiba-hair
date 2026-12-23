import { ShieldCheck } from 'lucide-react';

export function PaymentBadges({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center ${compact ? 'gap-3' : 'gap-4'} text-xs text-zinc-300`}>
      <span className="inline-flex items-center gap-1.5 font-semibold tracking-tight text-[#4ade80]">
        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <rect x="2" y="1" width="12" height="14" rx="2.5" fill="currentColor" fillOpacity="0.18" />
          <rect x="5" y="4" width="6" height="6" rx="1" fill="currentColor" />
          <circle cx="8" cy="12.5" r="1" fill="currentColor" />
        </svg>
        M-Pesa
      </span>
      <span className="text-zinc-600" aria-hidden="true">·</span>
      <span className="font-bold tracking-wider text-white">VISA</span>
      <span className="text-zinc-600" aria-hidden="true">·</span>
      <span className="inline-flex items-center gap-1 font-semibold text-white">
        <svg className="w-5 h-3.5 shrink-0" viewBox="0 0 24 16" aria-hidden="true">
          <circle cx="9" cy="8" r="6" fill="#EB001B" fillOpacity="0.92" />
          <circle cx="15" cy="8" r="6" fill="#F79E1B" fillOpacity="0.92" />
        </svg>
        Mastercard
      </span>
      <span className="text-zinc-600" aria-hidden="true">·</span>
      <span className="inline-flex items-center gap-1 font-medium text-gold-300">
        <ShieldCheck className="w-3.5 h-3.5 text-gold-400 shrink-0" />
        Pesapal (Pending)
      </span>
    </div>
  );
}
