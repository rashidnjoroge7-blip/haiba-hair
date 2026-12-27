import { useState } from 'react';
import { Heart, Menu, ShoppingBag, X } from 'lucide-react';
import type { StorefrontSettings } from '../lib/types';

interface StoreHeaderProps {
  currentPath: string;
  cartCount: number;
  wishlistCount: number;
  settings: StorefrontSettings;
  onNavigate: (path: string) => void;
  onOpenCart: () => void;
  onOpenWishlist: () => void;
  onSelectCategory: (category: string) => void;
}

export function StoreHeader({
  currentPath,
  cartCount,
  wishlistCount,
  settings,
  onNavigate,
  onOpenCart,
  onOpenWishlist,
  onSelectCategory,
}: StoreHeaderProps) {
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigateCatalog = (category: string) => {
    setMobileMenuOpen(false);
    onSelectCategory(category);
    onNavigate('/');
    setTimeout(() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const showBanner = settings.announcementEnabled && settings.announcementText && !bannerDismissed;

  return (
    <div className="sticky top-0 z-40 bg-[#09090B]/95 backdrop-blur-md border-b border-zinc-800/90">
      {showBanner && (
        <div className="bg-obsidian-900 border-b border-gold-500/20 text-gold-200 text-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between gap-4">
            <p className="truncate font-medium tracking-wide">{settings.announcementText}</p>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss announcement"
              className="p-1 text-gold-300/70 hover:text-gold-200 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Strict 3-zone Top Bar Contract */}
      <header className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand wordmark */}
        <button
          type="button"
          onClick={() => {
            onSelectCategory('All');
            onNavigate('/');
          }}
          className="font-display text-2xl font-medium tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Haiba<span className="text-gold-400">Hair</span>
        </button>

        {/* Zone 2: Concise single-line text nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-300">
          <button
            type="button"
            onClick={() => {
              onSelectCategory('All');
              onNavigate('/');
              setTimeout(() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' }), 60);
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentPath === '/' ? 'text-white underline underline-offset-8 decoration-gold-400' : ''
            }`}
          >
            Shop
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectCategory('Lace Wigs');
              onNavigate('/');
              setTimeout(() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' }), 60);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Lace Wigs
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectCategory('Bundles');
              onNavigate('/');
              setTimeout(() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' }), 60);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bundles
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectCategory('Bobs');
              onNavigate('/');
              setTimeout(() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' }), 60);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bobs
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/track')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentPath === '/track' ? 'text-white underline underline-offset-8 decoration-gold-400' : ''
            }`}
          >
            Track Order
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="hover:text-gold-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: Wishlist & primary Cart action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenWishlist}
            aria-label={`Open wishlist (${wishlistCount} saved)`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-obsidian-900 text-zinc-200 text-xs font-medium hover:border-gold-500/60 hover:text-gold-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Heart
              className={`w-3.5 h-3.5 shrink-0 ${
                wishlistCount > 0 ? 'fill-gold-400 text-gold-400' : ''
              }`}
            />
            {wishlistCount > 0 && (
              <span className="font-mono tabular-nums text-[11px]">{wishlistCount}</span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gold-500 text-obsidian-950 text-xs font-semibold hover:bg-gold-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>Cart ({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden p-2 rounded-lg border border-zinc-700 bg-obsidian-900 text-zinc-200 hover:border-gold-500/60 hover:text-gold-300 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-zinc-800 bg-obsidian-900 px-4 py-3 space-y-1 text-sm"
        >
          {[
            { label: 'Shop All', action: () => navigateCatalog('All') },
            { label: 'Lace Wigs', action: () => navigateCatalog('Lace Wigs') },
            { label: 'Bundles', action: () => navigateCatalog('Bundles') },
            { label: 'Bobs', action: () => navigateCatalog('Bobs') },
            { label: 'Closures', action: () => navigateCatalog('Closures') },
            {
              label: 'Track Order',
              action: () => {
                setMobileMenuOpen(false);
                onNavigate('/track');
              },
            },
            {
              label: 'Shipping & Delivery',
              action: () => {
                setMobileMenuOpen(false);
                onNavigate('/shipping');
              },
            },
            {
              label: 'Returns & Exchanges',
              action: () => {
                setMobileMenuOpen(false);
                onNavigate('/returns');
              },
            },
            {
              label: 'Admin Portal',
              action: () => {
                setMobileMenuOpen(false);
                onNavigate('/admin');
              },
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="w-full text-left px-3 py-2.5 rounded-lg text-zinc-200 hover:bg-zinc-800 hover:text-gold-300 font-medium cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
