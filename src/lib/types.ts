import { Timestamp } from 'firebase/firestore';

export type PaymentStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REVERSED';

export type FulfillmentStatus =
  | 'Processing'
  | 'Packed'
  | 'Dispatched'
  | 'Delivered'
  | 'Cancelled';

export interface Product {
  id: string;
  title: string;
  slug: string;
  sku: string;
  category: string;
  tags: string[];
  priceKes: number;
  compareAtKes: number;
  stock: number;
  variantStock?: Record<string, number>;
  lowStockThreshold: number;
  published: boolean;
  featured: boolean;
  archived: boolean;
  shortDescription?: string;
  description: string;
  details: string;
  imageUrl: string;
  images?: string[];
  pinnedRelatedIds: string[];
  visualKey: string;
  lengths?: string[];
  colors?: string[];
  densities?: string[];
  texture?: string;
  laceType?: string;
  hairOrigin?: string;
  capSize?: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface OrderLineItem {
  productId: string;
  title: string;
  sku: string;
  slug: string;
  imageUrl: string;
  visualKey: string;
  quantity: number;
  unitPriceKes: number;
  lineTotalKes: number;
}

export interface Order {
  merchantReference: string;
  orderTrackingId: string;
  customerUid: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryZoneId: string;
  deliveryZoneName: string;
  deliveryAddress: string;
  deliveryFeeKes: number;
  subtotalKes: number;
  discountKes: number;
  promoCode: string;
  totalKes: number;
  items: OrderLineItem[];
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  pesapalDescription: string;
  fulfillmentStatus: FulfillmentStatus;
  notes: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface OrderTrackingRecord {
  merchantReference: string;
  phoneLast4: string;
  deliveryZoneName: string;
  deliveryEta: string;
  fulfillmentStatus: FulfillmentStatus;
  paymentStatus: PaymentStatus;
  itemCount: number;
  totalKes: number;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export type StockReservationStatus = 'ACTIVE' | 'CONSUMED' | 'RELEASED';

export interface StockReservationItem {
  productId: string;
  sku: string;
  quantity: number;
}

export interface StockReservation {
  id: string;
  items: StockReservationItem[];
  status: StockReservationStatus;
  expiresAt: Timestamp | string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface RestockAlert {
  id: string;
  productId: string;
  productTitle: string;
  sku: string;
  variantSku: string;
  contact: string;
  channel: 'WHATSAPP' | 'EMAIL';
  status: 'PENDING' | 'NOTIFIED';
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export type DataRequestType = 'ACCESS' | 'CORRECTION' | 'ERASURE' | 'OPT_OUT';
export type DataRequestStatus = 'PENDING' | 'IN_REVIEW' | 'COMPLETED' | 'REJECTED';

export interface DataRequest {
  id: string;
  requestType: DataRequestType;
  contact: string;
  orderReference: string;
  details: string;
  status: DataRequestStatus;
  resolutionNote: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  deliveryZoneId: string;
  deliveryAddress: string;
  marketingOptIn: boolean;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface ProductReview {
  id: string;
  productId: string;
  productTitle: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  approved: boolean;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface DeliveryZone {
  id: string;
  name: string;
  eta: string;
  feeKes: number;
  enabled: boolean;
}

export interface SocialLinks {
  tiktok: string;
  instagram: string;
  linkedin: string;
  facebook: string;
}

export interface StorefrontSettings {
  announcementText: string;
  announcementEnabled: boolean;
  whatsappPhone: string;
  supportPhone: string;
  storeLocation: string;
  maintenanceMode: boolean;
  deliveryZones: DeliveryZone[];
  socialLinks?: SocialLinks;
  updatedAt?: Timestamp | string;
}

export interface CartItem {
  cartKey: string;
  product: Product;
  quantity: number;
  variantLabel?: string;
  unitPriceKes?: number;
  sku?: string;
}

export type CheckoutItemIssueReason =
  | 'UNAVAILABLE'
  | 'OUT_OF_STOCK'
  | 'INSUFFICIENT_STOCK'
  | 'PRICE_CHANGED'
  | 'INVALID_VARIANT';

export interface CheckoutItemIssue {
  productId: string;
  sku?: string;
  title?: string;
  reason: CheckoutItemIssueReason;
  availableStock?: number;
  currentPriceKes?: number;
  expectedPriceKes?: number;
  requestedQty?: number;
}

export interface PesapalConfigStatus {
  mode: 'SANDBOX' | 'LIVE';
  credentialsConfigured: boolean;
  ipnConfigured: boolean;
  ipnFormatValid?: boolean;
  ipnIssue?: string;
  ready?: boolean;
  missingSecrets?: string[];
  appUrlConfigured?: boolean;
  productionReady?: boolean;
  envWarnings?: string[];
  nodeEnv?: string;
  ipnUrl: string;
  callbackUrl: string;
}

export interface PesapalIpnEvent {
  orderTrackingId: string;
  merchantReference: string;
  notificationType: string;
  receivedAt: string;
  verifiedStatus?: PaymentStatus;
  paymentMethod?: string;
  verifiedAmount?: number;
  verifiedCurrency?: string;
  confirmationCode?: string;
}

export interface PesapalStatusResult {
  orderTrackingId: string;
  merchantReference: string;
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  description: string;
  amount: number;
  currency: string;
  confirmationCode?: string;
}

export interface PesapalIpnEntry {
  ipn_id: string;
  url: string;
  ipn_status_description: string;
  ipn_notification_type?: string;
  created_date: string;
  warning?: string;
  note?: string;
}
