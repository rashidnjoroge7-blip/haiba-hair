import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { ProductMedia } from './ProductMedia';

interface ProductZoomViewerProps {
  images: string[];
  activeIndex: number;
  onSelectIndex: (idx: number) => void;
  alt: string;
  visualKey?: string;
  category?: string;
}

export function ProductZoomViewer({
  images,
  activeIndex,
  onSelectIndex,
  alt,
  visualKey = '',
  category = '',
}: ProductZoomViewerProps) {
  const safeImages = images.length > 0 ? images : [''];
  const currentSrc = safeImages[activeIndex] || safeImages[0] || '';
  const hasImage = Boolean(currentSrc);

  // Desktop hover zoom state
  const [hoverActive, setHoverActive] = useState(false);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });

  // Fullscreen lightbox state
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [lightboxOrigin, setLightboxOrigin] = useState({ x: 50, y: 50 });

  useEffect(() => {
    setZoomLevel(1);
    setLightboxOrigin({ x: 50, y: 50 });
  }, [activeIndex, lightboxOpen]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === 'ArrowRight' && safeImages.length > 1) {
        onSelectIndex((activeIndex + 1) % safeImages.length);
      } else if (e.key === 'ArrowLeft' && safeImages.length > 1) {
        onSelectIndex((activeIndex - 1 + safeImages.length) % safeImages.length);
      } else if (e.key === '+' || e.key === '=') {
        setZoomLevel((z) => Math.min(3, Number((z + 0.5).toFixed(1))));
      } else if (e.key === '-') {
        setZoomLevel((z) => Math.max(1, Number((z - 0.5).toFixed(1))));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, activeIndex, safeImages.length, onSelectIndex]);

  const computeOrigin = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 50, y: 50 };
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handlePrev = () => {
    if (safeImages.length <= 1) return;
    onSelectIndex((activeIndex - 1 + safeImages.length) % safeImages.length);
  };

  const handleNext = () => {
    if (safeImages.length <= 1) return;
    onSelectIndex((activeIndex + 1) % safeImages.length);
  };

  const cycleLightboxZoom = (e: React.MouseEvent<HTMLElement>) => {
    setLightboxOrigin(computeOrigin(e));
    setZoomLevel((z) => (z >= 2.5 ? 1 : z >= 1.8 ? 2.5 : 2));
  };

  return (
    <div className="space-y-3">
      {/* Main interactive stage with desktop hover zoom */}
      <div
        className={`relative aspect-[4/3] rounded-2xl overflow-hidden bg-obsidian-900 border border-zinc-800 group ${
          hasImage ? 'cursor-zoom-in' : ''
        }`}
        onMouseEnter={() => {
          if (hasImage) setHoverActive(true);
        }}
        onMouseLeave={() => setHoverActive(false)}
        onMouseMove={(e) => {
          if (!hasImage) return;
          setOrigin(computeOrigin(e));
        }}
        onClick={() => {
          if (hasImage) setLightboxOpen(true);
        }}
        role={hasImage ? 'button' : undefined}
        tabIndex={hasImage ? 0 : undefined}
        aria-label={hasImage ? `Inspect ${alt} in full-screen zoom` : alt}
        onKeyDown={(e) => {
          if (hasImage && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setLightboxOpen(true);
          }
        }}
      >
        <div
          className="w-full h-full transition-transform duration-150 ease-out will-change-transform"
          style={
            hoverActive && hasImage
              ? {
                  transform: 'scale(1.9)',
                  transformOrigin: `${origin.x}% ${origin.y}%`,
                }
              : undefined
          }
        >
          <ProductMedia
            src={currentSrc}
            alt={alt}
            visualKey={visualKey}
            category={category}
          />
        </div>

        {hasImage && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxOpen(true);
            }}
            aria-label="Open full-screen image zoom"
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-obsidian-950/85 border border-zinc-700/80 text-[11px] font-medium text-white backdrop-blur-sm hover:border-gold-500 hover:text-gold-300 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Click to Zoom</span>
            <span className="sm:hidden">Zoom</span>
          </button>
        )}
      </div>

      {/* Thumbnail strip */}
      {safeImages.length > 1 && (
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
          {safeImages.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              onClick={() => onSelectIndex(idx)}
              aria-label={`View image ${idx + 1}`}
              className={`w-20 h-16 rounded-lg overflow-hidden border shrink-0 transition-colors cursor-pointer ${
                activeIndex === idx
                  ? 'border-gold-500 ring-1 ring-gold-500/40'
                  : 'border-zinc-800 opacity-70 hover:opacity-100'
              }`}
            >
              <ProductMedia src={url} alt={`${alt} view ${idx + 1}`} category={category} />
            </button>
          ))}
        </div>
      )}

      {/* Fullscreen Zoom Lightbox */}
      {lightboxOpen && hasImage && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label={`Zoom view of ${alt}`}
        >
          {/* Top toolbar */}
          <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3 border-b border-zinc-800/80 bg-obsidian-950/90">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">{alt}</p>
              <p className="text-[11px] text-zinc-400">
                {safeImages.length > 1 ? `Image ${activeIndex + 1} of ${safeImages.length} · ` : ''}
                Click photo to zoom · {Math.round(zoomLevel * 100)}%
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={zoomLevel <= 1}
                onClick={() => setZoomLevel((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                aria-label="Zoom out"
                className="p-2 rounded-lg border border-zinc-700 bg-obsidian-900 text-zinc-200 hover:border-gold-500 disabled:opacity-40 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={zoomLevel >= 3}
                onClick={() => setZoomLevel((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                aria-label="Zoom in"
                className="p-2 rounded-lg border border-zinc-700 bg-obsidian-900 text-zinc-200 hover:border-gold-500 disabled:opacity-40 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close zoom viewer"
                className="p-2 rounded-lg border border-zinc-700 bg-obsidian-900 text-white hover:border-gold-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive canvas */}
          <div className="relative flex-1 flex items-center justify-center overflow-hidden p-4 sm:p-8">
            {safeImages.length > 1 && (
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous image"
                className="absolute left-3 sm:left-6 z-10 p-2.5 rounded-full bg-obsidian-950/80 border border-zinc-700 text-white hover:border-gold-500 hover:text-gold-300 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <div
              className={`relative max-w-4xl w-full h-full max-h-[78vh] rounded-xl overflow-hidden bg-obsidian-900 border border-zinc-800 ${
                zoomLevel > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in'
              }`}
              onClick={cycleLightboxZoom}
              onMouseMove={(e) => {
                if (zoomLevel > 1) {
                  setLightboxOrigin(computeOrigin(e));
                }
              }}
            >
              <div
                className="w-full h-full transition-transform duration-200 ease-out will-change-transform"
                style={{
                  transform: `scale(${zoomLevel})`,
                  transformOrigin: `${lightboxOrigin.x}% ${lightboxOrigin.y}%`,
                }}
              >
                <ProductMedia
                  src={currentSrc}
                  alt={alt}
                  visualKey={visualKey}
                  category={category}
                  className="object-contain bg-obsidian-950"
                />
              </div>
            </div>

            {safeImages.length > 1 && (
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next image"
                className="absolute right-3 sm:right-6 z-10 p-2.5 rounded-full bg-obsidian-950/80 border border-zinc-700 text-white hover:border-gold-500 hover:text-gold-300 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Bottom thumbnails */}
          {safeImages.length > 1 && (
            <div className="flex items-center justify-center gap-2 px-4 py-3 border-t border-zinc-800/80 bg-obsidian-950/90 overflow-x-auto">
              {safeImages.map((url, idx) => (
                <button
                  key={`lb-${url}-${idx}`}
                  type="button"
                  onClick={() => onSelectIndex(idx)}
                  aria-label={`Select zoomed image ${idx + 1}`}
                  className={`w-14 h-12 rounded-md overflow-hidden border shrink-0 cursor-pointer ${
                    activeIndex === idx
                      ? 'border-gold-500 ring-1 ring-gold-500/40'
                      : 'border-zinc-800 opacity-60 hover:opacity-100'
                  }`}
                >
                  <ProductMedia src={url} alt={`${alt} thumb ${idx + 1}`} category={category} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
