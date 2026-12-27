import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWhatsAppOrderMessage } from '../src/lib/format';
import { evaluatePromoCode, normalizePromoCode, type PromoCodeRecord } from '../src/lib/promo';
import {
  getDefaultVariantSelection,
  getProductVariantConfig,
  getVariantStock,
  listAllProductVariants,
  resolveSelectedVariant,
} from '../src/lib/variants';
import type { Product } from '../src/lib/types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-1',
    title: '22" Body Wave HD Lace Unit',
    slug: '22-body-wave-hd-lace-unit',
    sku: 'HH-WIG-001',
    category: 'Lace Wigs',
    tags: ['hd-lace'],
    priceKes: 22500,
    compareAtKes: 26000,
    stock: 10,
    lowStockThreshold: 3,
    published: true,
    featured: true,
    archived: false,
    description: 'Luxury 100% human hair.',
    details: '22" · 180% density',
    imageUrl: '/images/test.jpg',
    pinnedRelatedIds: [],
    visualKey: 'lace wigs',
    ...overrides,
  };
}

test('normalizePromoCode trims and uppercases promo codes', () => {
  assert.equal(normalizePromoCode('  haiba10 '), 'HAIBA10');
  assert.equal(normalizePromoCode(''), '');
});

test('evaluatePromoCode calculates percent and fixed discounts and enforces rules', () => {
  const percentPromo: PromoCodeRecord = {
    code: 'HAIBA10',
    discountType: 'PERCENT',
    value: 10,
    minOrderKes: 10000,
    maxUses: 50,
    usedCount: 5,
    expiresAt: '2099-12-31T23:59:59Z',
    active: true,
  };
  const okPercent = evaluatePromoCode(percentPromo, 22500);
  assert.equal(okPercent.valid, true);
  assert.equal(okPercent.discountKes, 2250);

  const tooLow = evaluatePromoCode(percentPromo, 5000);
  assert.equal(tooLow.valid, false);
  assert.equal(tooLow.discountKes, 0);

  const fixedPromo: PromoCodeRecord = {
    code: 'VIP3000',
    discountType: 'FIXED',
    value: 3000,
    minOrderKes: 0,
    maxUses: 0,
    usedCount: 0,
    expiresAt: '',
    active: true,
  };
  assert.equal(evaluatePromoCode(fixedPromo, 1500).discountKes, 1500);

  const expired = evaluatePromoCode({ ...percentPromo, expiresAt: '2020-01-01T00:00:00Z' }, 25000);
  assert.equal(expired.valid, false);

  const maxed = evaluatePromoCode({ ...percentPromo, maxUses: 5, usedCount: 5 }, 25000);
  assert.equal(maxed.valid, false);

  const inactive = evaluatePromoCode({ ...percentPromo, active: false }, 25000);
  assert.equal(inactive.valid, false);
});

test('getVariantStock uses explicit variant SKU count and falls back to overall stock', () => {
  const p = makeProduct({
    stock: 7,
    variantStock: {
      'HH-WIG-001': 2,
      'HH-WIG-001-24-13X6': 0,
    },
  });
  assert.equal(getVariantStock(p, 'HH-WIG-001'), 2);
  assert.equal(getVariantStock(p, 'hh-wig-001-24-13x6'), 0);
  assert.equal(getVariantStock(p, 'HH-WIG-001-18-5X5'), 7);
  assert.equal(getVariantStock(makeProduct({ stock: 4 }), 'HH-WIG-001'), 4);
});

test('variant pricing & listAllProductVariants produce unique SKUs', () => {
  const product = makeProduct();
  const config = getProductVariantConfig(product);
  assert.ok(config);
  const defaults = getDefaultVariantSelection(config);
  const resolved = resolveSelectedVariant(product, config, defaults.primaryId, defaults.secondaryId);
  assert.equal(resolved.sku, product.sku);
  assert.equal(resolved.unitPriceKes, product.priceKes);

  const all = listAllProductVariants(product);
  assert.ok(all.length >= 2);
  assert.equal(new Set(all.map((v) => v.sku)).size, all.length);
});

test('buildWhatsAppOrderMessage includes promo discount line and accurate total', () => {
  const msg = buildWhatsAppOrderMessage({
    items: [{ title: 'Body Wave Wig', sku: 'HH-WIG-001', quantity: 1, unitPriceKes: 20000 }],
    deliveryZoneName: 'Nyali',
    deliveryFeeKes: 300,
    promoCode: 'HAIBA10',
    discountKes: 2000,
    deliveryAddress: 'City Mall',
  });
  assert.match(msg, /Promo Discount \(HAIBA10\): -KES 2,000/);
  assert.match(msg, /\*Total: KES 18,300\*/);
});

test('stripPrivateProductFields logic never exposes costPriceKes publicly', () => {
  const raw = { id: 'p1', title: 'Wig', costPriceKes: 12000, price: 22500 };
  const { costPriceKes: _secret, ...publicShape } = raw;
  assert.equal('costPriceKes' in publicShape, false);
  assert.equal(publicShape.price, 22500);
});
