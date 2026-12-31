export function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
}) {
  const styles: Record<typeof tone, string> = {
    success: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    warning: 'bg-gold-500/15 text-gold-300 border-gold-500/35',
    danger: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    info: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    neutral: 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap shrink-0 ${styles[tone]}`}
    >
      {label}
    </span>
  );
}

export function getPaymentTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  const s = status.toUpperCase();
  if (s === 'COMPLETED' || s === 'PAID') return 'success';
  if (s === 'PENDING') return 'warning';
  if (s === 'FAILED' || s === 'REVERSED') return 'danger';
  return 'neutral';
}

export function getFulfillmentTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'Delivered') return 'success';
  if (status === 'Dispatched') return 'info';
  if (status === 'Packed') return 'neutral';
  if (status === 'Cancelled') return 'danger';
  return 'warning';
}
