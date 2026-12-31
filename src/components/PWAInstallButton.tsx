import { useEffect, useState } from 'react';
import { Download, RefreshCw, Share, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Capture beforeinstallprompt globally so it is not missed when switching between
// storefront and admin routes or before a specific install button mounts.
let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(event: BeforeInstallPromptEvent | null) => void>();

function notifyPromptListeners() {
  for (const listener of promptListeners) {
    listener(sharedDeferredPrompt);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });
  window.addEventListener('appinstalled', () => {
    sharedDeferredPrompt = null;
    notifyPromptListeners();
  });
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => sharedDeferredPrompt,
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    setIsInstalled(detectStandalone());
    setDeferredPrompt(sharedDeferredPrompt);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        sharedDeferredPrompt = null;
        notifyPromptListeners();
      }
    };
    const handlePromptUpdate = (next: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(next);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      sharedDeferredPrompt = null;
      setDeferredPrompt(null);
    };

    promptListeners.add(handlePromptUpdate);
    window.addEventListener('appinstalled', handleInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayModeChange);
    return () => {
      promptListeners.delete(handlePromptUpdate);
      window.removeEventListener('appinstalled', handleInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = async () => {
    const promptEvent = deferredPrompt ?? sharedDeferredPrompt;
    if (!promptEvent) return false;
    // Clear immediately after invoking: Chromium beforeinstallprompt events are single-use.
    sharedDeferredPrompt = null;
    setDeferredPrompt(null);
    notifyPromptListeners();
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return true;
      }
    } catch {
      // Prompt was dismissed or invalidated by the browser.
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showIOSGuide]);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-gold-500/50 bg-obsidian-900 text-gold-200 hover:bg-gold-500/15 transition-colors cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs font-medium' : 'px-4 py-2 text-xs font-semibold'
        } ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install HaibaHair App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-gold-500/40 bg-obsidian-900 px-3 py-1.5 text-xs font-medium text-gold-200 hover:bg-gold-500/10 transition-colors cursor-pointer ${className}`}
        >
          <Share className="w-3.5 h-3.5 shrink-0" />
          <span>Add to Home Screen</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-guide-title"
              className="w-full max-w-sm rounded-2xl bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="ios-install-guide-title"
                  className="font-display text-lg text-zinc-900 dark:text-white"
                >
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close installation instructions"
                  className="p-1 rounded text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-zinc-700 dark:text-zinc-300 list-decimal list-inside">
                <li>
                  Tap the <strong className="text-zinc-900 dark:text-white">Share</strong> button in Safari.
                </li>
                <li>
                  Scroll down and tap <strong className="text-zinc-900 dark:text-white">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-zinc-900 dark:text-white">Add</strong> to launch HaibaHair like an app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator({
  avoidBottomBar = false,
  routePath = '/',
}: {
  avoidBottomBar?: boolean;
  routePath?: string;
}) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  const isAdmin = /^\/admin(?:\/|$)/i.test(routePath);
  const isCheckout = /^\/(?:checkout|cart)(?:\/|$)/i.test(routePath);
  const message = isAdmin
    ? 'Offline — admin changes require internet'
    : isCheckout
      ? 'Offline — checkout requires internet'
      : 'Offline mode — showing saved catalog';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-4 z-50 inline-flex items-center gap-2 rounded-lg border border-gold-500/45 bg-obsidian-900/95 px-3.5 py-2 text-xs font-medium text-gold-200 shadow-2xl backdrop-blur-sm max-w-[calc(100vw-2rem)] ${
        avoidBottomBar ? 'bottom-20 md:bottom-4' : 'bottom-[max(1rem,env(safe-area-inset-bottom))]'
      }`}
    >
      <WifiOff className="w-3.5 h-3.5 text-gold-400 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function SWUpdateToast() {
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    const onUpdateReady = () => setUpdateReady(true);
    window.addEventListener('haibahair:sw-update-ready', onUpdateReady);
    return () => {
      window.removeEventListener('haibahair:sw-update-ready', onUpdateReady);
    };
  }, []);

  if (!updateReady) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg border border-gold-500/50 bg-obsidian-900/95 px-4 py-2.5 text-xs text-zinc-900 dark:text-white shadow-2xl backdrop-blur-sm max-w-[calc(100vw-2rem)]"
    >
      <span>New version ready</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex items-center gap-1.5 rounded-md bg-gold-500 px-2.5 py-1 text-[11px] font-semibold text-[#09090B] hover:bg-gold-400 cursor-pointer"
      >
        <RefreshCw className="w-3 h-3" />
        Refresh
      </button>
      <button
        type="button"
        onClick={() => setUpdateReady(false)}
        aria-label="Dismiss update notification"
        className="p-0.5 rounded text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
