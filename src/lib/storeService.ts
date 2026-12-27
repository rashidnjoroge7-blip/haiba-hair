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
import {
  docIdSchema,
  orderCreateSchema,
  orderFulfillmentUpdateSchema,
  orderPaymentUpdateSchema,
  storefrontSettingsSchema,
  storeProductWriteSchema,
  validateOrThrow,
} from './validation';

function cleanProductPayload(p: Product) {
  const base = {
    id: p.id.trim(),
    title: p.title.trim(),
    slug: p.slug.trim(),
    sku: p.sku.trim().toUpperCase(),
    category: p.category.trim(),
    tags: p.tags.slice(0, 10).map((t) => t.trim().toLowerCase()).filter(Boolean),
    priceKes: Math.max(0, Math.round(Number(p.priceKes) || 0)),
    compareAtKes: Math.max(0, Math.round(Number(p.compareAtKes) || 0)),
    stock: Math.max(0, Math.round(Number(p.stock) || 0)),
    lowStockThreshold: Math.max(0, Math.round(Number(p.lowStockThreshold) || 0)),
    published: Boolean(p.published),
    featured: Boolean(p.featured),
    archived: Boolean(p.archived),
    description: p.description.trim(),
    details: p.details.trim(),
    imageUrl: p.imageUrl.trim(),
    pinnedRelatedIds: p.pinnedRelatedIds.slice(0, 6).map((id) => id.trim()).filter(Boolean),
    visualKey: (p.visualKey || p.category.toLowerCase()).trim(),
    ...(p.lengths?.length ? { lengths: p.lengths.map((x) => x.trim()).filter(Boolean) } : {}),
    ...(p.colors?.length ? { colors: p.colors.map((x) => x.trim()).filter(Boolean) } : {}),
    ...(p.densities?.length ? { densities: p.densities.map((x) => x.trim()).filter(Boolean) } : {}),
    ...(p.texture ? { texture: p.texture.trim() } : {}),
    ...(p.laceType ? { laceType: p.laceType.trim() } : {}),
    ...(p.hairOrigin ? { hairOrigin: p.hairOrigin.trim() } : {}),
    ...(p.capSize ? { capSize: p.capSize.trim() } : {}),
  };

  return validateOrThrow(storeProductWriteSchema, base, 'Invalid product data.');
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
  const payload = cleanProductPayload(product);
  const path = `products/${payload.id}`;
  try {
    const ref = doc(db, 'products', payload.id);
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
  const validId = validateOrThrow(docIdSchema, productId, 'Invalid product ID.');
  const path = `products/${validId}`;
  try {
    const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof patch.stock === 'number') safePatch.stock = Math.max(0, Math.round(patch.stock));
    if (typeof patch.published === 'boolean') safePatch.published = patch.published;
    if (typeof patch.featured === 'boolean') safePatch.featured = patch.featured;
    if (typeof patch.archived === 'boolean') safePatch.archived = patch.archived;
    await updateDoc(doc(db, 'products', validId), safePatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductAdmin(productId: string): Promise<void> {
  const validId = validateOrThrow(docIdSchema, productId, 'Invalid product ID.');
  const path = `products/${validId}`;
  try {
    await deleteDoc(doc(db, 'products', validId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface StorefrontSettingsResult {
  settings: StorefrontSettings;
  source: 'live' | 'default' | 'error';
}

export async function fetchStorefrontSettingsWithStatus(): Promise<StorefrontSettingsResult> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'storefront'));
    if (snap.exists()) {
      return { settings: snap.data() as StorefrontSettings, source: 'live' };
    }
    return { settings: DEFAULT_SETTINGS, source: 'default' };
  } catch {
    return { settings: DEFAULT_SETTINGS, source: 'error' };
  }
}

export async function fetchStorefrontSettings(): Promise<StorefrontSettings> {
  const result = await fetchStorefrontSettingsWithStatus();
  return result.settings;
}

export async function saveStorefrontSettingsAdmin(settings: StorefrontSettings): Promise<void> {
  const validated = validateOrThrow(
    storefrontSettingsSchema,
    {
      announcementText: settings.announcementText.trim(),
      announcementEnabled: Boolean(settings.announcementEnabled),
      whatsappPhone: settings.whatsappPhone.trim(),
      supportPhone: settings.supportPhone.trim(),
      storeLocation: settings.storeLocation.trim(),
      maintenanceMode: Boolean(settings.maintenanceMode),
      deliveryZones: settings.deliveryZones.map((z) => ({
        id: z.id.trim(),
        name: z.name.trim(),
        eta: z.eta.trim(),
        feeKes: Math.max(0, Math.round(Number(z.feeKes) || 0)),
        enabled: Boolean(z.enabled),
      })),
    },
    'Please review your storefront settings.',
  );

  const path = 'settings/storefront';
  try {
    await setDoc(doc(db, 'settings', 'storefront'), {
      ...validated,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createOrder(order: Order): Promise<void> {
  const validated = validateOrThrow(
    orderCreateSchema,
    {
      merchantReference: order.merchantReference.trim().toUpperCase(),
      orderTrackingId: order.orderTrackingId.trim(),
      customerUid: order.customerUid,
      customerName: order.customerName.trim(),
      customerEmail: order.customerEmail.trim(),
      customerPhone: order.customerPhone.trim(),
      deliveryZoneId: order.deliveryZoneId.trim(),
      deliveryZoneName: order.deliveryZoneName.trim(),
      deliveryAddress: order.deliveryAddress.trim(),
      deliveryFeeKes: Math.round(order.deliveryFeeKes),
      subtotalKes: Math.round(order.subtotalKes),
      totalKes: Math.round(order.totalKes),
      items: order.items,
      paymentStatus: 'PENDING' as const,
      paymentMethod: order.paymentMethod.trim(),
      pesapalDescription: order.pesapalDescription.trim(),
      fulfillmentStatus: 'Processing' as const,
      notes: (order.notes || '').trim(),
    },
    'Please review your order details before submitting.',
  );

  const path = `orders/${validated.merchantReference}`;
  try {
    await setDoc(doc(db, 'orders', validated.merchantReference), {
      ...validated,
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
  const validated = validateOrThrow(
    orderFulfillmentUpdateSchema,
    { merchantReference, fulfillmentStatus, notes },
    'Invalid fulfillment update.',
  );
  const path = `orders/${validated.merchantReference}`;
  try {
    await updateDoc(doc(db, 'orders', validated.merchantReference), {
      fulfillmentStatus: validated.fulfillmentStatus,
      notes: validated.notes,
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
  const validated = validateOrThrow(
    orderPaymentUpdateSchema,
    {
      merchantReference,
      orderTrackingId: payment.orderTrackingId,
      paymentStatus: payment.paymentStatus,
      paymentMethod: payment.paymentMethod,
      pesapalDescription: payment.pesapalDescription,
    },
    'Invalid payment update details.',
  );
  const path = `orders/${validated.merchantReference}`;
  try {
    await updateDoc(doc(db, 'orders', validated.merchantReference), {
      orderTrackingId: validated.orderTrackingId,
      paymentStatus: validated.paymentStatus,
      paymentMethod: validated.paymentMethod,
      pesapalDescription: validated.pesapalDescription,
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
