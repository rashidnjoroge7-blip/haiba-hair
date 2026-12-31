import { ShieldCheck } from 'lucide-react';

export function PaymentBadges({
  compact = false,
  onDark = false,
}: {
  compact?: boolean;
  onDark?: boolean;
}) {
  const mpesaClass = onDark ? 'text-[#4ade80]' : 'text-emerald-700 dark:text-[#4ade80]';
  const strongClass = onDark ? 'text-white' : 'text-zinc-900 dark:text-white';
  const mutedDot = onDark ? 'text-zinc-400' : 'text-zinc-400 dark:text-zinc-600';
  const goldText = onDark ? 'text-[#E0C376]' : 'text-gold-300';
  const goldIcon = onDark ? 'text-[#D5B259]' : 'text-gold-400';

  return (
    <div
      className={`flex flex-wrap items-center ${compact ? 'gap-3' : 'gap-4'} text-xs ${
        onDark ? 'text-zinc-200' : 'text-zinc-700 dark:text-zinc-300'
      }`}
    >
      <span className={`inline-flex items-center gap-1.5 font-semibold tracking-tight ${mpesaClass}`}>
        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <rect x="2" y="1" width="12" height="14" rx="2.5" fill="currentColor" fillOpacity="0.18" />
          <rect x="5" y="4" width="6" height="6" rx="1" fill="currentColor" />
          <circle cx="8" cy="12.5" r="1" fill="currentColor" />
        </svg>
        M-Pesa
      </span>
      <span className={mutedDot} aria-hidden="true">·</span>
      <span className={`font-bold tracking-wider ${strongClass}`}>VISA</span>
      <span className={mutedDot} aria-hidden="true">·</span>
      <span className={`inline-flex items-center gap-1 font-semibold ${strongClass}`}>
        <svg className="w-5 h-3.5 shrink-0" viewBox="0 0 24 16" aria-hidden="true">
          <circle cx="9" cy="8" r="6" fill="#EB001B" fillOpacity="0.92" />
          <circle cx="15" cy="8" r="6" fill="#F79E1B" fillOpacity="0.92" />
        </svg>
        Mastercard
      </span>
      <span className={mutedDot} aria-hidden="true">·</span>
      <span className={`inline-flex items-center gap-1 font-medium ${goldText}`}>
        <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${goldIcon}`} />
        Pesapal (Pending)
      </span>
    </div>
  );
}
