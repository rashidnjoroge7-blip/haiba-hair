import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { clearGmailAccessToken } from '../../lib/gmailAuth';
import { StatusBadge } from '../StatusText';
import { PWAInstallButton } from '../PWAInstallButton';
import { ThemeToggle } from '../ThemeToggle';

interface AdminLayoutProps {
  currentPath: string;
  userEmail: string | null;
  onNavigate: (path: string) => void;
  onBackToStore: () => void;
  onAfterSignOut?: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { label: 'Dashboard', path: '/admin', icon: LayoutDashboard },
  { label: 'Products', path: '/admin/products', icon: Layers },
  { label: 'Inventory', path: '/admin/inventory', icon: Package },
  { label: 'Orders', path: '/admin/orders', icon: ShoppingCart },
  { label: 'Customers (CRM)', path: '/admin/customers', icon: Users },
  { label: 'Promotions', path: '/admin/promotions', icon: Tag },
  { label: 'Reviews', path: '/admin/reviews', icon: MessageSquare },
  { label: 'Email', path: '/admin/gmail', icon: Mail },
  { label: 'Data Protection', path: '/admin/privacy', icon: ShieldCheck },
  { label: 'Settings', path: '/admin/settings', icon: Settings },
];

export function AdminLayout({
  currentPath,
  userEmail,
  onNavigate,
  onBackToStore,
  onAfterSignOut,
  children,
}: AdminLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [envMode, setEnvMode] = useState<'SANDBOX' | 'LIVE'>('SANDBOX');

  useEffect(() => {
    let active = true;
    fetch('/api/pesapal/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { mode?: 'SANDBOX' | 'LIVE' } | null) => {
        if (active && data?.mode) setEnvMode(data.mode);
      })
      .catch(() => {
        // default to SANDBOX display
      });
    return () => {
      active = false;
    };
  }, []);

  const isActive = (path: string) => {
    if (path === '/admin') return currentPath === '/admin';
    if (path === '/admin/customers') {
      return currentPath.startsWith('/admin/customers') || currentPath.startsWith('/admin/crm');
    }
    return currentPath.startsWith(path);
  };

  const breadcrumb = (() => {
    if (currentPath.startsWith('/admin/products/new')) return 'Products / New Product';
    if (currentPath.startsWith('/admin/products/')) return 'Products / Edit Product';
    if (currentPath.startsWith('/admin/products')) return 'Products';
    if (currentPath.startsWith('/admin/inventory/new')) return 'Products / New Product';
    if (currentPath.startsWith('/admin/inventory/')) return 'Products / Edit Product';
    if (currentPath.startsWith('/admin/inventory')) return 'Inventory Control';
    if (currentPath.startsWith('/admin/orders')) return 'Orders & Fulfillment';
    if (currentPath.startsWith('/admin/customers') || currentPath.startsWith('/admin/crm')) {
      return 'Customers & CRM';
    }
    if (currentPath.startsWith('/admin/promotions')) return 'Promotions & Discounts';
    if (currentPath.startsWith('/admin/reviews')) return 'Review Moderation';
    if (currentPath.startsWith('/admin/gmail')) return 'Customer Email (Gmail)';
    if (currentPath.startsWith('/admin/privacy')) return 'Data Protection (KDPA)';
    if (currentPath.startsWith('/admin/settings')) return 'Storefront & Settings';
    return 'Dashboard Overview';
  })();

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    clearGmailAccessToken();
    try {
      await signOut(auth);
    } catch {
      // Clear local admin state and return to login even if signOut fails offline
    } finally {
      setSigningOut(false);
      onAfterSignOut?.();
      onNavigate('/admin/login');
    }
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-obsidian-900 border-r border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200">
      <div className="h-16 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800">
        {!collapsed && (
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="font-display text-lg text-zinc-900 dark:text-white whitespace-nowrap truncate cursor-pointer"
          >
            Haiba<span className="text-gold-400">Hair</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV_ITEMS.map(({ label, path, icon: Icon }) => {
          const active = isActive(path);
          return (
            <button
              key={path}
              type="button"
              onClick={() => {
                onNavigate(path);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-gold-500 text-[#09090B] font-semibold'
                  : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/80 dark:hover:bg-zinc-800/80'
              }`}
              title={collapsed ? label : undefined}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 space-y-1">
        <button
          type="button"
          onClick={onBackToStore}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-gold-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 cursor-pointer"
        >
          <ExternalLink className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">View Storefront</span>}
        </button>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-rose-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 disabled:opacity-60 cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">{signingOut ? 'Signing out...' : 'Logout'}</span>}
        </button>
        {!collapsed && (
          <div className="px-3 pt-1">
            <PWAInstallButton compact className="w-full" />
          </div>
        )}
        {!collapsed && userEmail && (
          <p className="px-3 pt-2 text-[11px] text-zinc-500 truncate">{userEmail}</p>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-obsidian-950 text-zinc-900 dark:text-white flex">
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="absolute inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 h-full">{SidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-obsidian-950/95 backdrop-blur-sm border-b border-zinc-200 dark:border-zinc-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 truncate">
              <span className="text-zinc-500">Admin / </span>
              <span className="font-medium text-zinc-900 dark:text-white">{breadcrumb}</span>
            </p>
            <div className="hidden sm:block shrink-0">
              <StatusBadge
                label={envMode}
                tone={envMode === 'LIVE' ? 'success' : 'warning'}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {userEmail && (
              <span className="hidden xl:inline text-xs text-zinc-600 dark:text-zinc-400 truncate max-w-[180px]">
                {userEmail}
              </span>
            )}
            <ThemeToggle />
            <button
              type="button"
              onClick={onBackToStore}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Storefront</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/admin/products/new')}
              className="px-3.5 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Add Product
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              aria-label="Logout"
              className="hidden sm:inline-flex p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-rose-300 hover:border-rose-500/40 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
