import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  deleteDoc,
  orderBy,
  type Unsubscribe,
} from 'firebase/firestore';
import { BOOTSTRAP_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase';
import { RESERVATION_TTL_MS } from './reservations';
import { DEFAULT_SETTINGS, INITIAL_PRODUCTS } from './seedData';
import type { PromoCodeRecord } from './promo';
import type {
  InventoryAdjustmentType,
  InventoryLogEntry,
  Product as CommerceProduct,
  ProductStatus,
} from '../../types/commerce';
import type {
  DataRequest,
  DataRequestStatus,
  DataRequestType,
  FulfillmentStatus,
  Order,
  OrderTrackingRecord,
  PaymentStatus,
  Product,
  ProductReview,
  RestockAlert,
  StockReservation,
  StockReservationItem,
  StockReservationStatus,
  StorefrontSettings,
} from './types';
import {
  dataRequestCreateSchema,
  dataRequestUpdateSchema,
  docIdSchema,
  orderCreateSchema,
  orderFulfillmentUpdateSchema,
  orderPaymentUpdateSchema,
  productReviewCreateSchema,
  promoCodeSchema,
  restockAlertCreateSchema,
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
    ...(p.variantStock && Object.keys(p.variantStock).length > 0
      ? { variantStock: p.variantStock }
      : {}),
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
  patch: Partial<Pick<Product, 'published' | 'featured' | 'archived'>>,
): Promise<void> {
  const validId = validateOrThrow(docIdSchema, productId, 'Invalid product ID.');
  const path = `products/${validId}`;
  try {
    const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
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
      ...(settings.socialLinks
        ? {
            socialLinks: {
              tiktok: settings.socialLinks.tiktok.trim(),
              instagram: settings.socialLinks.instagram.trim(),
              linkedin: settings.socialLinks.linkedin.trim(),
              facebook: settings.socialLinks.facebook.trim(),
            },
          }
        : {}),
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

export async function createOrder(order: Order, deliveryEta = ''): Promise<void> {
  const safeDiscount = Math.max(0, Math.round(Number(order.discountKes) || 0));
  const safePromo = (order.promoCode || '').trim().toUpperCase();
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
      discountKes: safeDiscount,
      promoCode: safePromo,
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

  // Write PII-free tracking snapshot so customers can check progress on /track
  const phoneDigits = validated.customerPhone.replace(/\D/g, '');
  const phoneLast4 = phoneDigits.slice(-4);
  if (/^\d{4}$/.test(phoneLast4)) {
    const itemCount = validated.items.reduce((sum, i) => sum + Math.max(0, Math.round(i.quantity)), 0);
    await setDoc(doc(db, 'orderTracking', validated.merchantReference), {
      merchantReference: validated.merchantReference,
      phoneLast4,
      deliveryZoneName: validated.deliveryZoneName,
      deliveryEta: deliveryEta.trim().slice(0, 80) || 'Confirmed on dispatch',
      fulfillmentStatus: validated.fulfillmentStatus,
      paymentStatus: validated.paymentStatus,
      itemCount: Math.max(1, itemCount),
      totalKes: validated.totalKes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.warn('Could not write orderTracking snapshot:', err);
    });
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
  await updateDoc(doc(db, 'orderTracking', validated.merchantReference), {
    fulfillmentStatus: validated.fulfillmentStatus,
    updatedAt: serverTimestamp(),
  }).catch(() => {
    // Legacy orders created before tracking snapshots exist won't have a doc
  });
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
  await updateDoc(doc(db, 'orderTracking', validated.merchantReference), {
    paymentStatus: validated.paymentStatus,
    updatedAt: serverTimestamp(),
  }).catch(() => {
    // Legacy orders created before tracking snapshots exist won't have a doc
  });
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

export type AdminAccessResult =
  | { status: 'authorized' }
  | { status: 'denied' }
  | { status: 'error'; message: string };

export async function checkAdminAccess(
  uid: string,
  email: string | null,
  emailVerified: boolean,
): Promise<AdminAccessResult> {
  if (!emailVerified) {
    return { status: 'denied' };
  }
  if (email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return { status: 'authorized' };
  }
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    if (!snap.exists()) {
      return { status: 'denied' };
    }
    const role = (snap.data() as { role?: unknown } | undefined)?.role;
    return role === 'admin' ? { status: 'authorized' } : { status: 'denied' };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'permission-denied') {
      return { status: 'denied' };
    }
    return {
      status: 'error',
      message: 'Could not verify admin permissions right now. Check your connection and try again.',
    };
  }
}

export async function checkIsAuthorizedAdmin(
  uid: string,
  email: string | null,
  emailVerified = false,
): Promise<boolean> {
  const result = await checkAdminAccess(uid, email, emailVerified);
  return result.status === 'authorized';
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

// ---------- Public Order Tracking (PII-free) ----------
export async function fetchOrderTrackingPublic(
  merchantReference: string,
): Promise<OrderTrackingRecord | null> {
  const cleanRef = merchantReference.trim().toUpperCase();
  if (!/^[A-Z0-9\-_]{4,64}$/.test(cleanRef)) return null;
  const snap = await getDoc(doc(db, 'orderTracking', cleanRef));
  return snap.exists() ? (snap.data() as OrderTrackingRecord) : null;
}

// ---------- Back-in-Stock Alerts ----------
export async function createRestockAlertPublic(input: {
  productId: string;
  productTitle: string;
  sku: string;
  variantSku?: string;
  contact: string;
  channel: 'WHATSAPP' | 'EMAIL';
}): Promise<void> {
  const id = `rs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const validated = validateOrThrow(
    restockAlertCreateSchema,
    {
      id,
      productId: input.productId.trim(),
      productTitle: input.productTitle.trim().slice(0, 120),
      sku: input.sku.trim().toUpperCase().slice(0, 48),
      variantSku: (input.variantSku || '').trim().toUpperCase().slice(0, 64),
      contact: input.contact.trim(),
      channel: input.channel,
      status: 'PENDING' as const,
    },
    'Please check your contact details and try again.',
  );
  const path = `restockAlerts/${validated.id}`;
  try {
    await setDoc(doc(db, 'restockAlerts', validated.id), {
      ...validated,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchRestockAlertsAdmin(): Promise<RestockAlert[]> {
  const path = 'restockAlerts';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as RestockAlert);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateRestockAlertStatusAdmin(
  alertId: string,
  status: 'PENDING' | 'NOTIFIED',
): Promise<void> {
  const validId = validateOrThrow(docIdSchema, alertId, 'Invalid alert ID.');
  const path = `restockAlerts/${validId}`;
  try {
    await updateDoc(doc(db, 'restockAlerts', validId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRestockAlertAdmin(alertId: string): Promise<void> {
  const validId = validateOrThrow(docIdSchema, alertId, 'Invalid alert ID.');
  const path = `restockAlerts/${validId}`;
  try {
    await deleteDoc(doc(db, 'restockAlerts', validId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- KDPA 2019 Data Subject Rights Requests & Order PII Anonymization ----------
export const REDACTED_ORDER_FIELDS = {
  customerName: 'Redacted Customer',
  customerEmail: 'redacted@anonymized.haibahair.co.ke',
  customerPhone: '0700000000',
  deliveryAddress: 'Redacted for KDPA request',
} as const;

export async function createDataRequestPublic(input: {
  requestType: DataRequestType;
  contact: string;
  orderReference?: string;
  details?: string;
}): Promise<string> {
  const id = `dsar-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const validated = validateOrThrow(
    dataRequestCreateSchema,
    {
      id,
      requestType: input.requestType,
      contact: input.contact.trim(),
      orderReference: (input.orderReference || '').trim().toUpperCase(),
      details: (input.details || '').trim(),
      status: 'PENDING' as const,
      resolutionNote: '' as const,
    },
    'Please check your request details and try again.',
  );
  const path = `dataRequests/${validated.id}`;
  try {
    await setDoc(doc(db, 'dataRequests', validated.id), {
      ...validated,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return validated.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchDataRequestsAdmin(): Promise<DataRequest[]> {
  const path = 'dataRequests';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DataRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateDataRequestAdmin(
  requestId: string,
  status: DataRequestStatus,
  resolutionNote: string,
): Promise<void> {
  const validated = validateOrThrow(
    dataRequestUpdateSchema,
    {
      id: requestId,
      status,
      resolutionNote: resolutionNote.trim(),
    },
    'Invalid data request update.',
  );
  const path = `dataRequests/${validated.id}`;
  try {
    await updateDoc(doc(db, 'dataRequests', validated.id), {
      status: validated.status,
      resolutionNote: validated.resolutionNote,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDataRequestAdmin(requestId: string): Promise<void> {
  const validId = validateOrThrow(docIdSchema, requestId, 'Invalid request ID.');
  const path = `dataRequests/${validId}`;
  try {
    await deleteDoc(doc(db, 'dataRequests', validId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function anonymizeOrderPiiAdmin(
  merchantReference: string,
  reasonNote = 'Customer PII redacted under KDPA 2019 request.',
): Promise<void> {
  const cleanRef = validateOrThrow(docIdSchema, merchantReference.trim().toUpperCase(), 'Invalid order reference.');
  const path = `orders/${cleanRef}`;
  const safeNote = reasonNote.trim().slice(0, 500);
  try {
    await updateDoc(doc(db, 'orders', cleanRef), {
      customerName: REDACTED_ORDER_FIELDS.customerName,
      customerEmail: REDACTED_ORDER_FIELDS.customerEmail,
      customerPhone: REDACTED_ORDER_FIELDS.customerPhone,
      deliveryAddress: REDACTED_ORDER_FIELDS.deliveryAddress,
      notes: safeNote,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  await updateDoc(doc(db, 'orderTracking', cleanRef), {
    phoneLast4: '0000',
    updatedAt: serverTimestamp(),
  }).catch(() => {
    // Legacy orders created before tracking snapshots exist won't have a doc
  });
}

// ---------- Moderated Customer Reviews ----------
export async function fetchApprovedReviewsPublic(productId: string): Promise<ProductReview[]> {
  const validId = productId.trim();
  if (!validId) return [];
  try {
    const q = query(
      collection(db, 'reviews'),
      where('productId', '==', validId),
      where('approved', '==', true),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ProductReview)
      .sort((a, b) => {
        const at =
          typeof a.createdAt === 'object' && a.createdAt && 'toMillis' in a.createdAt
            ? a.createdAt.toMillis()
            : Date.parse(String(a.createdAt || '')) || 0;
        const bt =
          typeof b.createdAt === 'object' && b.createdAt && 'toMillis' in b.createdAt
            ? b.createdAt.toMillis()
            : Date.parse(String(b.createdAt || '')) || 0;
        return bt - at;
      });
  } catch {
    return [];
  }
}

export async function createReviewPublic(input: {
  productId: string;
  productTitle: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
}): Promise<void> {
  const id = `rv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const validated = validateOrThrow(
    productReviewCreateSchema,
    {
      id,
      productId: input.productId.trim(),
      productTitle: input.productTitle.trim().slice(0, 120),
      authorName: input.authorName.trim(),
      rating: Math.round(input.rating),
      title: input.title.trim(),
      comment: input.comment.trim(),
      verifiedPurchase: false as const,
      approved: false as const,
    },
    'Please complete all review fields before submitting.',
  );
  const path = `reviews/${validated.id}`;
  try {
    await setDoc(doc(db, 'reviews', validated.id), {
      ...validated,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAllReviewsAdmin(): Promise<ProductReview[]> {
  const path = 'reviews';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProductReview);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateReviewModerationAdmin(
  reviewId: string,
  patch: { approved?: boolean; verifiedPurchase?: boolean },
): Promise<void> {
  const validId = validateOrThrow(docIdSchema, reviewId, 'Invalid review ID.');
  const path = `reviews/${validId}`;
  const update: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.approved === 'boolean') update.approved = patch.approved;
  if (typeof patch.verifiedPurchase === 'boolean') update.verifiedPurchase = patch.verifiedPurchase;
  try {
    await updateDoc(doc(db, 'reviews', validId), update);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReviewAdmin(reviewId: string): Promise<void> {
  const validId = validateOrThrow(docIdSchema, reviewId, 'Invalid review ID.');
  const path = `reviews/${validId}`;
  try {
    await deleteDoc(doc(db, 'reviews', validId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Promo Codes (Admin CRUD; public validates via POST /api/promotions/validate) ----------
export async function fetchPromoCodesAdmin(): Promise<PromoCodeRecord[]> {
  const path = 'promoCodes';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PromoCodeRecord)
      .sort((a, b) => a.code.localeCompare(b.code));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePromoCodeAdmin(promo: PromoCodeRecord, isNew: boolean): Promise<void> {
  const validated = validateOrThrow(
    promoCodeSchema,
    {
      code: promo.code.trim().toUpperCase(),
      discountType: promo.discountType,
      value: Number(promo.value),
      minOrderKes: Math.max(0, Math.round(Number(promo.minOrderKes) || 0)),
      maxUses: Math.max(0, Math.round(Number(promo.maxUses) || 0)),
      usedCount: Math.max(0, Math.round(Number(promo.usedCount) || 0)),
      expiresAt: (promo.expiresAt || '').trim(),
      active: Boolean(promo.active),
    },
    'Please check promo code details.',
  );
  const path = `promoCodes/${validated.code}`;
  try {
    const ref = doc(db, 'promoCodes', validated.code);
    if (isNew) {
      await setDoc(ref, {
        ...validated,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { code: _c, ...rest } = validated;
      await updateDoc(ref, {
        ...rest,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deletePromoCodeAdmin(code: string): Promise<void> {
  const cleanCode = code.trim().toUpperCase();
  const validId = validateOrThrow(docIdSchema, cleanCode, 'Invalid promo code.');
  const path = `promoCodes/${validId}`;
  try {
    await deleteDoc(doc(db, 'promoCodes', validId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementPromoUsageAdmin(code: string): Promise<boolean> {
  const cleanCode = code.trim().toUpperCase();
  if (!/^[A-Z0-9\-_]{2,32}$/.test(cleanCode)) return false;
  const ref = doc(db, 'promoCodes', cleanCode);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const data = snap.data();
    const currentUsed = Math.max(0, Math.round(Number(data.usedCount) || 0));
    const maxUses = Math.max(0, Math.round(Number(data.maxUses) || 0));
    if (currentUsed >= 1_000_000) return false;
    if (maxUses > 0 && currentUsed >= maxUses) return false;
    tx.update(ref, {
      usedCount: currentUsed + 1,
      updatedAt: serverTimestamp(),
    });
    return true;
  });
}

// ---------- Timestamp & Real-Time Mapping Helpers ----------
function toIsoStringSafe(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    if ('toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
      return (value as { toDate: () => Date }).toDate().toISOString();
    }
    if ('seconds' in value && typeof (value as { seconds: unknown }).seconds === 'number') {
      return new Date((value as { seconds: number }).seconds * 1000).toISOString();
    }
  }
  return '';
}

function mapSnapshotToStoreProduct(id: string, data: Record<string, unknown>): Product {
  const imageUrl = typeof data.imageUrl === 'string' ? data.imageUrl : '';
  const images = Array.isArray(data.images)
    ? data.images.filter((u): u is string => typeof u === 'string' && Boolean(u))
    : imageUrl
      ? [imageUrl]
      : [];
  const rawVariantStock = data.variantStock;
  const variantStock =
    rawVariantStock && typeof rawVariantStock === 'object' && !Array.isArray(rawVariantStock)
      ? Object.fromEntries(
          Object.entries(rawVariantStock as Record<string, unknown>).map(([k, v]) => [
            k,
            Math.max(0, Math.round(Number(v) || 0)),
          ]),
        )
      : undefined;

  return {
    ...(data as unknown as Product),
    id: typeof data.id === 'string' && data.id ? data.id : id,
    stock: Math.max(0, Math.round(Number(data.stock) || 0)),
    lowStockThreshold: Math.max(0, Math.round(Number(data.lowStockThreshold) || 0)),
    priceKes: Math.max(0, Math.round(Number(data.priceKes) || 0)),
    compareAtKes: Math.max(0, Math.round(Number(data.compareAtKes) || 0)),
    published: Boolean(data.published),
    featured: Boolean(data.featured),
    archived: Boolean(data.archived),
    imageUrl: imageUrl || images[0] || '',
    images,
    ...(variantStock && Object.keys(variantStock).length > 0 ? { variantStock } : {}),
    createdAt: toIsoStringSafe(data.createdAt),
    updatedAt: toIsoStringSafe(data.updatedAt),
  };
}

function mapSnapshotToCommerceProduct(
  id: string,
  data: Record<string, unknown>,
  existingCost?: number,
): CommerceProduct {
  const published = Boolean(data.published);
  const archived = Boolean(data.archived);
  const status: ProductStatus = archived ? 'ARCHIVED' : published ? 'ACTIVE' : 'DRAFT';
  const imageUrl = typeof data.imageUrl === 'string' ? data.imageUrl : '';
  const images = Array.isArray(data.images)
    ? data.images.filter((u): u is string => typeof u === 'string' && Boolean(u))
    : imageUrl
      ? [imageUrl]
      : [];
  const rawVariantStock = data.variantStock;
  const variantStock =
    rawVariantStock && typeof rawVariantStock === 'object' && !Array.isArray(rawVariantStock)
      ? Object.fromEntries(
          Object.entries(rawVariantStock as Record<string, unknown>).map(([k, v]) => [
            k,
            Math.max(0, Math.round(Number(v) || 0)),
          ]),
        )
      : undefined;

  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    title: String(data.title || ''),
    slug: String(data.slug || ''),
    sku: String(data.sku || ''),
    category: String(data.category || ''),
    tags: Array.isArray(data.tags) ? (data.tags as string[]) : [],
    price: Math.max(0, Math.round(Number(data.priceKes) || 0)),
    compareAtPrice: Math.max(0, Math.round(Number(data.compareAtKes) || 0)),
    ...(existingCost !== undefined ? { costPriceKes: existingCost } : {}),
    stock: Math.max(0, Math.round(Number(data.stock) || 0)),
    ...(variantStock && Object.keys(variantStock).length > 0 ? { variantStock } : {}),
    lowStockThreshold: Math.max(0, Math.round(Number(data.lowStockThreshold) || 0)),
    status,
    featured: Boolean(data.featured),
    shortDescription: typeof data.shortDescription === 'string' ? data.shortDescription : '',
    description: String(data.description || ''),
    details: String(data.details || ''),
    images,
    relatedProductIds: Array.isArray(data.pinnedRelatedIds) ? (data.pinnedRelatedIds as string[]) : [],
    visualKey: String(data.visualKey || ''),
    ...(Array.isArray(data.lengths) && data.lengths.length ? { lengths: data.lengths as string[] } : {}),
    ...(Array.isArray(data.colors) && data.colors.length ? { colors: data.colors as string[] } : {}),
    ...(Array.isArray(data.densities) && data.densities.length ? { densities: data.densities as string[] } : {}),
    ...(typeof data.texture === 'string' && data.texture ? { texture: data.texture } : {}),
    ...(typeof data.laceType === 'string' && data.laceType ? { laceType: data.laceType } : {}),
    ...(typeof data.hairOrigin === 'string' && data.hairOrigin ? { hairOrigin: data.hairOrigin } : {}),
    ...(typeof data.capSize === 'string' && data.capSize ? { capSize: data.capSize } : {}),
    createdAt: toIsoStringSafe(data.createdAt),
    updatedAt: toIsoStringSafe(data.updatedAt),
  };
}

function mapSnapshotToInventoryLog(id: string, data: Record<string, unknown>): InventoryLogEntry {
  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    timestamp: toIsoStringSafe(data.createdAt),
    productId: String(data.productId || ''),
    productTitle: String(data.productTitle || ''),
    sku: String(data.sku || ''),
    previousStock: Number(data.previousStock) || 0,
    delta: Number(data.delta) || 0,
    newStock: Number(data.newStock) || 0,
    adjustmentType: (String(data.adjustmentType || 'CORRECTION') as InventoryAdjustmentType),
    reason: String(data.reason || ''),
    adminUser: String(data.adminUser || ''),
  };
}

// ---------- Soft Stock Reservations (15 min TTL, zero PII) ----------
export async function createStockReservation(
  merchantReference: string,
  items: StockReservationItem[],
): Promise<void> {
  const cleanId = merchantReference.trim().toUpperCase();
  if (!/^[A-Z0-9\-_]{4,64}$/.test(cleanId) || items.length === 0) return;
  const safeItems = items
    .slice(0, 25)
    .map((item) => ({
      productId: item.productId.trim(),
      sku: (item.sku || 'DEFAULT').trim().toUpperCase().slice(0, 64),
      quantity: Math.min(20, Math.max(1, Math.round(Number(item.quantity) || 1))),
    }))
    .filter((item) => Boolean(item.productId));
  if (safeItems.length === 0) return;

  await setDoc(doc(db, 'stockReservations', cleanId), {
    id: cleanId,
    items: safeItems,
    status: 'ACTIVE' satisfies StockReservationStatus,
    expiresAt: Timestamp.fromMillis(Date.now() + RESERVATION_TTL_MS),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateStockReservationStatusAdmin(
  merchantReference: string,
  status: 'CONSUMED' | 'RELEASED',
): Promise<void> {
  const cleanId = merchantReference.trim().toUpperCase();
  if (!/^[A-Z0-9\-_]{4,64}$/.test(cleanId)) return;
  await updateDoc(doc(db, 'stockReservations', cleanId), {
    status,
    updatedAt: serverTimestamp(),
  }).catch(() => {
    // Legacy orders or expired uncreated holds won't have a reservation doc
  });
}

// ---------- Real-Time Firestore Subscriptions (bounded, quota-safe) ----------
export function subscribePublicProducts(
  onData: (products: Product[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'products'),
    where('published', '==', true),
    where('archived', '==', false),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapSnapshotToStoreProduct(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeActiveReservations(
  onData: (reservations: StockReservation[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'stockReservations'),
    where('status', '==', 'ACTIVE'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as StockReservation),
          id: d.id,
        })),
      );
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeAdminProducts(
  onData: (products: CommerceProduct[]) => void,
  getExistingCosts: () => Map<string, number>,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const q = query(collection(db, 'products'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const costMap = getExistingCosts();
      const mapped = snap.docs
        .map((d) =>
          mapSnapshotToCommerceProduct(
            d.id,
            d.data() as Record<string, unknown>,
            costMap.get(d.id),
          ),
        )
        .sort((a, b) => a.title.localeCompare(b.title));
      onData(mapped);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeInventoryLogsAdmin(
  onData: (logs: InventoryLogEntry[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const q = query(collection(db, 'inventoryLogs'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) =>
          mapSnapshotToInventoryLog(d.id, d.data() as Record<string, unknown>),
        ),
      );
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeOrdersAdmin(
  onData: (orders: Order[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as Order));
    },
    (err) => {
      onError?.(err);
    },
  );
}

