import { useEffect, useState } from 'react';

interface ProductMediaProps {
  src: string;
  alt: string;
  visualKey?: string;
  category?: string;
  className?: string;
  onImageError?: (failed: boolean) => void;
}

function LuxuryHairFallbackArt({
  visualKey,
  category,
  title,
}: {
  visualKey: string;
  category: string;
  title: string;
}) {
  const key = visualKey.toLowerCase();

  if (key.includes('closure') || key.includes('lace')) {
    return (
      <div className="w-full h-full bg-[#111114] flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <svg viewBox="0 0 320 240" className="w-full h-full" aria-hidden="true">
          <rect x="0" y="0" width="320" height="240" fill="#111114" />
          <defs>
            <linearGradient id="hhGold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E0C376" />
              <stop offset="100%" stopColor="#9C7A2B" />
            </linearGradient>
          </defs>
          <rect x="92" y="42" width="136" height="124" rx="10" fill="none" stroke="url(#hhGold)" strokeWidth="1.25" strokeOpacity="0.65" />
          <line x1="160" y1="42" x2="160" y2="166" stroke="url(#hhGold)" strokeWidth="1.2" strokeDasharray="3 4" />
          {[62, 82, 102, 122, 142].map((y) => (
            <line key={y} x1="104" y1={y} x2="216" y2={y} stroke="#27272C" strokeWidth="1" />
          ))}
          {[116, 138, 182, 204].map((x) => (
            <line key={x} x1={x} y1="52" x2={x} y2="156" stroke="#27272C" strokeWidth="1" />
          ))}
          <text x="160" y="194" textAnchor="middle" fill="#C8A24A" fontSize="10" fontFamily="JetBrains Mono, monospace" letterSpacing="2">
            5×5 HD LACE
          </text>
        </svg>
        <span className="absolute bottom-3 left-4 text-[11px] font-mono text-zinc-400 tracking-wide">
          {category || 'Closures'} · HaibaHair
        </span>
      </div>
    );
  }

  if (key.includes('serum') || key.includes('care')) {
    return (
      <div className="w-full h-full bg-[#111114] flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <svg viewBox="0 0 320 240" className="w-full h-full" aria-hidden="true">
          <rect x="0" y="0" width="320" height="240" fill="#111114" />
          <rect x="132" y="76" width="56" height="94" rx="8" fill="#19191D" stroke="#C8A24A" strokeWidth="1.2" />
          <rect x="148" y="54" width="24" height="22" rx="3" fill="#09090B" stroke="#C8A24A" strokeWidth="1" />
          <rect x="155" y="38" width="10" height="16" rx="4" fill="#C8A24A" />
          <rect x="140" y="106" width="40" height="36" rx="2" fill="#09090B" stroke="#C8A24A" strokeOpacity="0.45" />
          <text x="160" y="128" textAnchor="middle" fill="#C8A24A" fontSize="11" fontFamily="Fraunces, serif">
            H
          </text>
          <ellipse cx="160" cy="182" rx="58" ry="6" fill="#C8A24A" fillOpacity="0.12" />
        </svg>
        <span className="absolute bottom-3 left-4 text-[11px] font-mono text-zinc-400 tracking-wide">
          {category || 'Hair Care'} · Silk Elixir
        </span>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-[#111114] flex flex-col items-center justify-center p-6 relative overflow-hidden">
      <svg viewBox="0 0 320 240" className="w-full h-full" aria-hidden="true">
        <rect x="0" y="0" width="320" height="240" fill="#111114" />
        <circle cx="160" cy="112" r="46" fill="none" stroke="#C8A24A" strokeWidth="1.25" strokeOpacity="0.55" />
        <text x="160" y="121" textAnchor="middle" fill="#FFFFFF" fontSize="28" fontFamily="Fraunces, serif">
          H
        </text>
      </svg>
      <span className="absolute bottom-3 left-4 text-[11px] font-mono text-zinc-400 tracking-wide truncate max-w-[85%]">
        {category || 'HaibaHair'} · {title}
      </span>
    </div>
  );
}

export function ProductMedia({
  src,
  alt,
  visualKey = '',
  category = '',
  className = '',
  onImageError,
}: ProductMediaProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    onImageError?.(false);
  }, [src, onImageError]);

  if (!src || failed) {
    return (
      <div className={`w-full h-full ${className}`}>
        <LuxuryHairFallbackArt visualKey={visualKey} category={category} title={alt} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={() => onImageError?.(false)}
      onError={() => {
        setFailed(true);
        onImageError?.(true);
      }}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}
