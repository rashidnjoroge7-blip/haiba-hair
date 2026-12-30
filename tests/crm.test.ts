import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCustomerProfiles,
  isRedactedOrder,
  matchesCustomerSearch,
  REDACTED_ORDER_FIELDS,
} from '../src/lib/crm';
import { canonicalizeKenyanPhone } from '../src/lib/format';
import type { Order } from '../src/lib/types';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    merchantReference: 'HBH-TEST-001',
    orderTrackingId: '',
    customerUid: 'guest',
    customerName: 'Amina Hassan',
    customerEmail: 'amina@example.com',
    customerPhone: '0712345678',
    deliveryZoneId: 'nyali',
    deliveryZoneName: 'Nyali',
    deliveryAddress: 'City Mall, Links Road',
    deliveryFeeKes: 200,
    subtotalKes: 22500,
    discountKes: 0,
    promoCode: '',
    totalKes: 22700,
    items: [
      {
        productId: 'wig-1',
        title: '22" Body Wave HD Lace Unit',
        sku: 'HH-WIG-001',
        slug: '22-body-wave-hd-lace-unit',
        imageUrl: '/images/hero.jpg',
        visualKey: 'lace-wig',
        quantity: 1,
        unitPriceKes: 22500,
        lineTotalKes: 22500,
      },
    ],
    paymentStatus: 'COMPLETED',
    paymentMethod: 'M-Pesa',
    pesapalDescription: 'Paid',
    fulfillmentStatus: 'Delivered',
    notes: '',
    createdAt: '2026-12-10T10:00:00.000Z',
    ...overrides,
  };
}

describe('CRM aggregation & deduplication', () => {
  it('canonicalizes Kenyan phone formats to 254xxxxxxxxx', () => {
    assert.equal(canonicalizeKenyanPhone('0712 345 678'), '254712345678');
    assert.equal(canonicalizeKenyanPhone('+254 712-345-678'), '254712345678');
    assert.equal(canonicalizeKenyanPhone('254712345678'), '254712345678');
    assert.equal(canonicalizeKenyanPhone('0110 223344'), '254110223344');
    assert.equal(canonicalizeKenyanPhone(''), '');
  });

  it('merges repeat buyers across 07xx, +2547xx, and matching emails into one profile', () => {
    const orders: Order[] = [
      makeOrder({
        merchantReference: 'HBH-1',
        customerPhone: '0712 345 678',
        customerEmail: 'amina@example.com',
        totalKes: 15000,
        createdAt: '2026-12-01T08:00:00.000Z',
      }),
      makeOrder({
        merchantReference: 'HBH-2',
        customerPhone: '+254712345678',
        customerEmail: 'amina@example.com',
        deliveryZoneName: 'Bamburi',
        totalKes: 18000,
        createdAt: '2026-12-15T08:00:00.000Z',
      }),
      makeOrder({
        merchantReference: 'HBH-3',
        customerPhone: '0799000111',
        customerEmail: 'AMINA@example.com',
        totalKes: 5000,
        createdAt: '2026-12-20T08:00:00.000Z',
      }),
    ];

    const res = buildCustomerProfiles(orders);
    assert.equal(res.customers.length, 1);
    const amina = res.customers[0];
    assert.equal(amina.orderCount, 3);
    assert.equal(amina.completedOrderCount, 3);
    assert.equal(amina.verifiedSpendKes, 38000);
    assert.equal(amina.segment, 'VIP');
    assert.equal(amina.canonicalPhone, '254799000111');
    assert.equal(res.vipBuyerCount, 1);
    assert.equal(res.repeatBuyerCount, 1);
  });

  it('excludes failed, reversed, pending, and cancelled orders from verified spend and repeat count', () => {
    const orders: Order[] = [
      makeOrder({
        merchantReference: 'HBH-OK',
        paymentStatus: 'COMPLETED',
        fulfillmentStatus: 'Delivered',
        totalKes: 10000,
      }),
      makeOrder({
        merchantReference: 'HBH-PEND',
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'Processing',
        totalKes: 12000,
      }),
      makeOrder({
        merchantReference: 'HBH-FAIL',
        paymentStatus: 'FAILED',
        fulfillmentStatus: 'Processing',
        totalKes: 50000,
      }),
      makeOrder({
        merchantReference: 'HBH-CANC',
        paymentStatus: 'COMPLETED',
        fulfillmentStatus: 'Cancelled',
        totalKes: 20000,
      }),
    ];

    const res = buildCustomerProfiles(orders);
    assert.equal(res.customers.length, 1);
    const buyer = res.customers[0];
    assert.equal(buyer.orderCount, 4);
    assert.equal(buyer.completedOrderCount, 1);
    assert.equal(buyer.pendingOrderCount, 1);
    assert.equal(buyer.cancelledOrFailedCount, 2);
    assert.equal(buyer.verifiedSpendKes, 10000);
    assert.equal(buyer.pendingSpendKes, 12000);
    assert.equal(buyer.totalOrderValueKes, 92000);
    assert.equal(buyer.segment, 'NEEDS_FOLLOW_UP');
    assert.equal(res.repeatBuyerCount, 0);
    assert.equal(res.pendingFollowUpCount, 1);
    assert.equal(res.totalVerifiedRevenueKes, 10000);
  });

  it('isolates KDPA-redacted orders so they never merge into a fake customer profile', () => {
    const orders: Order[] = [
      makeOrder({
        merchantReference: 'HBH-RED-1',
        customerName: REDACTED_ORDER_FIELDS.customerName,
        customerEmail: REDACTED_ORDER_FIELDS.customerEmail,
        customerPhone: REDACTED_ORDER_FIELDS.customerPhone,
        deliveryAddress: REDACTED_ORDER_FIELDS.deliveryAddress,
        totalKes: 25000,
      }),
      makeOrder({
        merchantReference: 'HBH-RED-2',
        customerName: REDACTED_ORDER_FIELDS.customerName,
        customerEmail: REDACTED_ORDER_FIELDS.customerEmail,
        customerPhone: REDACTED_ORDER_FIELDS.customerPhone,
        deliveryAddress: REDACTED_ORDER_FIELDS.deliveryAddress,
        totalKes: 19000,
      }),
      makeOrder({
        merchantReference: 'HBH-REAL',
        customerName: 'Wanjiku Mwangi',
        customerEmail: 'wanjiku@example.com',
        customerPhone: '+254722111222',
        totalKes: 13500,
      }),
    ];

    assert.equal(isRedactedOrder(orders[0]), true);
    assert.equal(isRedactedOrder(orders[2]), false);

    const res = buildCustomerProfiles(orders);
    assert.equal(res.redactedOrderCount, 2);
    assert.equal(res.customers.length, 1);
    assert.equal(res.customers[0].name, 'Wanjiku Mwangi');
    assert.equal(res.totalVerifiedRevenueKes, 13500);
  });

  it('matches customer search across local phone format, product title, and order reference', () => {
    const res = buildCustomerProfiles([
      makeOrder({
        merchantReference: 'HBH-XYZ-99',
        customerPhone: '+254712345678',
      }),
    ]);
    const c = res.customers[0];
    assert.equal(matchesCustomerSearch(c, '0712345678'), true);
    assert.equal(matchesCustomerSearch(c, 'body wave'), true);
    assert.equal(matchesCustomerSearch(c, 'hbh-xyz-99'), true);
    assert.equal(matchesCustomerSearch(c, '0799999999'), false);
  });
});
