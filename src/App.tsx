import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertCircle, Check } from 'lucide-react';
import { AdminGmail, type GmailDraft } from './components/admin/AdminGmail';
import { AdminInventory } from './components/admin/AdminInventory';
import { AdminLayout } from './components/admin/AdminLayout';
import { AdminLogin } from './components/admin/AdminLogin';
import { AdminOrders } from './components/admin/AdminOrders';
import { AdminOverview } from './components/admin/AdminOverview';
import { AdminProductForm } from './components/admin/AdminProductForm';
import { AdminProducts } from './components/admin/AdminProducts';
import { AdminSettings } from './components/admin/AdminSettings';
import { CartDrawer } from './components/CartDrawer';
import { CartPage } from './components/CartPage';
import { CheckoutCallbackPage } from './components/CheckoutCallbackPage';
import { CheckoutPage } from './components/CheckoutPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProductDetailPage } from './components/ProductDetailPage';
import { StoreFooter } from './components/StoreFooter';
import { StoreHeader } from './components/StoreHeader';
import { StorefrontHome } from './components/StorefrontHome';
import { WishlistDrawer } from './components/WishlistDrawer';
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
import { buildOrderEmailDraft } from './lib/gmailApi';
import { DEFAULT_SETTINGS, INITIAL_PRODUCTS } from './lib/seedData';
import {
  checkIsAuthorizedAdmin,
  fetchOrdersAdmin,
  fetchStorefrontSettings,
  saveStorefrontSettingsAdmin,
  updateOrderFulfillmentAdmin,
  updateOrderPaymentAdmin,
} from './lib/storeService';
import {
  getDefaultVariantSelection,
  getProductVariantConfig,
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
  FulfillmentStatus,
  Order,
  PaymentStatus,
  Product,
  StorefrontSettings,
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

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname || '/');
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Public storefront state
  const [publicProducts, setPublicProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [settings, setSettings] = useState<StorefrontSettings>(DEFAULT_SETTINGS);
  const [loadingPublic, setLoadingPublic] = useState(true);

  // Cart & wishlist state
  const [cartEntries, setCartEntries] = useState<StoredCartEntry[]>(readInitialCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<string[]>(readInitialWishlist);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  // Auth & Admin state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdminAuthorized, setIsAdminAuthorized] = useState(false);
  const [adminChecked, setAdminChecked] = useState(false);
  const [adminProducts, setAdminProducts] = useState<CommerceProduct[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLogEntry[]>([]);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus | null>(null);
  const [loadingAdminData, setLoadingAdminData] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [emailDraft, setEmailDraft] = useState<GmailDraft | null>(null);

  const navigate = useCallback((nextPath: string) => {
    const clean = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (window.location.pathname + window.location.search !== clean) {
      window.history.pushState({}, '', clean);
    }
    const urlObj = new URL(clean, window.location.origin);
    setPath(urlObj.pathname);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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

  // Load public catalog dynamically from REST API (/api/products) & settings from Firestore
  const loadPublicData = useCallback(async () => {
    setLoadingPublic(true);
    try {
      const [apiRes, remoteSettings] = await Promise.all([
        fetchPublicProductsApi({ limit: 100 }).catch(() => null),
        fetchStorefrontSettings(),
      ]);
      if (apiRes && Array.isArray(apiRes.products)) {
        setPublicProducts(
          apiRes.products.map((item) => {
            const mapped = commerceToStoreProduct(item);
            return mapped.imageUrl
              ? mapped
              : { ...mapped, imageUrl: STARTER_IMAGE_BY_ID.get(mapped.id) || '' };
          }),
        );
      } else {
        setPublicProducts(INITIAL_PRODUCTS);
      }
      setSettings(remoteSettings);
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  useEffect(() => {
    loadPublicData();
  }, [loadPublicData]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const ok = await checkIsAuthorizedAdmin(nextUser.uid, nextUser.email);
        setIsAdminAuthorized(ok);
      } else {
        setIsAdminAuthorized(false);
      }
      setAdminChecked(true);
    });
    return unsub;
  }, []);

  // Load admin data from protected REST APIs & Firestore once authorized
  const loadAdminData = useCallback(async () => {
    if (!isAdminAuthorized) return;
    setLoadingAdminData(true);
    setAdminError('');
    try {
      const [prodRes, logRes, dbStatus, ords, cfg] = await Promise.all([
        fetchAdminProductsApi(),
        fetchInventoryLogsApi(),
        fetchDatabaseStatusApi(),
        fetchOrdersAdmin(),
        fetchStorefrontSettings(),
      ]);
      setAdminProducts(prodRes.products);
      setInventoryLogs(logRes.logs);
      setDatabaseStatus(dbStatus);
      setAdminOrders(ords);
      setSettings(cfg);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Could not load admin data.');
    } finally {
      setLoadingAdminData(false);
    }
  }, [isAdminAuthorized]);

  useEffect(() => {
    if (path.startsWith('/admin') && path !== '/admin/login' && isAdminAuthorized) {
      loadAdminData();
    }
  }, [path, isAdminAuthorized, loadAdminData]);

  // Persist cart IDs/quantities
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartEntries));
    } catch {
      // ignore storage errors
    }
  }, [cartEntries]);

  // Persist wishlist IDs
  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {
      // ignore storage errors
    }
  }, [wishlistIds]);

  const showToast = (message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 2600);
  };

  // Resolve cart items against live product catalog
  const cartItems: CartItem[] = cartEntries
    .map((entry): CartItem | null => {
      const product = publicProducts.find((p) => p.id === entry.productId && !p.archived);
      if (!product || product.stock <= 0) return null;
      return {
        cartKey: entry.cartKey,
        product,
        quantity: Math.min(entry.quantity, product.stock),
        variantLabel: entry.variantLabel,
        unitPriceKes: entry.unitPriceKes ?? product.priceKes,
        sku: entry.sku ?? product.sku,
      };
    })
    .filter((i): i is CartItem => i !== null);

  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);

  const getProductQtyInCart = (productId: string) =>
    cartEntries
      .filter((e) => e.productId === productId)
      .reduce((sum, e) => sum + e.quantity, 0);

  const handleAddToCart = (product: Product, qty = 1, variant?: SelectedVariant) => {
    if (product.stock <= 0) return;
    const config = variant ? null : getProductVariantConfig(product);
    const defaults = getDefaultVariantSelection(config);
    const resolved =
      variant || resolveSelectedVariant(product, config, defaults.primaryId, defaults.secondaryId);

    setCartEntries((prev) => {
      const totalExistingForProduct = prev
        .filter((e) => e.productId === product.id)
        .reduce((sum, e) => sum + e.quantity, 0);
      const remaining = Math.max(0, product.stock - totalExistingForProduct);
      if (remaining <= 0) return prev;
      const toAdd = Math.min(qty, remaining);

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
    });
    const labelSuffix = resolved.variantLabel ? ` (${resolved.variantLabel})` : '';
    showToast(`Added ${product.title}${labelSuffix} to bag`);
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
      const otherQty = prev
        .filter((e) => e.productId === target.productId && e.cartKey !== cartKey)
        .reduce((sum, e) => sum + e.quantity, 0);
      const maxForEntry = product ? Math.max(0, product.stock - otherQty) : nextQty;
      const clamped = Math.min(nextQty, maxForEntry);
      if (clamped <= 0) return prev.filter((e) => e.cartKey !== cartKey);
      return prev.map((e) => (e.cartKey === cartKey ? { ...e, quantity: clamped } : e));
    });
  };

  const handleRemoveFromCart = (cartKey: string) => {
    setCartEntries((prev) => prev.filter((e) => e.cartKey !== cartKey));
  };

  const handleClearCart = () => setCartEntries([]);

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
      navigate('/admin/products');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save product.';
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
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleArchiveProduct = async (id: string) => {
    try {
      await archiveAdminProductApi(id);
      await Promise.all([loadAdminData(), loadPublicData()]);
      showToast('Product archived and removed from storefront');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Archive failed.', 'error');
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
      const msg = err instanceof Error ? err.message : 'Stock adjustment failed.';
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
      const msg = err instanceof Error ? err.message : 'Failed to seed products database.';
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
    await loadAdminData();
  };

  const handleUpdatePayment = async (
    merchantReference: string,
    payment: {
      orderTrackingId: string;
      paymentStatus: PaymentStatus;
      paymentMethod: string;
      pesapalDescription: string;
    },
  ) => {
    await updateOrderPaymentAdmin(merchantReference, payment);
    await loadAdminData();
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
        <div className="min-h-screen bg-obsidian-950 flex items-center justify-center text-sm text-zinc-400">
          Checking admin session...
        </div>
      );
    }

    if (path === '/admin/login' || !user || !isAdminAuthorized) {
      return (
        <ErrorBoundary>
          <AdminLogin
            unauthorizedEmail={user && !isAdminAuthorized ? user.email : null}
            onSuccess={() => {
              setIsAdminAuthorized(true);
              navigate('/admin');
            }}
            onBackToStore={() => navigate('/')}
          />
        </ErrorBoundary>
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
        <AdminLayout
          currentPath={path}
          userEmail={user.email}
          onNavigate={navigate}
          onBackToStore={() => navigate('/')}
        >
          {adminError && (
            <div className="mb-6 p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200">
              {adminError}
            </div>
          )}

          {isNewProductRoute ? (
            <AdminProductForm
              allProducts={adminProducts}
              onSave={handleSaveProduct}
              onCancel={() => navigate('/admin/products')}
            />
          ) : editingId ? (
            editingProduct ? (
              <AdminProductForm
                existingProduct={editingProduct}
                allProducts={adminProducts}
                onSave={handleSaveProduct}
                onCancel={() => navigate('/admin/products')}
              />
            ) : (
              <div className="p-8 bg-obsidian-900 border border-zinc-800 rounded-xl text-sm text-zinc-300">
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
            <AdminProducts
              products={adminProducts}
              databaseStatus={databaseStatus}
              loading={loadingAdminData}
              onNewProduct={() => navigate('/admin/products/new')}
              onEditProduct={(id) => navigate(`/admin/products/${id}`)}
              onViewLive={(slug) => navigate(`/products/${slug}`)}
              onUpdateProduct={handleQuickProductUpdate}
              onArchiveProduct={handleArchiveProduct}
              onSeedCatalog={handleSeedCatalog}
              onProductsImported={async () => {
                await Promise.all([loadAdminData(), loadPublicData()]);
              }}
              onNotify={showToast}
            />
          ) : path.startsWith('/admin/inventory') ? (
            <AdminInventory
              products={adminProducts}
              logs={inventoryLogs}
              loading={loadingAdminData}
              onAdjustStock={handleAdjustInventory}
              onUpdateThreshold={(productId, lowStockThreshold) =>
                handleQuickProductUpdate(productId, { lowStockThreshold })
              }
            />
          ) : path.startsWith('/admin/orders') ? (
            <AdminOrders
              orders={adminOrders}
              onUpdateFulfillment={handleUpdateFulfillment}
              onUpdatePayment={handleUpdatePayment}
              onEmailOrder={(order) => {
                setEmailDraft(buildOrderEmailDraft(order));
                navigate('/admin/gmail');
              }}
            />
          ) : path.startsWith('/admin/gmail') ? (
            <AdminGmail
              orders={adminOrders}
              initialDraft={emailDraft}
              onConsumeDraft={() => setEmailDraft(null)}
              onNotify={showToast}
            />
          ) : path.startsWith('/admin/settings') ? (
            <AdminSettings settings={settings} onSaveSettings={handleSaveSettings} />
          ) : (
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
          )}
        </AdminLayout>
        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-xl ${
              toast.tone === 'error'
                ? 'bg-rose-950 border-rose-500/45 text-rose-100'
                : 'bg-obsidian-900 border-gold-500/40 text-white'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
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
  const activeProduct = productMatch
    ? publicProducts.find((p) => p.slug === productMatch[1])
    : undefined;

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#09090B] text-white">
        <StoreHeader
          currentPath={path}
          cartCount={cartCount}
          wishlistCount={wishlistProducts.length}
          settings={settings}
          onNavigate={navigate}
          onOpenCart={() => setCartOpen(true)}
          onOpenWishlist={() => setWishlistOpen(true)}
          onSelectCategory={setSelectedCategory}
        />

        <div className="flex-1">
          {productMatch ? (
            <ProductDetailPage
              product={activeProduct}
              allProducts={publicProducts}
              settings={settings}
              cartQtyForProduct={activeProduct ? getProductQtyInCart(activeProduct.id) : 0}
              wishlistIds={wishlistIds}
              onBack={() => navigate('/')}
              onViewProduct={(slug) => navigate(`/products/${slug}`)}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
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
            <CheckoutCallbackPage onContinueShopping={() => navigate('/')} />
          ) : path === '/checkout' ? (
            <CheckoutPage
              items={cartItems}
              settings={settings}
              onBackToCart={() => navigate('/cart')}
              onOrderCreated={() => {
                if (isAdminAuthorized) loadAdminData();
              }}
              onClearCart={handleClearCart}
            />
          ) : (
            <StorefrontHome
              products={publicProducts}
              settings={settings}
              selectedCategory={selectedCategory}
              wishlistIds={wishlistIds}
              onSelectCategory={setSelectedCategory}
              onViewProduct={(slug) => navigate(`/products/${slug}`)}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              loading={loadingPublic}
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

        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-xl ${
              toast.tone === 'error'
                ? 'bg-rose-950 border-rose-500/45 text-rose-100'
                : 'bg-obsidian-900 border-gold-500/40 text-white'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-gold-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
