import { useEffect, useState } from 'react';
import { Heart, Menu, ShoppingBag, User, X } from 'lucide-react';
import type { StorefrontSettings } from '../lib/types';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggle } from './ThemeToggle';

interface StoreHeaderProps {
  currentPath: string;
  selectedCategory?: string;
  cartCount: number;
  wishlistCount: number;
  accountSignedIn?: boolean;
  accountLabel?: string;
  settings: StorefrontSettings;
  onNavigate: (path: string) => void;
  onOpenCart: () => void;
  onOpenWishlist: () => void;
  onSelectCategory: (category: string) => void;
}

export function StoreHeader({
  currentPath,
  selectedCategory = 'All',
  cartCount,
  wishlistCount,
  accountSignedIn = false,
  accountLabel,
  settings,
  onNavigate,
  onOpenCart,
  onOpenWishlist,
  onSelectCategory,
}: StoreHeaderProps) {
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [currentPath]);

  const navigateCatalog = (category: string) => {
    setMobileMenuOpen(false);
    onSelectCategory(category);
    onNavigate('/');
    setTimeout(() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const showBanner = settings.announcementEnabled && settings.announcementText && !bannerDismissed;
  const isNavCategoryActive = (cat: string) =>
    currentPath === '/' && selectedCategory === cat;

  return (
    <div className="sticky top-0 z-40 bg-obsidian-950/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800/90">
      {showBanner && (
        <div className="bg-obsidian-900 border-b border-gold-500/20 text-gold-200 text-xs">
          <div className="max-w-7xl mx-auto pl-4 pr-2 sm:px-6 lg:px-8 h-8 sm:h-9 flex items-center justify-between gap-2">
            <p className="truncate font-medium tracking-wide text-[11px] sm:text-xs">
              {settings.announcementText}
            </p>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss announcement"
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md text-gold-300/75 hover:text-gold-200 hover:bg-gold-500/10 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Strict 3-zone Top Bar Contract */}
      <header className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Brand wordmark */}
        <button
          type="button"
          onClick={() => {
            onSelectCategory('All');
            onNavigate('/');
          }}
          className="font-display text-xl sm:text-2xl font-medium tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Haiba<span className="text-gold-400">Hair</span>
        </button>

        {/* Zone 2: Concise single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-700 dark:text-zinc-300"
        >
          {[
            { label: 'Shop', category: 'All' },
            { label: 'Lace Wigs', category: 'Lace Wigs' },
            { label: 'Bundles', category: 'Bundles' },
            { label: 'Bobs', category: 'Bobs' },
          ].map((item) => {
            const active = isNavCategoryActive(item.category);
            return (
              <button
                key={item.label}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateCatalog(item.category)}
                className={`py-1 hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-zinc-900 dark:text-white underline underline-offset-8 decoration-gold-400 decoration-2'
                    : ''
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            aria-current={currentPath === '/track' ? 'page' : undefined}
            onClick={() => onNavigate('/track')}
            className={`py-1 hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentPath === '/track'
                ? 'text-zinc-900 dark:text-white underline underline-offset-8 decoration-gold-400 decoration-2'
                : ''
            }`}
          >
            Track Order
          </button>
        </nav>

        {/* Zone 3: Theme, Account, Wishlist, Cart, and Mobile Menu */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => onNavigate(accountSignedIn ? '/account' : '/login')}
            aria-label={accountSignedIn ? `Open account profile (${accountLabel || 'signed in'})` : 'Sign in or create account'}
            aria-current={
              currentPath === '/account' ||
              currentPath === '/profile' ||
              currentPath === '/login' ||
              currentPath === '/signup'
                ? 'page'
                : undefined
            }
            className="inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] px-2.5 sm:px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-800 dark:text-zinc-200 text-xs font-medium hover:border-gold-500/60 hover:text-gold-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <User className={`w-4 h-4 shrink-0 ${accountSignedIn ? 'text-gold-400' : ''}`} />
            <span className="hidden lg:inline">
              {accountSignedIn ? (accountLabel || 'Profile') : 'Sign In'}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenWishlist}
            aria-label={`Open wishlist (${wishlistCount} saved)`}
            className="inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] px-2.5 sm:px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-800 dark:text-zinc-200 text-xs font-medium hover:border-gold-500/60 hover:text-gold-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 shrink-0 ${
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
            aria-label={`Open shopping bag (${cartCount} items)`}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[40px] px-2.5 sm:px-4 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>
              <span className="hidden sm:inline">Cart </span>
              <span className="font-mono tabular-nums">({cartCount})</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-gold-300 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <>
          <div
            className="md:hidden fixed inset-0 top-[56px] z-30 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="md:hidden relative z-40 border-t border-zinc-200 dark:border-zinc-800 bg-obsidian-950 px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-1 text-sm max-h-[calc(100dvh-5.5rem)] overflow-y-auto shadow-2xl"
          >
            <p className="px-3 pt-1 pb-1.5 text-[11px] font-medium text-zinc-500">
              Shop Categories
            </p>
            {[
              { label: 'Shop All', cat: 'All' },
              { label: 'Lace Wigs', cat: 'Lace Wigs' },
              { label: 'Bundles', cat: 'Bundles' },
              { label: 'Bobs', cat: 'Bobs' },
              { label: 'Closures', cat: 'Closures' },
            ].map((item) => {
              const active = isNavCategoryActive(item.cat);
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigateCatalog(item.cat)}
                  className={`w-full text-left px-3 min-h-[44px] flex items-center justify-between rounded-lg font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-gold-500/15 text-gold-300'
                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-gold-300'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && <span className="text-[11px] text-gold-400">Viewing</span>}
                </button>
              );
            })}

            <div className="my-2 border-t border-zinc-200/80 dark:border-zinc-800/80" />
            <p className="px-3 pt-1 pb-1.5 text-[11px] font-medium text-zinc-500">
              Support &amp; Orders
            </p>
            {[
              { label: accountSignedIn ? 'My Profile & Orders' : 'Sign In / Create Account', path: accountSignedIn ? '/account' : '/login' },
              { label: 'Track Order', path: '/track' },
              { label: 'Shipping & Delivery', path: '/shipping' },
              { label: 'Returns & Exchanges', path: '/returns' },
            ].map((item) => {
              const active = currentPath === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate(item.path);
                  }}
                  className={`w-full text-left px-3 min-h-[44px] flex items-center rounded-lg font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-gold-500/15 text-gold-300'
                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-gold-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <div className="empty:hidden pt-2 px-3">
              <PWAInstallButton compact className="w-full min-h-[40px]" />
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
