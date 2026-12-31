import { z } from 'zod';
import { AppError } from './errors';
import { isSafeHttpOrAssetUrl, KENYAN_PHONE_REGEX, SKU_REGEX, SLUG_REGEX } from './format';

/** Shared constants aligned 1:1 with firebase-blueprint.json, firestore.rules, and server.ts */
export const VALIDATION_LIMITS = {
  idMax: 128,
  titleMin: 2,
  titleMax: 120,
  slugMin: 2,
  slugMax: 140,
  skuMin: 2,
  skuMax: 48,
  categoryMin: 2,
  categoryMax: 60,
  tagsMax: 10,
  tagMaxLen: 40,
  priceMax: 10_000_000,
  stockMax: 100_000,
  lowStockMax: 10_000,
  shortDescriptionMax: 280,
  descriptionMax: 2000,
  detailsMax: 800,
  imageUrlMax: 500,
  imagesMax: 8,
  relatedMax: 6,
  visualKeyMax: 40,
  lengthsMax: 12,
  lengthItemMax: 24,
  colorsMax: 12,
  colorItemMax: 48,
  densitiesMax: 8,
  densityItemMax: 24,
  textureMax: 60,
  laceTypeMax: 60,
  hairOriginMax: 80,
  capSizeMax: 60,
  emailMax: 160,
  orderItemsMax: 25,
  orderNotesMax: 500,
  deliveryZonesMax: 20,
} as const;

export const DOC_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const MERCHANT_REF_REGEX = /^[A-Z0-9\-_]+$/;
export const ORDER_TRACKING_ID_REGEX = /^(?:|[a-zA-Z0-9\-_]{4,128})$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const docIdSchema = z
  .string()
  .trim()
  .min(1, 'Record ID is required.')
  .max(VALIDATION_LIMITS.idMax, `Record ID cannot exceed ${VALIDATION_LIMITS.idMax} characters.`)
  .regex(DOC_ID_REGEX, 'Record ID may only contain letters, numbers, hyphens, or underscores.');

export const safeImageUrlSchema = z
  .string()
  .trim()
  .max(
    VALIDATION_LIMITS.imageUrlMax,
    `Image URL must be ${VALIDATION_LIMITS.imageUrlMax} characters or fewer.`,
  )
  .refine(
    isSafeHttpOrAssetUrl,
    'Image URL must be https://, http://, /images/<file>.jpg, or /src/assets/images/<file>.jpg (lowercase extension, no spaces).',
  );

export const productStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']);
export const paymentStatusSchema = z.enum(['PENDING', 'COMPLETED', 'FAILED', 'REVERSED']);
export const fulfillmentStatusSchema = z.enum([
  'Processing',
  'Packed',
  'Dispatched',
  'Delivered',
  'Cancelled',
]);
export const inventoryAdjustmentTypeSchema = z.enum([
  'RESTOCK',
  'SALE',
  'CORRECTION',
  'RETURN',
  'DAMAGED',
  'GIFT',
]);

/** Validates REST API ProductUpsertPayload (used by AdminProductForm, CsvImportModal, and adminApi). */
export const productUpsertSchema = z.object({
  title: z
    .string()
    .trim()
    .min(VALIDATION_LIMITS.titleMin, `Product title must be at least ${VALIDATION_LIMITS.titleMin} characters.`)
    .max(VALIDATION_LIMITS.titleMax, `Product title cannot exceed ${VALIDATION_LIMITS.titleMax} characters.`),
  slug: z
    .string()
    .trim()
    .max(VALIDATION_LIMITS.slugMax, `Slug cannot exceed ${VALIDATION_LIMITS.slugMax} characters.`)
    .refine(
      (val) => val === '' || (val.length >= VALIDATION_LIMITS.slugMin && SLUG_REGEX.test(val)),
      'Slug must contain only lowercase letters, numbers, and hyphens.',
    )
    .optional(),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(VALIDATION_LIMITS.skuMin, `SKU must be at least ${VALIDATION_LIMITS.skuMin} characters.`)
    .max(VALIDATION_LIMITS.skuMax, `SKU cannot exceed ${VALIDATION_LIMITS.skuMax} characters.`)
    .regex(SKU_REGEX, 'SKU may only use uppercase letters, numbers, hyphens, or underscores.'),
  category: z
    .string()
    .trim()
    .min(VALIDATION_LIMITS.categoryMin, `Category must be at least ${VALIDATION_LIMITS.categoryMin} characters.`)
    .max(VALIDATION_LIMITS.categoryMax, `Category cannot exceed ${VALIDATION_LIMITS.categoryMax} characters.`),
  tags: z
    .array(z.string().trim().max(VALIDATION_LIMITS.tagMaxLen, `Each tag must be ${VALIDATION_LIMITS.tagMaxLen} characters or fewer.`))
    .max(VALIDATION_LIMITS.tagsMax, `Maximum ${VALIDATION_LIMITS.tagsMax} tags allowed.`)
    .optional(),
  price: z
    .number()
    .finite('Price must be a valid number.')
    .min(0, 'Price in KES cannot be negative.')
    .max(VALIDATION_LIMITS.priceMax, 'Price exceeds the allowed maximum.'),
  compareAtPrice: z
    .number()
    .finite('Compare-at price must be a valid number.')
    .min(0, 'Compare-at price cannot be negative.')
    .max(VALIDATION_LIMITS.priceMax, 'Compare-at price exceeds the allowed maximum.')
    .optional(),
  costPriceKes: z
    .number()
    .finite('Cost price must be a valid number.')
    .min(0, 'Cost price cannot be negative.')
    .max(VALIDATION_LIMITS.priceMax, 'Cost price exceeds the allowed maximum.')
    .optional(),
  stock: z
    .number()
    .finite('Stock quantity must be a valid number.')
    .min(0, 'Stock quantity cannot be negative.')
    .max(VALIDATION_LIMITS.stockMax, 'Stock quantity exceeds the allowed maximum.')
    .optional(),
  variantStock: z
    .record(
      z.string().trim().min(1).max(64).regex(/^[A-Z0-9\-_]+$/),
      z.number().int().min(0).max(VALIDATION_LIMITS.stockMax),
    )
    .refine((m) => Object.keys(m).length <= 40, 'Maximum 40 variant stock SKUs allowed.')
    .optional(),
  lowStockThreshold: z
    .number()
    .finite('Low stock threshold must be a valid number.')
    .min(0, 'Low stock threshold cannot be negative.')
    .max(VALIDATION_LIMITS.lowStockMax, 'Low stock threshold exceeds the allowed maximum.')
    .optional(),
  status: productStatusSchema.optional(),
  featured: z.boolean().optional(),
  shortDescription: z
    .string()
    .trim()
    .max(VALIDATION_LIMITS.shortDescriptionMax, `Short description cannot exceed ${VALIDATION_LIMITS.shortDescriptionMax} characters.`)
    .optional(),
  description: z
    .string()
    .trim()
    .max(VALIDATION_LIMITS.descriptionMax, `Description cannot exceed ${VALIDATION_LIMITS.descriptionMax} characters.`)
    .optional(),
  details: z
    .string()
    .trim()
    .max(VALIDATION_LIMITS.detailsMax, `Specifications line cannot exceed ${VALIDATION_LIMITS.detailsMax} characters.`)
    .optional(),
  images: z
    .array(safeImageUrlSchema)
    .max(VALIDATION_LIMITS.imagesMax, `Maximum ${VALIDATION_LIMITS.imagesMax} images allowed per product.`)
    .optional(),
  relatedProductIds: z
    .array(docIdSchema)
    .max(VALIDATION_LIMITS.relatedMax, `Maximum ${VALIDATION_LIMITS.relatedMax} pinned related products allowed.`)
    .optional(),
  visualKey: z.string().trim().max(VALIDATION_LIMITS.visualKeyMax).optional(),
  lengths: z
    .array(z.string().trim().max(VALIDATION_LIMITS.lengthItemMax, `Each length must be ${VALIDATION_LIMITS.lengthItemMax} characters or fewer.`))
    .max(VALIDATION_LIMITS.lengthsMax, `Maximum ${VALIDATION_LIMITS.lengthsMax} length options allowed.`)
    .optional(),
  colors: z
    .array(z.string().trim().max(VALIDATION_LIMITS.colorItemMax, `Each color must be ${VALIDATION_LIMITS.colorItemMax} characters or fewer.`))
    .max(VALIDATION_LIMITS.colorsMax, `Maximum ${VALIDATION_LIMITS.colorsMax} color options allowed.`)
    .optional(),
  densities: z
    .array(z.string().trim().max(VALIDATION_LIMITS.densityItemMax, `Each density must be ${VALIDATION_LIMITS.densityItemMax} characters or fewer.`))
    .max(VALIDATION_LIMITS.densitiesMax, `Maximum ${VALIDATION_LIMITS.densitiesMax} density options allowed.`)
    .optional(),
  texture: z.string().trim().max(VALIDATION_LIMITS.textureMax, `Texture cannot exceed ${VALIDATION_LIMITS.textureMax} characters.`).optional(),
  laceType: z.string().trim().max(VALIDATION_LIMITS.laceTypeMax, `Lace type cannot exceed ${VALIDATION_LIMITS.laceTypeMax} characters.`).optional(),
  hairOrigin: z.string().trim().max(VALIDATION_LIMITS.hairOriginMax, `Hair origin cannot exceed ${VALIDATION_LIMITS.hairOriginMax} characters.`).optional(),
  capSize: z.string().trim().max(VALIDATION_LIMITS.capSizeMax, `Cap size cannot exceed ${VALIDATION_LIMITS.capSizeMax} characters.`).optional(),
});

export const productPatchSchema = productUpsertSchema.partial();

/** Validates direct Firestore Product document writes in storeService.ts */
export const storeProductWriteSchema = z
  .object({
    id: docIdSchema,
    title: z.string().trim().min(VALIDATION_LIMITS.titleMin).max(VALIDATION_LIMITS.titleMax),
    slug: z
      .string()
      .trim()
      .min(VALIDATION_LIMITS.slugMin)
      .max(VALIDATION_LIMITS.slugMax)
      .regex(SLUG_REGEX, 'Slug must contain only lowercase letters, numbers, and hyphens.'),
    sku: z
      .string()
      .trim()
      .min(VALIDATION_LIMITS.skuMin)
      .max(VALIDATION_LIMITS.skuMax)
      .regex(SKU_REGEX, 'SKU may only use uppercase letters, numbers, hyphens, or underscores.'),
    category: z.string().trim().min(VALIDATION_LIMITS.categoryMin).max(VALIDATION_LIMITS.categoryMax),
    tags: z.array(z.string().trim().max(VALIDATION_LIMITS.tagMaxLen)).max(VALIDATION_LIMITS.tagsMax),
    priceKes: z.number().finite().min(0).max(VALIDATION_LIMITS.priceMax),
    compareAtKes: z.number().finite().min(0).max(VALIDATION_LIMITS.priceMax),
    stock: z.number().finite().min(0).max(VALIDATION_LIMITS.stockMax),
    variantStock: z
      .record(
        z.string().trim().min(1).max(64).regex(/^[A-Z0-9\-_]+$/),
        z.number().int().min(0).max(VALIDATION_LIMITS.stockMax),
      )
      .refine((m) => Object.keys(m).length <= 40, 'Maximum 40 variant stock SKUs allowed.')
      .optional(),
    lowStockThreshold: z.number().finite().min(0).max(VALIDATION_LIMITS.lowStockMax),
    published: z.boolean(),
    featured: z.boolean(),
    archived: z.boolean(),
    description: z.string().max(VALIDATION_LIMITS.descriptionMax),
    shortDescription: z.string().max(VALIDATION_LIMITS.shortDescriptionMax).optional(),
    details: z.string().max(VALIDATION_LIMITS.detailsMax),
    imageUrl: safeImageUrlSchema,
    images: z.array(safeImageUrlSchema).max(VALIDATION_LIMITS.imagesMax).optional(),
    pinnedRelatedIds: z.array(docIdSchema).max(VALIDATION_LIMITS.relatedMax),
    visualKey: z.string().max(VALIDATION_LIMITS.visualKeyMax),
    lengths: z.array(z.string().trim().max(VALIDATION_LIMITS.lengthItemMax)).max(VALIDATION_LIMITS.lengthsMax).optional(),
    colors: z.array(z.string().trim().max(VALIDATION_LIMITS.colorItemMax)).max(VALIDATION_LIMITS.colorsMax).optional(),
    densities: z.array(z.string().trim().max(VALIDATION_LIMITS.densityItemMax)).max(VALIDATION_LIMITS.densitiesMax).optional(),
    texture: z.string().max(VALIDATION_LIMITS.textureMax).optional(),
    laceType: z.string().max(VALIDATION_LIMITS.laceTypeMax).optional(),
    hairOrigin: z.string().max(VALIDATION_LIMITS.hairOriginMax).optional(),
    capSize: z.string().max(VALIDATION_LIMITS.capSizeMax).optional(),
  })
  .refine((p) => !(p.archived && p.published), {
    message: 'An archived product cannot be published at the same time.',
    path: ['published'],
  });

export const stockAdjustmentSchema = z.object({
  productId: docIdSchema,
  variantSku: z.string().trim().toUpperCase().max(64).regex(/^[A-Z0-9\-_]*$/).optional(),
  adjustmentType: inventoryAdjustmentTypeSchema,
  quantityDelta: z
    .number()
    .int('Adjustment quantity must be a whole number.')
    .finite('Adjustment quantity must be a valid number.')
    .min(-VALIDATION_LIMITS.stockMax, `Adjustment quantity cannot be less than -${VALIDATION_LIMITS.stockMax.toLocaleString()}.`)
    .max(VALIDATION_LIMITS.stockMax, `Adjustment quantity cannot exceed ${VALIDATION_LIMITS.stockMax.toLocaleString()}.`)
    .refine((n) => n !== 0, 'Adjustment quantity cannot be 0.'),
  reason: z.string().trim().max(300, 'Reason cannot exceed 300 characters.'),
});

export const orderLineItemSchema = z.object({
  productId: z.string().trim().min(1).max(VALIDATION_LIMITS.idMax),
  title: z.string().trim().min(1).max(VALIDATION_LIMITS.titleMax + 80),
  sku: z.string().trim().max(VALIDATION_LIMITS.skuMax),
  slug: z.string().trim().max(VALIDATION_LIMITS.slugMax),
  imageUrl: z.string().trim().max(VALIDATION_LIMITS.imageUrlMax),
  visualKey: z.string().trim().max(VALIDATION_LIMITS.visualKeyMax),
  quantity: z.number().int().min(1, 'Item quantity must be at least 1.').max(1000),
  unitPriceKes: z.number().finite().min(0, 'Unit price cannot be negative.'),
  lineTotalKes: z.number().finite().min(0, 'Line total cannot be negative.'),
});

export const orderCreateSchema = z
  .object({
    merchantReference: z
      .string()
      .trim()
      .min(4, 'Order reference is invalid.')
      .max(64, 'Order reference is too long.')
      .regex(MERCHANT_REF_REGEX, 'Order reference may only use A–Z, 0–9, hyphens, or underscores.'),
    orderTrackingId: z
      .string()
      .trim()
      .max(128, 'Order tracking ID cannot exceed 128 characters.')
      .regex(ORDER_TRACKING_ID_REGEX, 'Order tracking ID format is invalid.'),
    customerUid: z.string().trim().min(1).max(128),
    customerName: z
      .string()
      .trim()
      .min(2, 'Please enter your full name.')
      .max(120, 'Name cannot exceed 120 characters.'),
    customerEmail: z
      .string()
      .trim()
      .min(5, 'Please enter a valid email address.')
      .max(VALIDATION_LIMITS.emailMax, 'Email cannot exceed 160 characters.')
      .regex(EMAIL_REGEX, 'Please enter a valid email address.'),
    customerPhone: z
      .string()
      .trim()
      .min(9, 'Please enter a valid Kenyan phone number.')
      .max(20, 'Phone number is too long.')
      .regex(
        KENYAN_PHONE_REGEX,
        'Enter a valid Kenyan phone number (e.g. 0712345678 or +254712345678).',
      ),
    deliveryZoneId: z.string().trim().min(2, 'Please select a delivery zone.').max(64),
    deliveryZoneName: z.string().trim().min(2, 'Delivery zone name is required.').max(100),
    deliveryAddress: z
      .string()
      .trim()
      .min(5, 'Please enter your delivery building, estate, or landmark.')
      .max(300, 'Delivery address cannot exceed 300 characters.'),
    deliveryFeeKes: z.number().finite().min(0, 'Delivery fee cannot be negative.').max(100_000),
    subtotalKes: z.number().finite().positive('Order subtotal must be greater than zero.').max(50_000_000),
    discountKes: z.number().finite().min(0, 'Discount cannot be negative.').max(50_000_000),
    promoCode: z.string().trim().toUpperCase().max(32).regex(/^(?:|[A-Z0-9\-_]{2,32})$/),
    totalKes: z.number().finite().positive('Order total must be greater than zero.').max(50_000_000),
    items: z
      .array(orderLineItemSchema)
      .min(1, 'Order must contain at least one item.')
      .max(VALIDATION_LIMITS.orderItemsMax, `Orders cannot exceed ${VALIDATION_LIMITS.orderItemsMax} line items.`),
    paymentStatus: z.literal('PENDING'),
    paymentMethod: z.string().trim().max(60),
    pesapalDescription: z.string().trim().max(200),
    fulfillmentStatus: z.literal('Processing'),
    notes: z.string().trim().max(VALIDATION_LIMITS.orderNotesMax, 'Order notes cannot exceed 500 characters.'),
  })
  .refine(
    (o) =>
      o.discountKes <= o.subtotalKes &&
      Math.round(o.totalKes) === Math.round(o.subtotalKes) - Math.round(o.discountKes) + Math.round(o.deliveryFeeKes),
    {
      message: 'Order total does not match subtotal minus discount plus delivery fee.',
      path: ['totalKes'],
    },
  );

export const promoCodeSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Promo code must be at least 2 characters.')
      .max(32, 'Promo code cannot exceed 32 characters.')
      .regex(/^[A-Z0-9\-_]+$/, 'Promo code may only use letters, numbers, hyphens, or underscores.'),
    discountType: z.enum(['PERCENT', 'FIXED']),
    value: z.number().finite().positive('Discount value must be greater than zero.').max(10_000_000),
    minOrderKes: z.number().finite().min(0).max(50_000_000),
    maxUses: z.number().int().min(0).max(1_000_000),
    usedCount: z.number().int().min(0).max(1_000_000),
    expiresAt: z.string().trim().max(64),
    active: z.boolean(),
  })
  .refine((p) => (p.discountType === 'PERCENT' ? p.value <= 100 : p.value <= 10_000_000), {
    message: 'Percentage discount cannot exceed 100%.',
    path: ['value'],
  });

export const restockAlertCreateSchema = z.object({
  id: docIdSchema,
  productId: docIdSchema,
  productTitle: z.string().trim().min(1).max(120),
  sku: z.string().trim().min(1).max(48),
  variantSku: z.string().trim().max(64),
  contact: z.string().trim().min(5, 'Enter a valid WhatsApp number or email.').max(160),
  channel: z.enum(['WHATSAPP', 'EMAIL']),
  status: z.literal('PENDING'),
});

export const dataRequestTypeSchema = z.enum(['ACCESS', 'CORRECTION', 'ERASURE', 'OPT_OUT']);
export const dataRequestStatusSchema = z.enum(['PENDING', 'IN_REVIEW', 'COMPLETED', 'REJECTED']);

export const dataRequestCreateSchema = z.object({
  id: docIdSchema,
  requestType: dataRequestTypeSchema,
  contact: z
    .string()
    .trim()
    .min(5, 'Enter a valid email address or Kenyan phone number.')
    .max(VALIDATION_LIMITS.emailMax, 'Contact cannot exceed 160 characters.')
    .refine(
      (val) => EMAIL_REGEX.test(val) || KENYAN_PHONE_REGEX.test(val),
      'Enter a valid email address or Kenyan phone number (e.g. 0712345678).',
    ),
  orderReference: z
    .string()
    .trim()
    .toUpperCase()
    .max(64, 'Order reference cannot exceed 64 characters.')
    .regex(/^(?:|[A-Z0-9\-_]{4,64})$/, 'Order reference format is invalid.'),
  details: z
    .string()
    .trim()
    .max(500, 'Details cannot exceed 500 characters.'),
  status: z.literal('PENDING'),
  resolutionNote: z.literal(''),
});

export const dataRequestUpdateSchema = z.object({
  id: docIdSchema,
  status: dataRequestStatusSchema,
  resolutionNote: z.string().trim().max(400, 'Resolution note cannot exceed 400 characters.'),
});

export const userProfileSchema = z.object({
  uid: docIdSchema,
  displayName: z
    .string()
    .trim()
    .min(2, 'Please enter your full name (at least 2 characters).')
    .max(120, 'Name cannot exceed 120 characters.'),
  email: z
    .string()
    .trim()
    .min(5, 'Please enter a valid email address.')
    .max(VALIDATION_LIMITS.emailMax, 'Email cannot exceed 160 characters.')
    .regex(EMAIL_REGEX, 'Please enter a valid email address.'),
  phone: z
    .string()
    .trim()
    .max(20, 'Phone number is too long.')
    .refine(
      (val) => val === '' || KENYAN_PHONE_REGEX.test(val),
      'Enter a valid Kenyan phone number (e.g. 0712345678 or +254712345678).',
    ),
  deliveryZoneId: z.string().trim().max(64, 'Delivery zone ID is too long.'),
  deliveryAddress: z.string().trim().max(300, 'Delivery address cannot exceed 300 characters.'),
  marketingOptIn: z.boolean(),
});

export const productReviewCreateSchema = z.object({
  id: docIdSchema,
  productId: docIdSchema,
  productTitle: z.string().trim().min(1).max(120),
  authorName: z.string().trim().min(2, 'Please enter your name.').max(80),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(2, 'Add a short review title.').max(100),
  comment: z.string().trim().min(8, 'Please share a few words about your experience.').max(800),
  verifiedPurchase: z.literal(false),
  approved: z.literal(false),
});

export const orderFulfillmentUpdateSchema = z.object({
  merchantReference: docIdSchema,
  fulfillmentStatus: fulfillmentStatusSchema,
  notes: z.string().max(VALIDATION_LIMITS.orderNotesMax, 'Order notes cannot exceed 500 characters.'),
});

export const orderPaymentUpdateSchema = z.object({
  merchantReference: docIdSchema,
  orderTrackingId: z
    .string()
    .trim()
    .max(128, 'Order tracking ID cannot exceed 128 characters.')
    .regex(ORDER_TRACKING_ID_REGEX, 'Order tracking ID format is invalid.'),
  paymentStatus: paymentStatusSchema,
  paymentMethod: z.string().trim().max(60, 'Payment method cannot exceed 60 characters.'),
  pesapalDescription: z.string().trim().max(200, 'Payment description cannot exceed 200 characters.'),
});

export const deliveryZoneSchema = z.object({
  id: z.string().trim().min(1, 'Delivery zone ID is required.').max(64),
  name: z.string().trim().min(2, 'Each delivery zone needs a name.').max(100, 'Zone name cannot exceed 100 characters.'),
  eta: z.string().trim().max(80, 'ETA text cannot exceed 80 characters.'),
  feeKes: z.number().finite('Delivery fee must be a valid number.').min(0, 'Delivery fee cannot be negative.').max(100_000),
  enabled: z.boolean(),
});

const SOCIAL_HTTPS_URL_REGEX = /^https:\/\/[^\s/@?#]+(?::[0-9]+)?(?:[/?#][^\s]*)?$/;

export const socialUrlSchema = z
  .string()
  .trim()
  .max(240, 'Social media URL cannot exceed 240 characters.')
  .refine(
    (val) => val === '' || SOCIAL_HTTPS_URL_REGEX.test(val),
    'Enter a valid https:// URL or leave blank to hide this link.',
  );

export const socialLinksSchema = z.object({
  tiktok: socialUrlSchema,
  instagram: socialUrlSchema,
  linkedin: socialUrlSchema,
  facebook: socialUrlSchema,
});

export const storefrontSettingsSchema = z
  .object({
    announcementText: z.string().trim().max(160, 'Announcement text cannot exceed 160 characters.'),
    announcementEnabled: z.boolean(),
    whatsappPhone: z.string().trim().max(24, 'WhatsApp number cannot exceed 24 characters.'),
    supportPhone: z.string().trim().max(24, 'Support phone cannot exceed 24 characters.'),
    storeLocation: z.string().trim().max(180, 'Store location cannot exceed 180 characters.'),
    maintenanceMode: z.boolean(),
    deliveryZones: z
      .array(deliveryZoneSchema)
      .min(1, 'At least one delivery zone is required.')
      .max(VALIDATION_LIMITS.deliveryZonesMax, `Maximum ${VALIDATION_LIMITS.deliveryZonesMax} delivery zones allowed.`),
    socialLinks: socialLinksSchema.optional(),
  })
  .refine(
    (s) => {
      const seen = new Set<string>();
      for (const z of s.deliveryZones) {
        const key = z.id.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
      }
      return true;
    },
    {
      message: 'Each delivery zone must have a unique name.',
      path: ['deliveryZones'],
    },
  );

export function toFieldErrors(issues: z.ZodIssue[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_form';
    if (!fields[key]) {
      fields[key] = issue.message;
    }
  }
  return fields;
}

export type SafeValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors: Record<string, string>; issues: z.ZodIssue[] };

export function validateSafe<T>(schema: z.ZodType<T>, data: unknown): SafeValidationResult<T> {
  const parsed = schema.safeParse(data);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }
  const fieldErrors = toFieldErrors(parsed.error.issues);
  const message = parsed.error.issues[0]?.message || 'Please check the entered data and try again.';
  return { ok: false, message, fieldErrors, issues: parsed.error.issues };
}

export function validateOrThrow<T>(
  schema: z.ZodType<T>,
  data: unknown,
  fallbackMessage = 'Please check the entered data and try again.',
): T {
  const result = validateSafe(schema, data);
  if (result.ok) {
    return result.data;
  }
  throw new AppError(result.message || fallbackMessage, {
    code: 'VALIDATION_ERROR',
    status: 400,
    fieldErrors: result.fieldErrors,
  });
}
