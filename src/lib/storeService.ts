import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  deleteDoc,
  orderBy,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_SETTINGS, INITIAL_PRODUCTS } from './seedData';
import type { FulfillmentStatus, Order, PaymentStatus, Product, StorefrontSettings } from './types';

function cleanProductPayload(p: Product) {
  return {
    id: p.id,
    title: p.title.trim().slice(0, 120),
    slug: p.slug.trim().slice(0, 140),
    sku: p.sku.trim().toUpperCase().slice(0, 48),
    category: p.category.trim().slice(0, 60),
    tags: p.tags.slice(0, 10).map((t) => t.trim().toLowerCase().slice(0, 40)).filter(Boolean),
    priceKes: Math.max(0, Math.round(Number(p.priceKes) || 0)),
    compareAtKes: Math.max(0, Math.round(Number(p.compareAtKes) || 0)),
    stock: Math.max(0, Math.round(Number(p.stock) || 0)),
    lowStockThreshold: Math.max(0, Math.round(Number(p.lowStockThreshold) || 0)),
    published: Boolean(p.published),
    featured: Boolean(p.featured),
    archived: Boolean(p.archived),
    description: p.description.trim().slice(0, 2000),
    details: p.details.trim().slice(0, 800),
    imageUrl: p.imageUrl.trim().slice(0, 500),
    pinnedRelatedIds: p.pinnedRelatedIds.slice(0, 6).map((id) => id.trim().slice(0, 128)).filter(Boolean),
    visualKey: (p.visualKey || p.category.toLowerCase()).slice(0, 40),
  };
}

export async function fetchPublicProducts(): Promise<Product[]> {
  try {
    const q = query(
      collection(db, 'products'),
      where('published', '==', true),
      where('archived', '==', false),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Product);
  } catch (error) {
    console.warn('Could not fetch Firestore products:', error);
    return [];
  }
}

export async function fetchAllProductsAdmin(): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Product);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProductAdmin(product: Product, isNew: boolean): Promise<void> {
  const path = `products/${product.id}`;
  try {
    const ref = doc(db, 'products', product.id);
    const payload = cleanProductPayload(product);
    if (isNew) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateProductFieldsAdmin(
  productId: string,
  patch: Partial<Pick<Product, 'stock' | 'published' | 'featured' | 'archived'>>,
): Promise<void> {
  const path = `products/${productId}`;
  try {
    const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof patch.stock === 'number') safePatch.stock = Math.max(0, Math.round(patch.stock));
    if (typeof patch.published === 'boolean') safePatch.published = patch.published;
    if (typeof patch.featured === 'boolean') safePatch.featured = patch.featured;
    if (typeof patch.archived === 'boolean') safePatch.archived = patch.archived;
    await updateDoc(doc(db, 'products', productId), safePatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductAdmin(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchStorefrontSettings(): Promise<StorefrontSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'storefront'));
    if (snap.exists()) {
      return snap.data() as StorefrontSettings;
    }
    return DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveStorefrontSettingsAdmin(settings: StorefrontSettings): Promise<void> {
  const path = 'settings/storefront';
  try {
    await setDoc(doc(db, 'settings', 'storefront'), {
      announcementText: settings.announcementText.trim().slice(0, 160),
      announcementEnabled: Boolean(settings.announcementEnabled),
      whatsappPhone: settings.whatsappPhone.trim().slice(0, 24),
      supportPhone: settings.supportPhone.trim().slice(0, 24),
      storeLocation: settings.storeLocation.trim().slice(0, 180),
      maintenanceMode: Boolean(settings.maintenanceMode),
      deliveryZones: settings.deliveryZones.slice(0, 20).map((z) => ({
        id: z.id.trim().slice(0, 64),
        name: z.name.trim().slice(0, 100),
        eta: z.eta.trim().slice(0, 80),
        feeKes: Math.max(0, Math.round(Number(z.feeKes) || 0)),
        enabled: Boolean(z.enabled),
      })),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createOrder(order: Order): Promise<void> {
  const path = `orders/${order.merchantReference}`;
  try {
    await setDoc(doc(db, 'orders', order.merchantReference), {
      merchantReference: order.merchantReference,
      orderTrackingId: order.orderTrackingId.slice(0, 128),
      customerUid: order.customerUid,
      customerName: order.customerName.trim().slice(0, 120),
      customerEmail: order.customerEmail.trim().slice(0, 160),
      customerPhone: order.customerPhone.trim().slice(0, 20),
      deliveryZoneId: order.deliveryZoneId.trim().slice(0, 64),
      deliveryZoneName: order.deliveryZoneName.trim().slice(0, 100),
      deliveryAddress: order.deliveryAddress.trim().slice(0, 300),
      deliveryFeeKes: Math.round(order.deliveryFeeKes),
      subtotalKes: Math.round(order.subtotalKes),
      totalKes: Math.round(order.totalKes),
      items: order.items.slice(0, 25),
      paymentStatus: 'PENDING' as PaymentStatus,
      paymentMethod: order.paymentMethod.slice(0, 60),
      pesapalDescription: order.pesapalDescription.slice(0, 200),
      fulfillmentStatus: 'Processing' as FulfillmentStatus,
      notes: (order.notes || '').slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchOrdersAdmin(): Promise<Order[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateOrderFulfillmentAdmin(
  merchantReference: string,
  fulfillmentStatus: FulfillmentStatus,
  notes: string,
): Promise<void> {
  const path = `orders/${merchantReference}`;
  try {
    await updateDoc(doc(db, 'orders', merchantReference), {
      fulfillmentStatus,
      notes: notes.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOrderPaymentAdmin(
  merchantReference: string,
  payment: {
    orderTrackingId: string;
    paymentStatus: PaymentStatus;
    paymentMethod: string;
    pesapalDescription: string;
  },
): Promise<void> {
  const path = `orders/${merchantReference}`;
  try {
    await updateDoc(doc(db, 'orders', merchantReference), {
      orderTrackingId: payment.orderTrackingId.slice(0, 128),
      paymentStatus: payment.paymentStatus,
      paymentMethod: payment.paymentMethod.slice(0, 60),
      pesapalDescription: payment.pesapalDescription.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedInitialCatalogAdmin(): Promise<{ seededCount: number }> {
  let seededCount = 0;
  for (const product of INITIAL_PRODUCTS) {
    const ref = doc(db, 'products', product.id);
    const existsSnap = await getDoc(ref);
    if (!existsSnap.exists()) {
      await saveProductAdmin(product, true);
      seededCount += 1;
    }
  }
  const settingsRef = doc(db, 'settings', 'storefront');
  const settingsSnap = await getDoc(settingsRef);
  if (!settingsSnap.exists()) {
    await saveStorefrontSettingsAdmin(DEFAULT_SETTINGS);
  }
  return { seededCount };
}

export async function checkIsAuthorizedAdmin(uid: string, email: string | null): Promise<boolean> {
  if (email?.toLowerCase() === 'rashidnjoroge7@gmail.com') {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function getRelatedProducts(current: Product, allProducts: Product[], count = 4): Product[] {
  const candidates = allProducts.filter(
    (p) => p.id !== current.id && p.published && !p.archived,
  );
  const pinned: Product[] = [];
  for (const id of current.pinnedRelatedIds || []) {
    const found = candidates.find((c) => c.id === id);
    if (found && !pinned.some((p) => p.id === found.id)) {
      pinned.push(found);
    }
  }

  const remaining = candidates
    .filter((c) => !pinned.some((p) => p.id === c.id))
    .map((c) => {
      let score = 0;
      if (c.category === current.category) score += 4;
      for (const tag of c.tags || []) {
        if (current.tags?.includes(tag)) score += 2;
      }
      if (c.stock > 0) score += 1;
      return { product: c, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.product);

  return [...pinned, ...remaining].slice(0, count);
}
