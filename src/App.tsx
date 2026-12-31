import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AlertCircle, Check, RefreshCw, WifiOff } from 'lucide-react';
import type { GmailDraft } from './components/admin/AdminGmail';
import { CartDrawer } from './components/CartDrawer';
import { CartPage } from './components/CartPage';
import { CheckoutCallbackPage } from './components/CheckoutCallbackPage';
import { CheckoutPage } from './components/CheckoutPage';
import { ConsentBanner } from './components/ConsentBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InfoPages } from './components/InfoPages';
import { ProductDetailPage } from './components/ProductDetailPage';
import { OfflineIndicator, SWUpdateToast } from './components/PWAInstallButton';
import { StoreFooter } from './components/StoreFooter';
import { StoreHeader } from './components/StoreHeader';
import { StorefrontHome } from './components/StorefrontHome';
import { SystemNoticeBanner } from './components/SystemNoticeBanner';
import { TrackOrderPage } from './components/TrackOrderPage';
import { WishlistDrawer } from './components/WishlistDrawer';

const AccountPage = lazy(() =>
  import('./components/AccountPage').then((m) => ({ default: m.AccountPage })),
);
const AdminDataProtection = lazy(() =>
  import('./components/admin/AdminDataProtection').then((m) => ({ default: m.AdminDataProtection })),
);
const AdminGmail = lazy(() =>
  import('./components/admin/AdminGmail').then((m) => ({ default: m.AdminGmail })),
);
const AdminInventory = lazy(() =>
  import('./components/admin/AdminInventory').then((m) => ({ default: m.AdminInventory })),
);
const AdminLayout = lazy(() =>
  import('./components/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })),
);
const AdminLogin = lazy(() =>
  import('./components/admin/AdminLogin').then((m) => ({ default: m.AdminLogin })),
);
const AdminOrders = lazy(() =>
  import('./components/admin/AdminOrders').then((m) => ({ default: m.AdminOrders })),
);
const AdminOverview = lazy(() =>
  import('./components/admin/AdminOverview').then((m) => ({ default: m.AdminOverview })),
);
const AdminProductForm = lazy(() =>
  import('./components/admin/AdminProductForm').then((m) => ({ default: m.AdminProductForm })),
);
const AdminProducts = lazy(() =>
  import('./components/admin/AdminProducts').then((m) => ({ default: m.AdminProducts })),
);
const AdminCustomers = lazy(() =>
  import('./components/admin/AdminCustomers').then((m) => ({ default: m.AdminCustomers })),
);
const AdminPromotions = lazy(() =>
  import('./components/admin/AdminPromotions').then((m) => ({ default: m.AdminPromotions })),
);
const AdminReviews = lazy(() =>
  import('./components/admin/AdminReviews').then((m) => ({ default: m.AdminReviews })),
);
const AdminSettings = lazy(() =>
  import('./components/admin/AdminSettings').then((m) => ({ default: m.AdminSettings })),
);
import {
  adjustInventoryApi,
  archiveAdminProductApi,
  commerceToStoreProduct,
  createAdminProductApi,
  fetchAdminProductsApi,
  fetchDatabaseStatusApi,
  fetchInventoryLogsApi,
  fetchPublicProductsApi,
  seedProductsDatabaseApi,
  updateAdminProductApi,
} from './lib/adminApi';
import { auth, testConnection } from './lib/firebase';
import { savePromoCodeSession } from './lib/checkoutPrefs';
import { canSaveWishlist, PRIVACY_CONSENT_CHANGED_EVENT } from './lib/privacy';
import { buildOrderEmailDraft } from './lib/gmailApi';
import { clearGmailAccessToken } from './lib/gmailAuth';
import { validatePromoCodeApi } from './lib/adminApi';
import { DEFAULT_SETTINGS, INITIAL_PRODUCTS } from './lib/seedData';
import {
  emitSystemNoticeFromError,
  formatUserError,
  onSystemNotice,
  type SystemNotice,
} from './lib/errors';
import { installGlobalErrorHandlers } from './lib/errorReporting';
import {
  applyReservationsToProduct,
  areStockMapsEqual,
  computeReservedTotals,
} from './lib/reservations';
import {
  checkAdminAccess,
  fetchOrdersAdmin,
  fetchStorefrontSettingsWithStatus,
  incrementPromoUsageAdmin,
  saveStorefrontSettingsAdmin,
  subscribeActiveReservations,
  subscribeAdminProducts,
  subscribeInventoryLogsAdmin,
  subscribeOrdersAdmin,
  subscribePublicProducts,
  updateOrderFulfillmentAdmin,
  updateOrderPaymentAdmin,
  updateStockReservationStatusAdmin,
} from './lib/storeService';
import { getUserProfile } from './lib/userService';
import { applyAdminSeo, resetDefaultSeo, syncStoreSeo } from './lib/seo';
import {
  appendAttributesToVariant,
  getDefaultVariantSelection,
  getProductVariantConfig,
  getVariantStock,
  resolveSelectedVariant,
  type SelectedVariant,
} from './lib/variants';
import type {
  DatabaseStatus,
  InventoryLogEntry,
  Product as CommerceProduct,
  ProductStatus,
  ProductUpsertPayload,
  StockAdjustmentPayload,
} from '../types/commerce';
import type {
  CartItem,
  CheckoutItemIssue,
  FulfillmentStatus,
  Order,
  PaymentStatus,
  Product,
  StockReservation,
  StorefrontSettings,
  UserProfile,
} from './lib/types';

const CART_STORAGE_KEY = 'haibahair_cart_v1';
const WISHLIST_STORAGE_KEY = 'haibahair_wishlist_v1';

interface StoredCartEntry {
  cartKey: string;
  productId: string;
  quantity: number;
  variantLabel?: string;
  unitPriceKes?: number;
  sku?: string;
}

function readInitialWishlist(): string[] {
  try {
    const raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(0, 50),
      ),
    );
  } catch {
    return [];
  }
}

const STARTER_IMAGE_BY_ID = new Map(
  INITIAL_PRODUCTS.filter((p) => Boolean(p.imageUrl)).map((p) => [p.id, p.imageUrl]),
);

function readInitialCart(): StoredCartEntry[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is Record<string, unknown> =>
          typeof entry === 'object' &&
          entry !== null &&
          typeof (entry as { productId?: unknown }).productId === 'string' &&
          typeof (entry as { quantity?: unknown }).quantity === 'number' &&
          (entry as { quantity: number }).quantity > 0,
      )
      .map((entry): StoredCartEntry => ({
        cartKey:
          typeof entry.cartKey === 'string' && entry.cartKey
            ? entry.cartKey
            : String(entry.productId),
        productId: String(entry.productId),
        quantity: Math.floor(Number(entry.quantity)),
        variantLabel: typeof entry.variantLabel === 'string' ? entry.variantLabel : undefined,
        unitPriceKes: typeof entry.unitPriceKes === 'number' ? entry.unitPriceKes : undefined,
        sku: typeof entry.sku === 'string' ? entry.sku : undefined,
      }))
      .slice(0, 25);
  } catch {
    return [];
  }
}

function resolveLiveCartUnitPrice(product: Product, entry: StoredCartEntry): number {
  if (!entry.sku || entry.sku === product.sku) {
    return product.priceKes;
  }
  const config = getProductVariantConfig(product);
  if (!config) {
    return product.priceKes;
  }
  const secondaries = config.secondaryOptions?.length ? config.secondaryOptions : [undefined];
  for (const primary of config.primaryOptions) {
    for (const secondary of secondaries) {
      const candidate = resolveSelectedVariant(product, config, primary.id, secondary?.id || '');
      if (candidate.sku === entry.sku) {
        return candidate.unitPriceKes;
      }
    }
  }
  return product.priceKes;
}

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname || '/');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [storefrontSearch, setStorefrontSearch] = useState(
    () => new URLSearchParams(window.location.search).get('q') || '',
  );

  // Public storefront state
  const [publicProducts, setPublicProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [settings, setSettings] = useState<StorefrontSettings>(DEFAULT_SETTINGS);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [fallbackNotice, setFallbackNotice] = useState<{
    products: boolean;
    settings: boolean;
  }>({ products: false, settings: false });

  // Cart & wishlist state
  const [cartEntries, setCartEntries] = useState<StoredCartEntry[]>(readInitialCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<string[]>(readInitialWishlist);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error';
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  // Auth & Admin state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdminAuthorized, setIsAdminAuthorized] = useState(false);
  const [adminChecked, setAdminChecked] = useState(false);
  const [adminCheckError, setAdminCheckError] = useState('');
  const [adminProducts, setAdminProducts] = useState<CommerceProduct[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLogEntry[]>([]);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [activeReservations, setActiveReservations] = useState<StockReservation[]>([]);
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus | null>(null);
  const [loadingAdminData, setLoadingAdminData] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [systemNotice, setSystemNotice] = useState<SystemNotice | null>(null);
  const [emailDraft, setEmailDraft] = useState<GmailDraft | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<CommerceProduct | undefined>(undefined);

  const hasLoadedLiveProductsRef = useRef(false);
  const hasLiveProductsListenerRef = useRef(false);
  const lastPublicLoadAtRef = useRef(0);
  const rawPublicProductsRef = useRef<Product[]>(publicProducts);
  const publicProductsRef = useRef<Product[]>(publicProducts);
  const adminProductsRef = useRef<CommerceProduct[]>(adminProducts);
  const activeReservationsRef = useRef<StockReservation[]>(activeReservations);
  const reservationExpiryTimerRef = useRef<number | null>(null);
  const cartEntriesRef = useRef<StoredCartEntry[]>(cartEntries);
  const toastTimerRef = useRef<number | null>(null);
  const authCheckSeqRef = useRef(0);
  const pendingAdminPathRef = useRef<string | null>(null);

  useEffect(() => {
    publicProductsRef.current = publicProducts;
  }, [publicProducts]);

  useEffect(() => {
    adminProductsRef.current = adminProducts;
  }, [adminProducts]);

  useEffect(() => {
    activeReservationsRef.current = activeReservations;
  }, [activeReservations]);

  useEffect(() => {
    cartEntriesRef.current = cartEntries;
  }, [cartEntries]);

  const navigate = useCallback((nextPath: string, options?: { replace?: boolean }) => {
    const clean = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (window.location.pathname + window.location.search !== clean) {
      if (options?.replace) {
        window.history.replaceState({}, '', clean);
      } else {
        window.history.pushState({}, '', clean);
      }
    }
    const urlObj = new URL(clean, window.location.origin);
    setPath(urlObj.pathname);
    if (!options?.replace) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    if (path.startsWith('/admin')) {
      applyAdminSeo(path);
    } else if (!path.startsWith('/products/')) {
      resetDefaultSeo(path);
    }
  }, [path]);

  useEffect(() => {
    syncStoreSeo(settings);
  }, [settings]);

  // Capture unhandled async rejections & runtime errors safely (stripping tokens/PII)
  useEffect(() => {
    const unsubGlobal = installGlobalErrorHandlers((safeMessage) => {
      if (!safeMessage) return;
      setToast({ message: safeMessage, tone: 'error' });
      setTimeout(() => setToast((curr) => (curr?.message === safeMessage ? null : curr)), 4000);
    });
    const unsubNotice = onSystemNotice((notice) => {
      setSystemNotice(notice);
    });
    return () => {
      unsubGlobal();
      unsubNotice();
    };
  }, []);

  const resetAdminState = useCallback(() => {
    setIsAdminAuthorized(false);
    setAdminCheckError('');
    setAdminProducts([]);
    setInventoryLogs([]);
    setAdminOrders([]);
    setActiveReservations([]);
    setDatabaseStatus(null);
    setAdminError('');
    setEmailDraft(null);
    setDuplicateSource(undefined);
    setSystemNotice(null);
    setFallbackNotice((prev) => ({ ...prev, settings: false }));
  }, []);

  const handleSessionExpiredSignIn = useCallback(async () => {
    if (path.startsWith('/admin') && path !== '/admin/login') {
      pendingAdminPathRef.current = `${path}${window.location.search || ''}`;
    }
    resetAdminState();
    clearGmailAccessToken();
    try {
      await signOut(auth);
    } catch {
      // proceed to login screen even if signOut fails offline
    }
    navigate('/admin/login');
  }, [navigate, path, resetAdminState]);

  const showToast = useCallback(
    (
      message: string,
      tone: 'success' | 'error' = 'success',
      action?: { label: string; onClick: () => void },
    ) => {
      setToast({
        message,
        tone,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, action ? 4500 : 3000);
    },
    [],
  );

  // Auto-capture shareable ?promo=CODE links from Instagram / WhatsApp campaigns
  useEffect(() => {
    let active = true;
    try {
      const url = new URL(window.location.href);
      const promoParam = (url.searchParams.get('promo') || '').trim().toUpperCase();
      if (!promoParam || !/^[A-Z0-9_-]{3,24}$/.test(promoParam)) return;
      url.searchParams.delete('promo');
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
      validatePromoCodeApi(promoParam, 1_000_000)
        .then((res) => {
          if (!active) return;
          if (res.valid) {
            savePromoCodeSession(res.code);
            showToast(
              `Promo code ${res.code} saved — applies in your bag & checkout!`,
              'success',
              { label: 'View Bag', onClick: () => setCartOpen(true) },
            );
          } else {
            savePromoCodeSession('');
            showToast(res.message || `Promo code ${promoParam} is not valid.`, 'error');
          }
        })
        .catch(() => {
          if (!active) return;
          // If temporarily offline, save so checkout/bag can verify when back online
          savePromoCodeSession(promoParam);
          showToast(`Promo code ${promoParam} saved for checkout.`);
        });
    } catch {
      // Non-blocking
    }
    return () => {
      active = false;
    };
  }, [showToast]);

  const reconcileCartWithLiveProducts = useCallback(
    (freshProducts: Product[]) => {
      const current = cartEntriesRef.current;
      if (current.length === 0) return;

      const productById = new Map(freshProducts.map((p) => [p.id, p]));
      const remainingByProduct = new Map<string, number>();
      const remainingBySku = new Map<string, number>();
      for (const product of freshProducts) {
        if (product.published && !product.archived) {
          remainingByProduct.set(product.id, Math.max(0, Math.floor(product.stock)));
        }
      }

      const next: StoredCartEntry[] = [];
      let changed = false;
      let removedCount = 0;
      let reducedCount = 0;
      let repricedCount = 0;

      for (const entry of current) {
        const product = productById.get(entry.productId);
        if (!product || !product.published || product.archived || product.stock <= 0) {
          changed = true;
          removedCount += 1;
          continue;
        }
        const entrySku = (entry.sku ?? product.sku).toUpperCase();
        const hasVariantMap =
          Boolean(product.variantStock) &&
          Object.prototype.hasOwnProperty.call(product.variantStock, entrySku);

        let remaining = 0;
        if (hasVariantMap) {
          const skuKey = `${product.id}::${entrySku}`;
          remaining = remainingBySku.has(skuKey)
            ? remainingBySku.get(skuKey)!
            : getVariantStock(product, entrySku);
          if (remaining <= 0) {
            changed = true;
            removedCount += 1;
            continue;
          }
          const nextQty = Math.min(entry.quantity, remaining);
          remainingBySku.set(skuKey, remaining - nextQty);
          if (nextQty < entry.quantity) {
            changed = true;
            reducedCount += 1;
          }
          const livePrice = resolveLiveCartUnitPrice(product, entry);
          if (entry.unitPriceKes !== livePrice) {
            changed = true;
            if (typeof entry.unitPriceKes === 'number') {
              repricedCount += 1;
            }
          }
          next.push({
            ...entry,
            quantity: nextQty,
            unitPriceKes: livePrice,
          });
        } else {
          remaining = remainingByProduct.get(entry.productId) ?? 0;
          if (remaining <= 0) {
            changed = true;
            removedCount += 1;
            continue;
          }
          const nextQty = Math.min(entry.quantity, remaining);
          remainingByProduct.set(entry.productId, remaining - nextQty);
          if (nextQty < entry.quantity) {
            changed = true;
            reducedCount += 1;
          }
          const livePrice = resolveLiveCartUnitPrice(product, entry);
          if (entry.unitPriceKes !== livePrice) {
            changed = true;
            if (typeof entry.unitPriceKes === 'number') {
              repricedCount += 1;
            }
          }
          next.push({
            ...entry,
            quantity: nextQty,
            unitPriceKes: livePrice,
          });
        }
      }

      if (!changed) return;

      cartEntriesRef.current = next;
      setCartEntries(next);

      const parts: string[] = [];
      if (removedCount > 0) {
        parts.push(`removed ${removedCount} unavailable ${removedCount === 1 ? 'item' : 'items'}`);
      }
      if (reducedCount > 0) {
        parts.push(`adjusted qty on ${reducedCount} ${reducedCount === 1 ? 'item' : 'items'}`);
      }
      if (repricedCount > 0) {
        parts.push(`updated price on ${repricedCount} ${repricedCount === 1 ? 'item' : 'items'}`);
      }
      if (parts.length > 0) {
        showToast(`Bag updated: ${parts.join(', ')}.`);
      }
    },
    [showToast],
  );

  const applyReservationsAndPublish = useCallback(
    (rawProducts: Product[], reservations: StockReservation[]) => {
      rawPublicProductsRef.current = rawProducts;
      activeReservationsRef.current = reservations;
      const totals = computeReservedTotals(reservations);
      const projected = rawProducts.map((p) => applyReservationsToProduct(p, totals));
      publicProductsRef.current = projected;
      setPublicProducts(projected);
      reconcileCartWithLiveProducts(projected);

      if (reservationExpiryTimerRef.current !== null) {
        window.clearTimeout(reservationExpiryTimerRef.current);
        reservationExpiryTimerRef.current = null;
      }
      if (totals.earliestExpiryMs !== null) {
        const delayMs = Math.max(250, totals.earliestExpiryMs - Date.now() + 250);
        reservationExpiryTimerRef.current = window.setTimeout(() => {
          applyReservationsAndPublish(
            rawPublicProductsRef.current,
            activeReservationsRef.current,
          );
        }, delayMs);
      }
    },
    [reconcileCartWithLiveProducts],
  );

  useEffect(() => {
    return () => {
      if (reservationExpiryTimerRef.current !== null) {
        window.clearTimeout(reservationExpiryTimerRef.current);
      }
    };
  }, []);

  // Load public catalog dynamically from REST API (/api/products) & settings from Firestore
  const loadPublicData = useCallback(async () => {
    lastPublicLoadAtRef.current = Date.now();
    setLoadingPublic(true);
    try {
      let productsFailed = false;
      const [apiRes, settingsRes] = await Promise.all([
        fetchPublicProductsApi({ limit: 100 }).catch(() => {
          productsFailed = true;
          return null;
        }),
        fetchStorefrontSettingsWithStatus(),
      ]);
      if (apiRes && Array.isArray(apiRes.products)) {
        const mapped = apiRes.products.map((item) => {
          const storeItem = commerceToStoreProduct(item);
          return storeItem.imageUrl
            ? storeItem
            : { ...storeItem, imageUrl: STARTER_IMAGE_BY_ID.get(storeItem.id) || '' };
        });
        hasLoadedLiveProductsRef.current = true;
        applyReservationsAndPublish(mapped, activeReservationsRef.current);
      } else if (!hasLoadedLiveProductsRef.current) {
        rawPublicProductsRef.current = INITIAL_PRODUCTS;
        publicProductsRef.current = INITIAL_PRODUCTS;
        setPublicProducts(INITIAL_PRODUCTS);
      }
      setSettings(settingsRes.settings);
      setFallbackNotice({
        products: productsFailed && !hasLoadedLiveProductsRef.current,
        settings: settingsRes.source === 'error',
      });
    } finally {
      setLoadingPublic(false);
    }
  }, [applyReservationsAndPublish]);

  useEffect(() => {
    loadPublicData();
  }, [loadPublicData]);

  // Real-time Firestore listener for storefront catalog & active checkout reservations
  useEffect(() => {
    if (path.startsWith('/admin')) return;
    const unsubProducts = subscribePublicProducts(
      (liveProducts) => {
        hasLiveProductsListenerRef.current = true;
        if (liveProducts.length === 0 && !hasLoadedLiveProductsRef.current) return;
        const withFallbackImages = liveProducts.map((item) =>
          item.imageUrl
            ? item
            : { ...item, imageUrl: STARTER_IMAGE_BY_ID.get(item.id) || '' },
        );
        hasLoadedLiveProductsRef.current = true;
        setFallbackNotice((prev) => (prev.products ? { ...prev, products: false } : prev));
        applyReservationsAndPublish(withFallbackImages, activeReservationsRef.current);
      },
      (err) => {
        hasLiveProductsListenerRef.current = false;
        console.warn('Live storefront products listener unavailable:', err);
      },
    );
    const unsubReservations = subscribeActiveReservations(
      (reservations) => {
        setActiveReservations(reservations);
        applyReservationsAndPublish(rawPublicProductsRef.current, reservations);
      },
      (err) => {
        console.warn('Live reservations listener unavailable:', err);
      },
    );
    return () => {
      hasLiveProductsListenerRef.current = false;
      unsubProducts();
      unsubReservations();
    };
  }, [path, applyReservationsAndPublish]);

  // Refresh public storefront catalog when tab regains focus only if live listener isn't active
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (path.startsWith('/admin')) return;
      if (hasLiveProductsListenerRef.current) return;
      if (Date.now() - lastPublicLoadAtRef.current < 30_000) return;
      void loadPublicData();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [path, loadPublicData]);

  const handleProductSynced = useCallback(
    (freshProduct: Product) => {
      const prevRaw = rawPublicProductsRef.current;
      const existingIdx = prevRaw.findIndex((p) => p.id === freshProduct.id);
      if (existingIdx < 0) return;

      const current = prevRaw[existingIdx];
      const hasChange =
        current.stock !== freshProduct.stock ||
        !areStockMapsEqual(current.variantStock, freshProduct.variantStock) ||
        current.lowStockThreshold !== freshProduct.lowStockThreshold ||
        current.priceKes !== freshProduct.priceKes ||
        current.compareAtKes !== freshProduct.compareAtKes ||
        current.published !== freshProduct.published ||
        current.archived !== freshProduct.archived ||
        current.title !== freshProduct.title ||
        current.sku !== freshProduct.sku ||
        current.updatedAt !== freshProduct.updatedAt;
      if (!hasChange) return;

      const nextRaw = prevRaw.map((p) => (p.id === freshProduct.id ? freshProduct : p));
      applyReservationsAndPublish(nextRaw, activeReservationsRef.current);
    },
    [applyReservationsAndPublish],
  );

  const verifyUserAdminStatus = useCallback(
    async (nextUser: User | null) => {
      const seq = ++authCheckSeqRef.current;
      setAdminCheckError('');
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        resetAdminState();
        setAdminChecked(true);
        return;
      }

      setAdminChecked(false);
      try {
        const access = await checkAdminAccess(
          nextUser.uid,
          nextUser.email,
          nextUser.emailVerified,
        );
        if (seq !== authCheckSeqRef.current) return;
        if (access.status === 'authorized') {
          setIsAdminAuthorized(true);
          setAdminCheckError('');
        } else if (access.status === 'error') {
          setIsAdminAuthorized(false);
          setAdminCheckError(access.message);
        } else {
          resetAdminState();
        }
      } catch {
        if (seq !== authCheckSeqRef.current) return;
        setIsAdminAuthorized(false);
        setAdminCheckError(
          'Could not verify admin permissions right now. Check your connection and try again.',
        );
      } finally {
        if (seq === authCheckSeqRef.current) {
          setAdminChecked(true);
        }
      }
    },
    [resetAdminState],
  );

  // Listen to Firebase Auth state
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      void verifyUserAdminStatus(nextUser);
      if (!nextUser) {
        setUserProfile(null);
        return;
      }
      getUserProfile(nextUser.uid)
        .then((profile) => {
          if (active) setUserProfile(profile);
        })
        .catch(() => {
          if (active) setUserProfile(null);
        });
    });
    return () => {
      active = false;
      unsub();
    };
  }, [verifyUserAdminStatus]);

  // Standard /admin routing: normalize trailing slashes, redirect unauthenticated users to /admin/login,
  // and return authorized admins to their requested /admin/* destination.
  useEffect(() => {
    if (!path.startsWith('/admin')) return;

    if (path.length > 1 && path.endsWith('/')) {
      const normalized = path.replace(/\/+$/, '') || '/admin';
      navigate(`${normalized}${window.location.search || ''}`, { replace: true });
      return;
    }

    if (!authReady || !adminChecked) return;

    if (path !== '/admin/login' && (!user || !isAdminAuthorized)) {
      if (!adminCheckError) {
        pendingAdminPathRef.current = `${path}${window.location.search || ''}`;
        navigate('/admin/login', { replace: true });
      }
      return;
    }

    if (path === '/admin/login' && user && isAdminAuthorized) {
      const dest = pendingAdminPathRef.current || '/admin';
      pendingAdminPathRef.current = null;
      navigate(dest, { replace: true });
    }
  }, [adminCheckError, adminChecked, authReady, isAdminAuthorized, navigate, path, user]);

  // Load admin data from protected REST APIs & Firestore once authorized
  const loadAdminData = useCallback(async () => {
    if (!isAdminAuthorized) return;
    setLoadingAdminData(true);
    setAdminError('');
    try {
      const [prodRes, logRes, dbStatus, ords, settingsRes] = await Promise.all([
        fetchAdminProductsApi(),
        fetchInventoryLogsApi(),
        fetchDatabaseStatusApi(),
        fetchOrdersAdmin(),
        fetchStorefrontSettingsWithStatus(),
      ]);
      setAdminProducts(prodRes.products);
      setInventoryLogs(logRes.logs);
      setDatabaseStatus(dbStatus);
      setAdminOrders(ords);
      setSettings(settingsRes.settings);
      setFallbackNotice((prev) => ({
        ...prev,
        settings: settingsRes.source === 'error',
      }));
    } catch (err) {
      emitSystemNoticeFromError(err);
      setAdminError(formatUserError(err, 'Could not load admin data.'));
    } finally {
      setLoadingAdminData(false);
    }
  }, [isAdminAuthorized]);

  useEffect(() => {
    if (path.startsWith('/admin') && path !== '/admin/login' && isAdminAuthorized) {
      loadAdminData();
    }
  }, [path, isAdminAuthorized, loadAdminData]);

  // Real-time Firestore listeners for Admin portal (cross-tab sync of products, logs, orders, holds)
  useEffect(() => {
    if (!path.startsWith('/admin') || path === '/admin/login' || !isAdminAuthorized) return;
    const unsubProducts = subscribeAdminProducts(
      (liveProducts) => {
        setAdminProducts(liveProducts);
      },
      () => {
        const costs = new Map<string, number>();
        for (const p of adminProductsRef.current) {
          if (typeof p.costPriceKes === 'number') {
            costs.set(p.id, p.costPriceKes);
          }
        }
        return costs;
      },
      (err) => {
        console.warn('Live admin products listener unavailable:', err);
      },
    );
    const unsubLogs = subscribeInventoryLogsAdmin(
      (liveLogs) => {
        setInventoryLogs(liveLogs);
      },
      (err) => {
        console.warn('Live inventory logs listener unavailable:', err);
      },
    );
    const unsubOrders = subscribeOrdersAdmin(
      (liveOrders) => {
        setAdminOrders(liveOrders);
      },
      (err) => {
        console.warn('Live orders listener unavailable:', err);
      },
    );
    const unsubReservations = subscribeActiveReservations(
      (reservations) => {
        setActiveReservations(reservations);
      },
      (err) => {
        console.warn('Live admin reservations listener unavailable:', err);
      },
    );
    return () => {
      unsubProducts();
      unsubLogs();
      unsubOrders();
      unsubReservations();
    };
  }, [path, isAdminAuthorized]);

  // Persist cart IDs/quantities
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartEntries));
    } catch {
      // ignore storage errors
    }
  }, [cartEntries]);

  // Persist wishlist IDs when allowed by visitor privacy preferences
  useEffect(() => {
    try {
      if (canSaveWishlist()) {
        localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
      } else {
        localStorage.removeItem(WISHLIST_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [wishlistIds]);

  useEffect(() => {
    const handleConsentChange = () => {
      if (!canSaveWishlist()) {
        try {
          localStorage.removeItem(WISHLIST_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
      } else {
        try {
          localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
        } catch {
          // ignore storage errors
        }
      }
    };
    window.addEventListener(PRIVACY_CONSENT_CHANGED_EVENT, handleConsentChange);
    return () => window.removeEventListener(PRIVACY_CONSENT_CHANGED_EVENT, handleConsentChange);
  }, [wishlistIds]);

  // Resolve cart items against live product catalog (per-variant or cross-variant stock cap & live pricing)
  const cartItems: CartItem[] = (() => {
    const remainingByProduct = new Map<string, number>();
    const remainingBySku = new Map<string, number>();
    const resolved: CartItem[] = [];
    for (const entry of cartEntries) {
      const product = publicProducts.find(
        (p) => p.id === entry.productId && p.published && !p.archived,
      );
      if (!product || product.stock <= 0) continue;
      const entrySku = (entry.sku ?? product.sku).toUpperCase();
      const hasVariantMap =
        Boolean(product.variantStock) &&
        Object.prototype.hasOwnProperty.call(product.variantStock, entrySku);

      let available = 0;
      if (hasVariantMap) {
        const skuKey = `${product.id}::${entrySku}`;
        available = remainingBySku.has(skuKey)
          ? remainingBySku.get(skuKey)!
          : getVariantStock(product, entrySku);
        if (available <= 0) continue;
        const qty = Math.min(entry.quantity, available);
        remainingBySku.set(skuKey, available - qty);
        resolved.push({
          cartKey: entry.cartKey,
          product,
          quantity: qty,
          variantLabel: entry.variantLabel,
          unitPriceKes: resolveLiveCartUnitPrice(product, entry),
          sku: entry.sku ?? product.sku,
        });
      } else {
        available = remainingByProduct.has(product.id)
          ? remainingByProduct.get(product.id)!
          : Math.max(0, Math.floor(product.stock));
        if (available <= 0) continue;
        const qty = Math.min(entry.quantity, available);
        remainingByProduct.set(product.id, available - qty);
        resolved.push({
          cartKey: entry.cartKey,
          product,
          quantity: qty,
          variantLabel: entry.variantLabel,
          unitPriceKes: resolveLiveCartUnitPrice(product, entry),
          sku: entry.sku ?? product.sku,
        });
      }
    }
    return resolved;
  })();

  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);

  const getProductQtyInCart = (productId: string) =>
    cartEntries
      .filter((e) => e.productId === productId)
      .reduce((sum, e) => sum + e.quantity, 0);

  const getSkuQtyInCart = useCallback(
    (productId: string, sku: string) => {
      const upper = sku.trim().toUpperCase();
      return cartEntries
        .filter(
          (e) =>
            e.productId === productId &&
            (e.sku || '').trim().toUpperCase() === upper,
        )
        .reduce((sum, e) => sum + e.quantity, 0);
    },
    [cartEntries],
  );

  const handleAddToCart = (product: Product, qty = 1, variant?: SelectedVariant) => {
    if (product.stock <= 0) {
      showToast(`${product.title} is currently out of stock.`, 'error');
      return;
    }
    const config = variant ? null : getProductVariantConfig(product);
    const defaults = getDefaultVariantSelection(config);
    const baseResolved =
      variant || resolveSelectedVariant(product, config, defaults.primaryId, defaults.secondaryId);
    const resolved = variant ? variant : appendAttributesToVariant(product, baseResolved);

    const prev = cartEntriesRef.current;
    const resolvedSku = resolved.sku.toUpperCase();
    const hasVariantMap =
      Boolean(product.variantStock) &&
      Object.prototype.hasOwnProperty.call(product.variantStock, resolvedSku);
    const remaining = hasVariantMap
      ? Math.max(
          0,
          getVariantStock(product, resolvedSku) -
            prev
              .filter(
                (e) =>
                  e.productId === product.id &&
                  (e.sku ?? product.sku).toUpperCase() === resolvedSku,
              )
              .reduce((sum, e) => sum + e.quantity, 0),
        )
      : Math.max(
          0,
          product.stock -
            prev
              .filter((e) => e.productId === product.id)
              .reduce((sum, e) => sum + e.quantity, 0),
        );

    const labelSuffix = resolved.variantLabel ? ` (${resolved.variantLabel})` : '';
    if (remaining <= 0) {
      showToast(
        `All available units of ${product.title}${labelSuffix} are already in your bag.`,
        'error',
        { label: 'View Bag', onClick: () => setCartOpen(true) },
      );
      return;
    }

    const toAdd = Math.min(qty, remaining);
    const next = (() => {
      const existing = prev.find((e) => e.cartKey === resolved.cartKey);
      if (existing) {
        return prev.map((e) =>
          e.cartKey === resolved.cartKey ? { ...e, quantity: e.quantity + toAdd } : e,
        );
      }
      return [
        ...prev,
        {
          cartKey: resolved.cartKey,
          productId: product.id,
          quantity: toAdd,
          variantLabel: resolved.variantLabel || undefined,
          unitPriceKes: resolved.unitPriceKes,
          sku: resolved.sku,
        },
      ];
    })();
    cartEntriesRef.current = next;
    setCartEntries(next);

    showToast(
      toAdd < qty
        ? `Added ${toAdd} (max available) of ${product.title}${labelSuffix} to bag`
        : `Added ${product.title}${labelSuffix} to bag`,
      'success',
      {
        label: 'View Bag',
        onClick: () => setCartOpen(true),
      },
    );
  };

  const handleUpdateCartQty = (cartKey: string, nextQty: number) => {
    if (nextQty <= 0) {
      handleRemoveFromCart(cartKey);
      return;
    }
    setCartEntries((prev) => {
      const target = prev.find((e) => e.cartKey === cartKey);
      if (!target) return prev;
      const product = publicProducts.find((p) => p.id === target.productId);
      let maxForEntry = nextQty;
      if (product) {
        const targetSku = (target.sku ?? product.sku).toUpperCase();
        const hasVariantMap =
          Boolean(product.variantStock) &&
          Object.prototype.hasOwnProperty.call(product.variantStock, targetSku);
        if (hasVariantMap) {
          const otherSameSku = prev
            .filter(
              (e) =>
                e.productId === target.productId &&
                e.cartKey !== cartKey &&
                (e.sku ?? product.sku).toUpperCase() === targetSku,
            )
            .reduce((sum, e) => sum + e.quantity, 0);
          maxForEntry = Math.max(0, getVariantStock(product, targetSku) - otherSameSku);
        } else {
          const otherQty = prev
            .filter((e) => e.productId === target.productId && e.cartKey !== cartKey)
            .reduce((sum, e) => sum + e.quantity, 0);
          maxForEntry = Math.max(0, product.stock - otherQty);
        }
      }
      const clamped = Math.min(nextQty, maxForEntry);
      if (clamped <= 0) return prev.filter((e) => e.cartKey !== cartKey);
      return prev.map((e) => (e.cartKey === cartKey ? { ...e, quantity: clamped } : e));
    });
  };

  const handleRemoveFromCart = (cartKey: string) => {
    setCartEntries((prev) => prev.filter((e) => e.cartKey !== cartKey));
  };

  const handleClearCart = useCallback(() => {
    cartEntriesRef.current = [];
    setCartEntries([]);
  }, []);

  const handleApplyCartRecovery = (issues: CheckoutItemIssue[]) => {
    if (issues.length === 0) return;

    setCartEntries((prev) => {
      const remainingByProduct = new Map<string, number>();
      const remainingBySku = new Map<string, number>();
      for (const issue of issues) {
        const issueSku = (issue.sku || '').trim().toUpperCase();
        if (issue.reason === 'INSUFFICIENT_STOCK' && typeof issue.availableStock === 'number') {
          const cap = Math.max(0, Math.floor(issue.availableStock));
          if (issueSku) {
            const skuKey = `${issue.productId}::${issueSku}`;
            const existingCap = remainingBySku.get(skuKey);
            remainingBySku.set(skuKey, existingCap === undefined ? cap : Math.min(existingCap, cap));
          } else {
            const existingCap = remainingByProduct.get(issue.productId);
            remainingByProduct.set(
              issue.productId,
              existingCap === undefined ? cap : Math.min(existingCap, cap),
            );
          }
        } else if (issue.reason === 'OUT_OF_STOCK') {
          if (issueSku) {
            remainingBySku.set(`${issue.productId}::${issueSku}`, 0);
          } else {
            remainingByProduct.set(issue.productId, 0);
          }
        }
      }

      const next: StoredCartEntry[] = [];
      for (const entry of prev) {
        const entrySku = (entry.sku || '').trim().toUpperCase();
        const skuKey = `${entry.productId}::${entrySku}`;
        const matched = issues.filter(
          (i) =>
            i.productId === entry.productId &&
            (!i.sku || !entrySku || i.sku.trim().toUpperCase() === entrySku),
        );
        const productWideUnavailable = issues.some(
          (i) =>
            i.productId === entry.productId &&
            !i.sku &&
            (i.reason === 'UNAVAILABLE' || i.reason === 'OUT_OF_STOCK'),
        );
        const remove =
          productWideUnavailable ||
          matched.some(
            (i) =>
              i.reason === 'UNAVAILABLE' ||
              i.reason === 'OUT_OF_STOCK' ||
              i.reason === 'INVALID_VARIANT',
          );
        if (remove) continue;

        let updatedQty = entry.quantity;
        let updatedPrice = entry.unitPriceKes;

        for (const issue of matched) {
          if (issue.reason === 'PRICE_CHANGED' && typeof issue.currentPriceKes === 'number') {
            updatedPrice = issue.currentPriceKes;
          }
        }

        if (entrySku && remainingBySku.has(skuKey)) {
          const remaining = remainingBySku.get(skuKey) ?? 0;
          updatedQty = Math.min(updatedQty, remaining);
          remainingBySku.set(skuKey, Math.max(0, remaining - updatedQty));
        } else if (remainingByProduct.has(entry.productId)) {
          const remaining = remainingByProduct.get(entry.productId) ?? 0;
          updatedQty = Math.min(updatedQty, remaining);
          remainingByProduct.set(entry.productId, Math.max(0, remaining - updatedQty));
        }

        if (updatedQty <= 0) continue;
        next.push({
          ...entry,
          quantity: updatedQty,
          unitPriceKes: updatedPrice,
        });
      }
      cartEntriesRef.current = next;
      return next;
    });

    // Reflect updated stock/price immediately in local catalog state, then refresh live catalog
    setPublicProducts((prev) =>
      prev.map((product) => {
        const relevant = issues.filter((i) => i.productId === product.id);
        if (relevant.length === 0) return product;
        let nextStock = product.stock;
        let nextPrice = product.priceKes;
        const nextVariantStock = product.variantStock ? { ...product.variantStock } : undefined;
        for (const issue of relevant) {
          const issueSku = (issue.sku || '').trim().toUpperCase();
          const hasVariantKey = Boolean(
            nextVariantStock && issueSku && Object.prototype.hasOwnProperty.call(nextVariantStock, issueSku),
          );
          if (typeof issue.availableStock === 'number') {
            const safeAvail = Math.max(0, issue.availableStock);
            if (hasVariantKey && nextVariantStock) {
              nextVariantStock[issueSku] = safeAvail;
            } else {
              nextStock = safeAvail;
            }
          } else if (issue.reason === 'OUT_OF_STOCK') {
            if (hasVariantKey && nextVariantStock) {
              nextVariantStock[issueSku] = 0;
            } else {
              nextStock = 0;
            }
          }
          if (
            issue.reason === 'PRICE_CHANGED' &&
            typeof issue.currentPriceKes === 'number' &&
            (!issueSku || issueSku === product.sku.toUpperCase())
          ) {
            nextPrice = issue.currentPriceKes;
          }
        }
        return {
          ...product,
          stock: nextStock,
          priceKes: nextPrice,
          ...(nextVariantStock ? { variantStock: nextVariantStock } : {}),
        };
      }),
    );

    void loadPublicData();
    showToast('Bag updated with the latest prices and stock.');
  };

  // Resolve saved wishlist products against live catalog
  const wishlistProducts: Product[] = wishlistIds
    .map((id) => publicProducts.find((p) => p.id === id && p.published && !p.archived))
    .filter((p): p is Product => Boolean(p));

  const handleToggleWishlist = (product: Product) => {
    setWishlistIds((prev) => {
      if (prev.includes(product.id)) {
        showToast(`Removed ${product.title} from wishlist`);
        return prev.filter((id) => id !== product.id);
      }
      showToast(`Saved ${product.title} to wishlist`);
      return [product.id, ...prev].slice(0, 50);
    });
  };

  const handleRemoveFromWishlist = (productId: string) => {
    setWishlistIds((prev) => prev.filter((id) => id !== productId));
  };

  const handleClearWishlist = () => {
    setWishlistIds([]);
    showToast('Cleared wishlist');
  };

  const handleAddAllWishlistToCart = () => {
    const inStock = wishlistProducts.filter((p) => p.stock > 0);
    if (inStock.length === 0) return;

    let addedProducts = 0;
    setCartEntries((prev) => {
      const next = [...prev];
      for (const product of inStock) {
        const config = getProductVariantConfig(product);
        const defaults = getDefaultVariantSelection(config);
        const resolved = resolveSelectedVariant(product, config, defaults.primaryId, defaults.secondaryId);
        const totalExisting = next
          .filter((e) => e.productId === product.id)
          .reduce((sum, e) => sum + e.quantity, 0);
        if (totalExisting >= product.stock) continue;
        const idx = next.findIndex((e) => e.cartKey === resolved.cartKey);
        if (idx >= 0) {
          next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        } else {
          next.push({
            cartKey: resolved.cartKey,
            productId: product.id,
            quantity: 1,
            variantLabel: resolved.variantLabel || undefined,
            unitPriceKes: resolved.unitPriceKes,
            sku: resolved.sku,
          });
        }
        addedProducts += 1;
      }
      return next;
    });

    setWishlistOpen(false);
    setCartOpen(true);
    if (addedProducts > 0) {
      showToast(`Added ${addedProducts} saved ${addedProducts === 1 ? 'piece' : 'pieces'} to bag`);
    } else {
      showToast('All saved in-stock quantities are already in your bag');
    }
  };

  // Admin handlers (REST API routes with automatic cache revalidation)
  const handleSaveProduct = async (payload: ProductUpsertPayload, existingId?: string) => {
    try {
      if (existingId) {
        await updateAdminProductApi(existingId, payload);
        showToast(`Updated "${payload.title}" and refreshed storefront`);
      } else {
        await createAdminProductApi(payload);
        showToast(`Created "${payload.title}" and published to storefront`);
      }
      await Promise.all([loadAdminData(), loadPublicData()]);
      setDuplicateSource(undefined);
      navigate('/admin/products');
    } catch (err) {
      emitSystemNoticeFromError(err);
      const msg = formatUserError(err, 'Unable to save product.');
      showToast(msg, 'error');
      throw err;
    }
  };

  const handleQuickProductUpdate = async (
    id: string,
    patch: Partial<{ status: ProductStatus; featured: boolean; lowStockThreshold: number }>,
  ) => {
    try {
      await updateAdminProductApi(id, patch);
      await Promise.all([loadAdminData(), loadPublicData()]);
      showToast('Product updated and storefront refreshed');
    } catch (err) {
      emitSystemNoticeFromError(err);
      showToast(formatUserError(err, 'Update failed.'), 'error');
      throw err;
    }
  };

  const handleArchiveProduct = async (id: string) => {
    try {
      await archiveAdminProductApi(id);
      await Promise.all([loadAdminData(), loadPublicData()]);
      showToast('Product archived and removed from storefront');
    } catch (err) {
      emitSystemNoticeFromError(err);
      showToast(formatUserError(err, 'Archive failed.'), 'error');
      throw err;
    }
  };

  const handleAdjustInventory = async (payload: StockAdjustmentPayload) => {
    try {
      const res = await adjustInventoryApi(payload);
      await Promise.all([loadAdminData(), loadPublicData()]);
      showToast(
        `${res.product.sku}: ${res.logEntry.previousStock} → ${res.logEntry.newStock} units`,
      );
    } catch (err) {
      emitSystemNoticeFromError(err);
      const msg = formatUserError(err, 'Stock adjustment failed.');
      showToast(msg, 'error');
      throw err;
    }
  };

  const handleSeedCatalog = async () => {
    try {
      const res = await seedProductsDatabaseApi(false);
      let initializedSettings = false;
      if (!databaseStatus?.settingsInitialized) {
        await saveStorefrontSettingsAdmin(DEFAULT_SETTINGS);
        initializedSettings = true;
      }
      await Promise.all([loadAdminData(), loadPublicData()]);
      if (res.seededCount > 0) {
        const suffix = initializedSettings ? ' and storefront settings' : '';
        showToast(
          `Saved ${res.seededCount} products${suffix} to Firestore (${res.totalInFirestore} total)`,
        );
      } else if (initializedSettings) {
        showToast('Storefront settings saved to Firestore');
      } else {
        showToast(
          `Database already seeded (${res.totalInFirestore} products in Firestore)`,
        );
      }
    } catch (err) {
      emitSystemNoticeFromError(err);
      const msg = formatUserError(err, 'Failed to seed products database.');
      setAdminError(msg);
      showToast(msg, 'error');
    }
  };

  const handleUpdateFulfillment = async (
    merchantReference: string,
    status: FulfillmentStatus,
    notes: string,
  ) => {
    await updateOrderFulfillmentAdmin(merchantReference, status, notes);
    if (status === 'Cancelled') {
      await updateStockReservationStatusAdmin(merchantReference, 'RELEASED');
    }
    await loadAdminData();
  };

  const deductOrderStockIfMissing = async (
    order: Order,
    paymentMethodLabel: string,
  ): Promise<{ deductedUnits: number; stockWarnings: string[] }> => {
    const merchantReference = order.merchantReference;
    const idempotencyTag = `[ORDER:${merchantReference}]`;
    let deductedUnits = 0;
    const stockWarnings: string[] = [];

    let latestProducts = adminProductsRef.current;
    try {
      const productsRes = await fetchAdminProductsApi();
      latestProducts = productsRes.products;
    } catch {
      // Fall back to latest in-memory snapshots if refresh momentarily fails
    }

    const productMap = new Map(latestProducts.map((p) => [p.id, p]));
    const qtyByTarget = new Map<
      string,
      { productId: string; variantSku?: string; quantity: number }
    >();

    for (const item of order.items) {
      if (!item.productId || item.quantity <= 0) continue;
      const product = productMap.get(item.productId);
      const itemSku = (item.sku || '').trim().toUpperCase();
      const isTrackedVariant = Boolean(
        product?.variantStock && itemSku && itemSku in product.variantStock,
      );
      const variantSku = isTrackedVariant ? itemSku : undefined;
      const key = `${item.productId}::${variantSku || ''}`;
      const prev = qtyByTarget.get(key);
      if (prev) {
        prev.quantity += item.quantity;
      } else {
        qtyByTarget.set(key, {
          productId: item.productId,
          variantSku,
          quantity: item.quantity,
        });
      }
    }

    const logsCache = new Map<string, InventoryLogEntry[]>();
    for (const target of qtyByTarget.values()) {
      const { productId, variantSku, quantity: orderedQty } = target;
      let productLogs = logsCache.get(productId);
      if (!productLogs) {
        productLogs = inventoryLogs.filter((l) => l.productId === productId);
        try {
          const scopedLogs = await fetchInventoryLogsApi(productId);
          productLogs = scopedLogs.logs;
        } catch {
          // Fall back to loaded snapshot if scoped query fails
        }
        logsCache.set(productId, productLogs);
      }

      const alreadyDeducted = productLogs.some(
        (log) =>
          log.productId === productId &&
          log.adjustmentType === 'SALE' &&
          log.reason.includes(idempotencyTag) &&
          (!variantSku || log.sku.toUpperCase() === variantSku.slice(0, 48)),
      );
      if (alreadyDeducted) continue;

      const product = productMap.get(productId);
      if (!product) {
        stockWarnings.push(`Product ${productId} was not found in catalog; stock not deducted.`);
        continue;
      }

      const currentStock =
        variantSku && product.variantStock
          ? Math.max(0, Math.round(product.variantStock[variantSku] ?? 0))
          : Math.max(0, Math.round(product.stock));
      const labelSku = variantSku || product.sku;
      const deductQty = Math.min(orderedQty, currentStock);
      if (deductQty <= 0) {
        stockWarnings.push(
          `${labelSku} is already at 0 stock (${orderedQty} ordered) — review allocation.`,
        );
        continue;
      }

      const reason = `Verified Pesapal order ${idempotencyTag} (${paymentMethodLabel || 'Pesapal'})`.slice(
        0,
        300,
      );
      try {
        await adjustInventoryApi({
          productId,
          ...(variantSku ? { variantSku } : {}),
          adjustmentType: 'SALE',
          quantityDelta: -deductQty,
          reason,
        });
        deductedUnits += deductQty;
        if (deductQty < orderedQty) {
          stockWarnings.push(
            `${labelSku}: deducted ${deductQty} of ${orderedQty} ordered (insufficient stock).`,
          );
        }
      } catch (err) {
        stockWarnings.push(
          `${labelSku}: ${formatUserError(err, 'could not deduct stock automatically.')}`,
        );
      }
    }

    const appliedPromoCode = (order.promoCode || '').trim().toUpperCase();
    const promoTag = `[PROMO_USED:${appliedPromoCode}]`;
    if (
      appliedPromoCode &&
      (order.discountKes ?? 0) > 0 &&
      !(order.notes || '').includes(promoTag)
    ) {
      try {
        const incremented = await incrementPromoUsageAdmin(appliedPromoCode);
        if (incremented) {
          const nextNotes = `${order.notes ? `${order.notes} ` : ''}${promoTag}`.slice(0, 500);
          await updateOrderFulfillmentAdmin(
            merchantReference,
            order.fulfillmentStatus,
            nextNotes,
          ).catch(() => {
            // Non-blocking: promo already incremented
          });
        } else {
          stockWarnings.push(
            `Promo code ${appliedPromoCode} was not incremented (missing or at limit).`,
          );
        }
      } catch (err) {
        stockWarnings.push(
          `Promo ${appliedPromoCode}: ${formatUserError(err, 'could not update usage count.')}`,
        );
      }
    }

    return { deductedUnits, stockWarnings };
  };

  const handleUpdatePayment = async (
    merchantReference: string,
    payment: {
      orderTrackingId: string;
      paymentStatus: PaymentStatus;
      paymentMethod: string;
      pesapalDescription: string;
    },
  ): Promise<{ deductedUnits: number; stockWarnings: string[] }> => {
    const existingOrder = adminOrders.find((o) => o.merchantReference === merchantReference);
    await updateOrderPaymentAdmin(merchantReference, payment);

    let deductedUnits = 0;
    let stockWarnings: string[] = [];

    // Idempotently deduct any missing [ORDER:<ref>] stock items whenever payment is COMPLETED
    // (recovers partial loops if an admin tab closed before every SKU finished deducting)
    if (payment.paymentStatus === 'COMPLETED' && existingOrder) {
      const res = await deductOrderStockIfMissing(existingOrder, payment.paymentMethod);
      deductedUnits = res.deductedUnits;
      stockWarnings = res.stockWarnings;
      await updateStockReservationStatusAdmin(merchantReference, 'CONSUMED');
    } else if (payment.paymentStatus === 'FAILED' || payment.paymentStatus === 'REVERSED') {
      await updateStockReservationStatusAdmin(merchantReference, 'RELEASED');
    }

    if (deductedUnits > 0) {
      await Promise.all([loadAdminData(), loadPublicData()]);
    } else {
      await loadAdminData();
    }

    return { deductedUnits, stockWarnings };
  };

  const handleRecoverOrderDeduction = async (
    merchantReference: string,
  ): Promise<{ deductedUnits: number; message: string }> => {
    const order = adminOrders.find((o) => o.merchantReference === merchantReference);
    if (!order) {
      return { deductedUnits: 0, message: 'Order not found.' };
    }
    const { deductedUnits, stockWarnings } = await deductOrderStockIfMissing(
      order,
      order.paymentMethod || 'Pesapal',
    );
    await updateStockReservationStatusAdmin(merchantReference, 'CONSUMED');
    await Promise.all([loadAdminData(), loadPublicData()]);

    if (deductedUnits > 0) {
      const warnText = stockWarnings.length ? ` Warnings: ${stockWarnings.join(' · ')}` : '';
      showToast(`Deducted ${deductedUnits} unit(s) for ${merchantReference}`);
      return {
        deductedUnits,
        message: `Synced ${deductedUnits} missed unit${deductedUnits === 1 ? '' : 's'} into inventory.${warnText}`,
      };
    }
    return {
      deductedUnits: 0,
      message: stockWarnings.length
        ? `Stock check warnings: ${stockWarnings.join(' · ')}`
        : 'All items in this order are already deducted in inventory logs.',
    };
  };

  const handleReleaseOrderHold = async (merchantReference: string): Promise<void> => {
    await updateStockReservationStatusAdmin(merchantReference, 'RELEASED');
    showToast(`Released checkout stock hold for ${merchantReference}`);
  };

  const handleRestockOrderItems = async (
    merchantReference: string,
  ): Promise<{ restockedUnits: number; message: string }> => {
    const order = adminOrders.find((o) => o.merchantReference === merchantReference);
    if (!order) {
      return { restockedUnits: 0, message: 'Order not found.' };
    }

    const saleTag = `[ORDER:${merchantReference}]`;
    const returnTag = `[RESTOCK:${merchantReference}]`;
    const productIds = Array.from(
      new Set(order.items.map((item) => item.productId).filter(Boolean)),
    );

    let latestProducts = adminProductsRef.current;
    try {
      const productsRes = await fetchAdminProductsApi();
      latestProducts = productsRes.products;
    } catch {
      // Fall back to current snapshot if refresh momentarily fails
    }
    const productMap = new Map(latestProducts.map((p) => [p.id, p]));

    let restockedUnits = 0;
    const notes: string[] = [];

    for (const productId of productIds) {
      let productLogs: InventoryLogEntry[] = inventoryLogs.filter((l) => l.productId === productId);
      try {
        const scopedLogs = await fetchInventoryLogsApi(productId);
        productLogs = scopedLogs.logs;
      } catch {
        // Fall back to loaded snapshot
      }

      const matchingSales = productLogs.filter(
        (log) => log.adjustmentType === 'SALE' && log.reason.includes(saleTag),
      );
      if (matchingSales.length === 0) continue;

      const product = productMap.get(productId);
      const deductedBySku = new Map<string, number>();
      for (const log of matchingSales) {
        const logSku = (log.sku || '').trim().toUpperCase();
        deductedBySku.set(logSku, (deductedBySku.get(logSku) || 0) + Math.abs(log.delta));
      }

      for (const [logSku, qty] of deductedBySku.entries()) {
        if (qty <= 0) continue;
        const alreadyRestocked = productLogs.some(
          (log) =>
            log.adjustmentType === 'RETURN' &&
            log.reason.includes(returnTag) &&
            (deductedBySku.size === 1 || (log.sku || '').trim().toUpperCase() === logSku),
        );
        if (alreadyRestocked) {
          notes.push(`${logSku || productId} already restocked`);
          continue;
        }

        const isTrackedVariant = Boolean(
          product?.variantStock && logSku && logSku in product.variantStock,
        );

        try {
          await adjustInventoryApi({
            productId,
            ...(isTrackedVariant ? { variantSku: logSku } : {}),
            adjustmentType: 'RETURN',
            quantityDelta: qty,
            reason: `Returned stock for ${order.paymentStatus}/${order.fulfillmentStatus} order ${returnTag}`.slice(
              0,
              300,
            ),
          });
          restockedUnits += qty;
        } catch (err) {
          notes.push(`${logSku || productId}: ${formatUserError(err, 'could not restock.')}`);
        }
      }
    }

    if (restockedUnits > 0) {
      await Promise.all([loadAdminData(), loadPublicData()]);
      showToast(`Restocked ${restockedUnits} unit(s) for ${merchantReference}`);
      return {
        restockedUnits,
        message: `Restocked ${restockedUnits} unit${restockedUnits === 1 ? '' : 's'} back into inventory.${notes.length ? ` Note: ${notes.join('; ')}.` : ''}`,
      };
    }

    return {
      restockedUnits: 0,
      message: notes.length
        ? `No units restocked (${notes.join('; ')}).`
        : 'No deducted SALE entries were found for this order (already restocked or never deducted).',
    };
  };

  const handleSaveSettings = async (next: StorefrontSettings) => {
    await saveStorefrontSettingsAdmin(next);
    setSettings(next);
  };

  // ---------- Route Rendering ----------
  const isAdminRoute = path.startsWith('/admin');

  if (isAdminRoute) {
    if (!authReady || !adminChecked) {
      return (
        <div className="min-h-screen bg-obsidian-950 flex items-center justify-center text-sm text-zinc-600 dark:text-zinc-400">
          Checking admin session...
        </div>
      );
    }

    if (adminCheckError && user) {
      return (
        <div className="min-h-screen bg-obsidian-950 flex flex-col items-center justify-center px-4 py-12">
          <div className="w-full max-w-md bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 space-y-5 text-center">
            <WifiOff className="w-8 h-8 text-gold-400 mx-auto" />
            <div className="space-y-2">
              <h1 className="font-display text-xl text-zinc-900 dark:text-white">Unable to Verify Admin Session</h1>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">{adminCheckError}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void verifyUserAdminStatus(user)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSessionExpiredSignIn()}
                className="px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 cursor-pointer"
              >
                Sign in again
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (path === '/admin/login') {
      return (
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="min-h-screen bg-obsidian-950 flex items-center justify-center text-sm text-zinc-600 dark:text-zinc-400">
                Loading admin sign-in...
              </div>
            }
          >
            <AdminLogin
              unauthorizedEmail={user && user.emailVerified && !isAdminAuthorized ? user.email : null}
              unverifiedEmail={user && !user.emailVerified ? user.email : null}
              onSuccess={() => {
                setAdminCheckError('');
                setIsAdminAuthorized(true);
                const dest = pendingAdminPathRef.current || '/admin';
                pendingAdminPathRef.current = null;
                navigate(dest, { replace: true });
              }}
              onBackToStore={() => navigate('/')}
            />
          </Suspense>
        </ErrorBoundary>
      );
    }

    if (!user || !isAdminAuthorized) {
      return (
        <div className="min-h-screen bg-obsidian-950 flex items-center justify-center text-sm text-zinc-600 dark:text-zinc-400">
          Redirecting to admin sign-in...
        </div>
      );
    }

    const editProductsMatch = path.match(/^\/admin\/products\/([^/]+)$/);
    const editInventoryMatch = path.match(/^\/admin\/inventory\/([^/]+)$/);
    const isNewProductRoute = path === '/admin/products/new' || path === '/admin/inventory/new';
    const rawEditId = editProductsMatch?.[1] || editInventoryMatch?.[1] || null;
    const editingId = rawEditId && rawEditId !== 'new' ? rawEditId : null;
    const editingProduct = editingId
      ? adminProducts.find((p) => p.id === editingId)
      : undefined;

    return (
      <ErrorBoundary>
        <Suspense
          fallback={
            <div className="min-h-screen bg-obsidian-950 flex items-center justify-center text-sm text-zinc-600 dark:text-zinc-400">
              Loading admin workspace...
            </div>
          }
        >
        <AdminLayout
          currentPath={path}
          userEmail={user.email}
          onNavigate={navigate}
          onBackToStore={() => navigate('/')}
          onAfterSignOut={resetAdminState}
        >
          {systemNotice && (
            <SystemNoticeBanner
              notice={systemNotice}
              onSignInAgain={handleSessionExpiredSignIn}
              onDismiss={() => setSystemNotice(null)}
              compact
            />
          )}

          {fallbackNotice.settings && (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-gold-500/10 border border-gold-500/35 text-xs text-gold-100"
            >
              <div className="flex items-center gap-2 min-w-0">
                <WifiOff className="w-4 h-4 text-gold-400 shrink-0" />
                <span>
                  Showing default storefront settings because live settings could not be loaded.
                </span>
              </div>
              <button
                type="button"
                onClick={loadAdminData}
                disabled={loadingAdminData}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-gold-500/50 text-gold-200 font-medium hover:bg-gold-500/15 disabled:opacity-60 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${loadingAdminData ? 'animate-spin' : ''}`} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {adminError && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200"
            >
              <span>{adminError}</span>
              <button
                type="button"
                onClick={loadAdminData}
                disabled={loadingAdminData}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-rose-400/40 text-rose-900 dark:text-rose-100 font-medium hover:bg-rose-500/20 disabled:opacity-60 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${loadingAdminData ? 'animate-spin' : ''}`} />
                <span>Retry</span>
              </button>
            </div>
          )}

          <Suspense
            fallback={
              <div className="p-8 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 text-sm text-zinc-600 dark:text-zinc-400">
                Loading section...
              </div>
            }
          >
          {isNewProductRoute ? (
            <ErrorBoundary variant="section" sectionName="Add Product" resetKey={path}>
              <AdminProductForm
                duplicateFrom={duplicateSource}
                allProducts={adminProducts}
                onSave={handleSaveProduct}
                onCancel={() => {
                  setDuplicateSource(undefined);
                  navigate('/admin/products');
                }}
              />
            </ErrorBoundary>
          ) : editingId ? (
            editingProduct ? (
              <ErrorBoundary variant="section" sectionName="Edit Product" resetKey={path}>
                <AdminProductForm
                  existingProduct={editingProduct}
                  allProducts={adminProducts}
                  onSave={handleSaveProduct}
                  onCancel={() => navigate('/admin/products')}
                />
              </ErrorBoundary>
            ) : loadingAdminData ? (
              <div className="p-8 bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-600 dark:text-zinc-400">
                Loading product details...
              </div>
            ) : (
              <div className="p-8 bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-700 dark:text-zinc-300">
                Product not found.{' '}
                <button
                  type="button"
                  onClick={() => navigate('/admin/products')}
                  className="text-gold-300 underline cursor-pointer"
                >
                  Return to Products
                </button>
              </div>
            )
          ) : path.startsWith('/admin/products') ? (
            <ErrorBoundary variant="section" sectionName="Products" resetKey={path}>
              <AdminProducts
                products={adminProducts}
                databaseStatus={databaseStatus}
                loading={loadingAdminData}
                onNewProduct={() => {
                  setDuplicateSource(undefined);
                  navigate('/admin/products/new');
                }}
                onEditProduct={(id) => {
                  setDuplicateSource(undefined);
                  navigate(`/admin/products/${id}`);
                }}
                onDuplicateProduct={(product) => {
                  setDuplicateSource(product);
                  navigate('/admin/products/new');
                }}
                onQuickAdjustStock={async (productId, newStock, currentStock) => {
                  const delta = newStock - currentStock;
                  if (delta === 0) return;
                  await handleAdjustInventory({
                    productId,
                    adjustmentType: 'CORRECTION',
                    quantityDelta: delta,
                    reason: `Inline stock edit (${currentStock} → ${newStock})`,
                  });
                }}
                onViewLive={(slug) => navigate(`/products/${slug}`)}
                onUpdateProduct={handleQuickProductUpdate}
                onArchiveProduct={handleArchiveProduct}
                onSeedCatalog={handleSeedCatalog}
                onProductsImported={async () => {
                  await Promise.all([loadAdminData(), loadPublicData()]);
                }}
                onNotify={showToast}
              />
            </ErrorBoundary>
          ) : path.startsWith('/admin/inventory') ? (
            <ErrorBoundary variant="section" sectionName="Inventory" resetKey={path}>
              <AdminInventory
                products={adminProducts}
                logs={inventoryLogs}
                activeReservations={activeReservations}
                loading={loadingAdminData}
                onAdjustStock={handleAdjustInventory}
                onUpdateThreshold={(productId, lowStockThreshold) =>
                  handleQuickProductUpdate(productId, { lowStockThreshold })
                }
                onNotify={showToast}
              />
            </ErrorBoundary>
          ) : path.startsWith('/admin/orders') ? (
            <ErrorBoundary variant="section" sectionName="Orders" resetKey={path}>
              <AdminOrders
                orders={adminOrders}
                activeReservations={activeReservations}
                onUpdateFulfillment={handleUpdateFulfillment}
                onUpdatePayment={handleUpdatePayment}
                onRecoverOrderDeduction={handleRecoverOrderDeduction}
                onReleaseOrderHold={handleReleaseOrderHold}
                onRestockOrderItems={handleRestockOrderItems}
                onEmailOrder={(order) => {
                  setEmailDraft(buildOrderEmailDraft(order));
                  navigate('/admin/gmail');
                }}
              />
            </ErrorBoundary>
          ) : path.startsWith('/admin/customers') || path.startsWith('/admin/crm') ? (
            <ErrorBoundary variant="section" sectionName="Customers & CRM" resetKey={path}>
              <AdminCustomers
                orders={adminOrders}
                inventoryLogs={inventoryLogs}
                loading={loadingAdminData}
                onEmailCustomer={(email, name) => {
                  setEmailDraft({
                    to: email,
                    subject: `Thank you for choosing HaibaHair, ${name}`,
                    body: `Hello ${name},\n\nThank you for shopping with HaibaHair (haibahair.co.ke). Let us know if we can help with care tips or your next unit.\n\nWarm regards,\nHaibaHair Mombasa`,
                  });
                  navigate('/admin/gmail');
                }}
                onOpenOrders={() => navigate('/admin/orders')}
                onNotify={showToast}
              />
            </ErrorBoundary>
          ) : path.startsWith('/admin/promotions') ? (
            <ErrorBoundary variant="section" sectionName="Promotions" resetKey={path}>
              <AdminPromotions onNotify={showToast} />
            </ErrorBoundary>
          ) : path.startsWith('/admin/reviews') ? (
            <ErrorBoundary variant="section" sectionName="Reviews" resetKey={path}>
              <AdminReviews onNotify={showToast} />
            </ErrorBoundary>
          ) : path.startsWith('/admin/gmail') ? (
            <ErrorBoundary variant="section" sectionName="Gmail" resetKey={path}>
              <AdminGmail
                orders={adminOrders}
                initialDraft={emailDraft}
                onConsumeDraft={() => setEmailDraft(null)}
                onNotify={showToast}
              />
            </ErrorBoundary>
          ) : path.startsWith('/admin/privacy') ? (
            <ErrorBoundary variant="section" sectionName="Data Protection" resetKey={path}>
              <AdminDataProtection
                orders={adminOrders}
                onOrdersChanged={loadAdminData}
                onNotify={showToast}
              />
            </ErrorBoundary>
          ) : path.startsWith('/admin/settings') ? (
            <ErrorBoundary variant="section" sectionName="Settings" resetKey={path}>
              <AdminSettings settings={settings} onSaveSettings={handleSaveSettings} />
            </ErrorBoundary>
          ) : (
            <ErrorBoundary variant="section" sectionName="Overview" resetKey={path}>
              <AdminOverview
                products={adminProducts}
                orders={adminOrders}
                databaseStatus={databaseStatus}
                loading={loadingAdminData}
                onNavigate={navigate}
                onQuickRestock={(productId, delta) =>
                  handleAdjustInventory({
                    productId,
                    adjustmentType: 'RESTOCK',
                    quantityDelta: delta,
                    reason: 'One-click restock from Dashboard',
                  })
                }
                onSeedCatalog={handleSeedCatalog}
              />
            </ErrorBoundary>
          )}
          </Suspense>
        </AdminLayout>
        </Suspense>
        <OfflineIndicator routePath={path} />
        <SWUpdateToast />
        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-xl ${
              toast.tone === 'error'
                ? 'bg-rose-50 dark:bg-rose-950 border-rose-500/45 text-rose-900 dark:text-rose-100'
                : 'bg-obsidian-900 border-gold-500/40 text-zinc-900 dark:text-white'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-gold-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        )}
      </ErrorBoundary>
    );
  }

  // Storefront Routes
  const productMatch = path.match(/^\/products\/([^/]+)$/);
  const matchedSlug = productMatch?.[1] || '';
  const publicMatch = matchedSlug
    ? publicProducts.find((p) => p.slug === matchedSlug)
    : undefined;
  const adminPreviewRecord =
    !publicMatch && matchedSlug && isAdminAuthorized
      ? adminProducts.find((p) => p.slug === matchedSlug)
      : undefined;
  const activeProduct =
    publicMatch || (adminPreviewRecord ? commerceToStoreProduct(adminPreviewRecord) : undefined);
  const isDraftPreview = Boolean(adminPreviewRecord && (!activeProduct?.published || activeProduct?.archived));

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-obsidian-950 text-zinc-900 dark:text-white">
        <StoreHeader
          currentPath={path}
          selectedCategory={selectedCategory}
          cartCount={cartCount}
          wishlistCount={wishlistProducts.length}
          accountSignedIn={Boolean(user)}
          accountLabel={
            (userProfile?.displayName || user?.displayName || '')
              .trim()
              .split(/\s+/)[0] || undefined
          }
          settings={settings}
          onNavigate={navigate}
          onOpenCart={() => setCartOpen(true)}
          onOpenWishlist={() => setWishlistOpen(true)}
          onSelectCategory={setSelectedCategory}
        />

        {systemNotice && systemNotice.type === 'QUOTA_EXCEEDED' && (
          <SystemNoticeBanner
            notice={systemNotice}
            onSignInAgain={handleSessionExpiredSignIn}
            onDismiss={() => setSystemNotice(null)}
          />
        )}

        {(fallbackNotice.products || fallbackNotice.settings) && (
          <div
            role="status"
            className="bg-obsidian-900 border-b border-gold-500/35 px-4 sm:px-6 lg:px-8 py-2.5"
          >
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5 text-xs text-gold-100">
              <div className="flex items-center gap-2 min-w-0">
                <WifiOff className="w-4 h-4 text-gold-400 shrink-0" />
                <span>
                  {fallbackNotice.products && fallbackNotice.settings
                    ? 'Showing starter catalog & settings — live store data could not be reached. Prices and stock may be out of date.'
                    : fallbackNotice.products
                    ? 'Showing starter catalog — live inventory could not be reached. Prices and stock may be out of date.'
                    : 'Showing default delivery settings — live settings could not be loaded.'}
                </span>
              </div>
              <button
                type="button"
                onClick={loadPublicData}
                disabled={loadingPublic}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-gold-500/50 text-gold-200 font-medium hover:bg-gold-500/15 disabled:opacity-60 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${loadingPublic ? 'animate-spin' : ''}`} />
                <span>Retry</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex-1">
          {productMatch ? (
            <ProductDetailPage
              product={activeProduct}
              allProducts={publicProducts}
              settings={settings}
              cartQtyForProduct={activeProduct ? getProductQtyInCart(activeProduct.id) : 0}
              getSkuQtyInCart={getSkuQtyInCart}
              wishlistIds={wishlistIds}
              isPreview={isDraftPreview}
              onBack={() => navigate('/')}
              onBackToAdmin={isAdminAuthorized ? () => navigate('/admin/products') : undefined}
              onSearchTag={(tag) => {
                setSelectedCategory('All');
                setStorefrontSearch(tag);
                navigate('/');
              }}
              onViewProduct={(slug) => navigate(`/products/${slug}`)}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              onProductSynced={handleProductSynced}
            />
          ) : path === '/cart' ? (
            <CartPage
              items={cartItems}
              settings={settings}
              onUpdateQty={handleUpdateCartQty}
              onRemove={handleRemoveFromCart}
              onContinueShopping={() => navigate('/')}
              onCheckout={() => navigate('/checkout')}
            />
          ) : path === '/checkout/callback' ? (
            <CheckoutCallbackPage
              settings={settings}
              onContinueShopping={() => navigate('/')}
              onTrackOrder={() => navigate('/track')}
              onPaymentCompleted={() => {
                handleClearCart();
                void loadPublicData();
              }}
            />
          ) : path === '/checkout' ? (
            <CheckoutPage
              items={cartItems}
              settings={settings}
              userProfile={userProfile}
              onBackToCart={() => navigate('/cart')}
              onOrderCreated={() => {
                if (isAdminAuthorized) loadAdminData();
              }}
              onClearCart={handleClearCart}
              onApplyCartRecovery={handleApplyCartRecovery}
              onTrackOrder={() => navigate('/track')}
            />
          ) : path === '/account' ||
            path === '/profile' ||
            path === '/login' ||
            path === '/signup' ? (
            <Suspense
              fallback={
                <div className="max-w-lg mx-auto px-4 py-20 text-center text-sm text-zinc-600 dark:text-zinc-400">
                  Loading account...
                </div>
              }
            >
              <AccountPage
                initialAuthMode={path === '/signup' ? 'signup' : 'login'}
                authUser={user}
                authReady={authReady}
                userProfile={userProfile}
                settings={settings}
                onProfileUpdated={setUserProfile}
                onNavigate={navigate}
                onNotify={showToast}
              />
            </Suspense>
          ) : path === '/track' ? (
            <TrackOrderPage settings={settings} onBack={() => navigate('/')} />
          ) : path === '/shipping' ||
            path === '/returns' ||
            path === '/privacy' ||
            path === '/terms' ? (
            <InfoPages
              page={path.slice(1) as 'shipping' | 'returns' | 'privacy' | 'terms'}
              settings={settings}
              onBackToShop={() => navigate('/')}
            />
          ) : path === '/' ? (
            <StorefrontHome
              products={publicProducts}
              settings={settings}
              selectedCategory={selectedCategory}
              searchQuery={storefrontSearch}
              onSearchChange={setStorefrontSearch}
              wishlistIds={wishlistIds}
              onSelectCategory={setSelectedCategory}
              onViewProduct={(slug) => navigate(`/products/${slug}`)}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              getProductQtyInCart={getProductQtyInCart}
              getSkuQtyInCart={getSkuQtyInCart}
              loading={loadingPublic}
            />
          ) : (
            <InfoPages
              page="not-found"
              settings={settings}
              onBackToShop={() => navigate('/')}
            />
          )}
        </div>

        <StoreFooter settings={settings} onNavigate={navigate} />

        <CartDrawer
          open={cartOpen}
          items={cartItems}
          settings={settings}
          onClose={() => setCartOpen(false)}
          onUpdateQty={handleUpdateCartQty}
          onRemove={handleRemoveFromCart}
          onViewCartPage={() => {
            setCartOpen(false);
            navigate('/cart');
          }}
          onCheckout={() => {
            setCartOpen(false);
            navigate('/checkout');
          }}
        />

        <WishlistDrawer
          open={wishlistOpen}
          products={wishlistProducts}
          onClose={() => setWishlistOpen(false)}
          onViewProduct={(slug) => navigate(`/products/${slug}`)}
          onAddToCart={handleAddToCart}
          onAddAllToCart={handleAddAllWishlistToCart}
          onRemove={handleRemoveFromWishlist}
          onClearAll={handleClearWishlist}
        />

        <OfflineIndicator
          avoidBottomBar={Boolean(productMatch)}
          routePath={path}
        />
        <SWUpdateToast />

        <ConsentBanner
          onOpenPrivacyPolicy={() => navigate('/privacy')}
          avoidBottomBar={Boolean(productMatch)}
        />

        {toast && (
          <div
            className={`fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-xl max-w-[calc(100vw-2rem)] ${
              toast.tone === 'error'
                ? 'bg-rose-50 dark:bg-rose-950 border-rose-500/45 text-rose-900 dark:text-rose-100'
                : 'bg-obsidian-900 border-gold-500/40 text-zinc-900 dark:text-white'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-gold-400 shrink-0" />
            )}
            <span className="truncate">{toast.message}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.onAction;
                  setToast(null);
                  fn?.();
                }}
                className="ml-1 px-2.5 py-1 rounded bg-gold-500 text-[#09090B] text-[11px] font-semibold hover:bg-gold-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
