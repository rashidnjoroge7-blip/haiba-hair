import { useState } from 'react';
import { Ruler, Scissors, Sparkles, X } from 'lucide-react';

interface LengthLaceGuideModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'length' | 'lace' | 'density';
}

const LENGTH_ROWS = [
  { inches: '10"–12"', placement: 'Chin to jawline', idealFor: 'Sharp executive bobs, warm Mombasa weather, zero neck tangling' },
  { inches: '14"–16"', placement: 'Collarbone to upper shoulder', idealFor: 'Everyday office wear, polished natural movement' },
  { inches: '18"–20"', placement: 'Mid-chest / brastrap', idealFor: 'Most versatile length; transitions smoothly from desk to evening' },
  { inches: '22"–24"', placement: 'Waist grazing (straight) / mid-back (wavy)', idealFor: 'Statement body wave glamour, weddings & editorial shoots' },
  { inches: '26"+', placement: 'Lower back / hip grazing', idealFor: 'Maximum luxury drama; recommended at 180%–200% density' },
];

const LACE_ROWS = [
  {
    name: '4×4 HD Closure',
    coverage: '4" wide × 4" deep',
    glue: 'Glueless ready',
    styling: 'Natural middle or slight side part, beginner-friendly upkeep',
  },
  {
    name: '5×5 HD Closure',
    coverage: '5" wide × 5" deep',
    glue: 'Glueless ready',
    styling: 'Extra parting depth for effortless throw-on-and-go installs',
  },
  {
    name: '6×6 HD Closure',
    coverage: '6" wide × 6" deep',
    glue: 'Glueless ready',
    styling: 'Near-frontal parting space with minimal maintenance',
  },
  {
    name: '13×4 HD Frontal',
    coverage: 'Ear-to-ear × 4" deep',
    glue: 'Light melt / elastic band',
    styling: 'Deep side parts, half-up styles, slicked-back hairline',
  },
  {
    name: '13×6 HD Frontal',
    coverage: 'Ear-to-ear × 6" deep',
    glue: 'Melt recommended',
    styling: 'Maximum styling freedom with deep C-parts and high ponytails',
  },
];

const DENSITY_ROWS = [
  {
    density: '150%',
    feel: 'Natural & airy',
    bestFor: 'Bobs (10"–14"), everyday lightweight comfort in coastal humidity',
  },
  {
    density: '180%',
    feel: 'Signature salon fullness',
    bestFor: '16"–22" straight & body wave units — our most popular executive density',
  },
  {
    density: '200%+',
    feel: 'Red-carpet volume',
    bestFor: '24"+ lengths and deep wave textures where fuller ends shine',
  },
];

export function LengthLaceGuideModal({
  open,
  onClose,
  initialTab = 'length',
}: LengthLaceGuideModalProps) {
  const [tab, setTab] = useState<'length' | 'lace' | 'density'>(initialTab);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Length, Lace and Density Guide"
    >
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-6 sm:p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4">
          <div>
            <h2 className="font-display text-2xl text-zinc-900 dark:text-white">Length, Lace &amp; Density Guide</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Find your exact fit before checkout. All lengths are measured stretched from root to tip.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="p-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2 mt-5 border-b border-zinc-200 dark:border-zinc-800 pb-3">
          {[
            { id: 'length' as const, label: 'Length Chart', icon: Ruler },
            { id: 'lace' as const, label: 'Lace Types', icon: Scissors },
            { id: 'density' as const, label: 'Density', icon: Sparkles },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-gold-500 text-[#09090B] font-semibold'
                  : 'bg-obsidian-950 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {tab === 'length' && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-4 flex items-center gap-6">
              <div className="w-24 shrink-0 flex flex-col items-center">
                <svg viewBox="0 0 100 180" className="w-20 h-36 text-gold-400" fill="none">
                  <circle cx="50" cy="24" r="14" stroke="#71717A" strokeWidth="1.5" />
                  <path
                    d="M32 48 C32 40 68 40 68 48 L74 105 L66 105 L66 172 L34 172 L34 105 L26 105 Z"
                    stroke="#52525B"
                    strokeWidth="1.5"
                    fill="#18181B"
                  />
                  {[
                    { y: 54, label: '12"' },
                    { y: 74, label: '16"' },
                    { y: 98, label: '20"' },
                    { y: 122, label: '24"' },
                    { y: 146, label: '26"' },
                  ].map((m) => (
                    <g key={m.label}>
                      <line x1="16" y1={m.y} x2="84" y2={m.y} stroke="#C8A24A" strokeWidth="1" strokeDasharray="3 2" />
                      <text x="12" y={m.y + 3} fontSize="8" fill="#D5B259" textAnchor="end" fontFamily="monospace">
                        {m.label}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
              <div className="space-y-2.5 text-xs flex-1">
                {LENGTH_ROWS.map((row) => (
                  <div key={row.inches} className="border-b border-zinc-200/80 dark:border-zinc-800/80 pb-2 last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-gold-300 tabular-nums">{row.inches}</span>
                      <span className="text-zinc-900 dark:text-white font-medium">{row.placement}</span>
                    </div>
                    <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">{row.idealFor}</p>
                  </div>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-zinc-500">
              Tip: Body wave and deep wave textures sit approximately 2 inches shorter visually until brushed or straightened. Size up by 2" if you prefer waist-length fall.
            </p>
          </div>
        )}

        {tab === 'lace' && (
          <div className="mt-5 space-y-2.5">
            {LACE_ROWS.map((row) => (
              <div
                key={row.name}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">{row.name}</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">{row.styling}</p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="font-mono text-[11px] text-gold-300">{row.coverage}</p>
                  <p className="text-[11px] text-zinc-500">{row.glue}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'density' && (
          <div className="mt-5 space-y-3">
            {DENSITY_ROWS.map((row) => (
              <div key={row.density} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-base font-semibold text-gold-300 tabular-nums">
                    {row.density}
                  </span>
                  <span className="text-xs font-medium text-zinc-900 dark:text-white">{row.feel}</span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5">{row.bestFor}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
