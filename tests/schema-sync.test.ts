import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  VALIDATION_LIMITS,
  dataRequestCreateSchema,
  dataRequestStatusSchema,
  dataRequestTypeSchema,
  fulfillmentStatusSchema,
  inventoryAdjustmentTypeSchema,
  orderCreateSchema,
  paymentStatusSchema,
  productUpsertSchema,
  storeProductWriteSchema,
  storefrontSettingsSchema,
} from '../src/lib/validation';
import { sanitizeErrorText } from '../src/lib/errorReporting';

const ROOT = process.cwd();
const rulesText = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const serverText = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf8'),
) as {
  entities: Record<
    string,
    {
      properties: Record<string, { maxLength?: number; enum?: string[] }>;
      required: string[];
    }
  >;
};

function parseQuotedList(snippet: string): string[] {
  return Array.from(snippet.matchAll(/'([^']+)'/g)).map((m) => m[1]);
}

function extractRuleFunctionBody(fnName: string): string {
  const start = rulesText.indexOf(`function ${fnName}(`);
  assert.notEqual(start, -1, `Expected firestore.rules to define function ${fnName}`);
  const braceStart = rulesText.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < rulesText.length; i += 1) {
    if (rulesText[i] === '{') depth += 1;
    else if (rulesText[i] === '}') {
      depth -= 1;
      if (depth === 0) return rulesText.slice(braceStart, i + 1);
    }
  }
  throw new Error(`Could not find closing brace for ${fnName}`);
}

function extractHasOnlyKeys(sectionText: string, label: string): string[] {
  const match = sectionText.match(/hasOnly\(\[([\s\S]*?)\]\)/);
  assert.ok(match, `Expected ${label} to contain hasOnly([...])`);
  return parseQuotedList(match[1]);
}

function extractHasAllKeys(sectionText: string, label: string): string[] {
  const match = sectionText.match(/hasAll\(\[([\s\S]*?)\]\)/);
  assert.ok(match, `Expected ${label} to contain hasAll([...])`);
  return parseQuotedList(match[1]);
}

function extractZodObjectKeys(source: string, constName: string): string[] {
  const marker = `const ${constName} = z.object({`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `Expected server.ts to define ${constName}`);
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  let end = -1;
  for (let i = braceStart; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  assert.notEqual(end, -1, `Could not parse body of ${constName}`);
  const body = source.slice(braceStart + 1, end);
  // Capture top-level property names (2-space indented in server.ts)
  return Array.from(body.matchAll(/^\s{2}([a-zA-Z0-9_]+)\s*:/gm)).map((m) => m[1]);
}

function sortStrings(list: string[]): string[] {
  return [...new Set(list)].sort();
}

describe('Schema & firestore.rules synchronization', () => {
  it('keeps Product fields aligned across validation.ts, firestore.rules, blueprint, and server.ts', () => {
    const productFn = extractRuleFunctionBody('isValidProduct');
    const ruleAllowed = sortStrings(extractHasOnlyKeys(productFn, 'isValidProduct'));
    const ruleRequired = sortStrings(extractHasAllKeys(productFn, 'isValidProduct'));

    const zodProductKeys = sortStrings([
      ...Object.keys(storeProductWriteSchema.shape),
      'createdAt',
      'updatedAt',
    ]);
    const blueprintProductKeys = sortStrings(Object.keys(blueprint.entities.Product.properties));
    const blueprintProductRequired = sortStrings(blueprint.entities.Product.required);

    assert.deepEqual(zodProductKeys, ruleAllowed, 'storeProductWriteSchema keys must match isValidProduct hasOnly');
    assert.deepEqual(blueprintProductKeys, ruleAllowed, 'blueprint Product properties must match isValidProduct hasOnly');
    assert.deepEqual(blueprintProductRequired, ruleRequired, 'blueprint Product required must match isValidProduct hasAll');

    // Update affectedKeys() must allow every mutable field except id & createdAt
    const productMatchBlock = rulesText.slice(
      rulesText.indexOf('match /products/{productId}'),
      rulesText.indexOf('match /inventoryLogs/{logId}'),
    );
    const affectedMatch = productMatchBlock.match(/affectedKeys\(\)\.hasOnly\(\[([\s\S]*?)\]\)/);
    assert.ok(affectedMatch, 'products update rule must restrict affectedKeys()');
    const updateAllowed = sortStrings(parseQuotedList(affectedMatch[1]));
    const expectedMutable = sortStrings(
      ruleAllowed.filter((k) => k !== 'id' && k !== 'createdAt'),
    );
    assert.deepEqual(updateAllowed, expectedMutable, 'products update affectedKeys must match mutable Product fields');

    // server.ts createProductSchema REST fields must map cleanly to productUpsertSchema
    const serverProductKeys = sortStrings(extractZodObjectKeys(serverText, 'createProductSchema'));
    const clientUpsertKeys = sortStrings(Object.keys(productUpsertSchema.shape));
    assert.deepEqual(serverProductKeys, clientUpsertKeys, 'server createProductSchema and client productUpsertSchema must expose the same fields');
  });

  it('keeps Product length and size limits in sync with VALIDATION_LIMITS and blueprint', () => {
    const productProps = blueprint.entities.Product.properties;
    assert.equal(productProps.title.maxLength, VALIDATION_LIMITS.titleMax);
    assert.equal(productProps.slug.maxLength, VALIDATION_LIMITS.slugMax);
    assert.equal(productProps.sku.maxLength, VALIDATION_LIMITS.skuMax);
    assert.equal(productProps.category.maxLength, VALIDATION_LIMITS.categoryMax);
    assert.equal(productProps.shortDescription.maxLength, VALIDATION_LIMITS.shortDescriptionMax);
    assert.equal(productProps.description.maxLength, VALIDATION_LIMITS.descriptionMax);
    assert.equal(productProps.details.maxLength, VALIDATION_LIMITS.detailsMax);
    assert.equal(productProps.imageUrl.maxLength, VALIDATION_LIMITS.imageUrlMax);
    assert.equal(productProps.texture.maxLength, VALIDATION_LIMITS.textureMax);
    assert.equal(productProps.laceType.maxLength, VALIDATION_LIMITS.laceTypeMax);
    assert.equal(productProps.hairOrigin.maxLength, VALIDATION_LIMITS.hairOriginMax);
    assert.equal(productProps.capSize.maxLength, VALIDATION_LIMITS.capSizeMax);

    const productFn = extractRuleFunctionBody('isValidProduct');
    assert.match(productFn, new RegExp(`data\\.title\\.size\\(\\) <= ${VALIDATION_LIMITS.titleMax}\\b`));
    assert.match(productFn, new RegExp(`data\\.sku\\.size\\(\\) <= ${VALIDATION_LIMITS.skuMax}\\b`));
    assert.match(productFn, new RegExp(`data\\.description\\.size\\(\\) <= ${VALIDATION_LIMITS.descriptionMax}\\b`));
    assert.match(productFn, new RegExp(`data\\.images\\.size\\(\\) <= ${VALIDATION_LIMITS.imagesMax}\\b`));
    assert.match(productFn, new RegExp(`data\\.lengths\\.size\\(\\) <= ${VALIDATION_LIMITS.lengthsMax}\\b`));
    assert.match(productFn, new RegExp(`data\\.colors\\.size\\(\\) <= ${VALIDATION_LIMITS.colorsMax}\\b`));
    assert.match(productFn, new RegExp(`data\\.densities\\.size\\(\\) <= ${VALIDATION_LIMITS.densitiesMax}\\b`));
    assert.match(productFn, new RegExp(`data\\.pinnedRelatedIds\\.size\\(\\) <= ${VALIDATION_LIMITS.relatedMax}\\b`));
    assert.match(
      serverText,
      new RegExp(`relatedProductIds:\\s*z\\.array\\(z\\.string\\(\\)\\.trim\\(\\)\\.max\\(128\\)\\)\\.max\\(${VALIDATION_LIMITS.relatedMax}\\)`),
    );
  });

  it('keeps Order fields and status enums aligned across validation.ts, firestore.rules, and blueprint', () => {
    const orderFn = extractRuleFunctionBody('isValidOrderBase');
    const ruleAllowed = sortStrings(extractHasOnlyKeys(orderFn, 'isValidOrderBase'));
    const ruleRequired = sortStrings(extractHasAllKeys(orderFn, 'isValidOrderBase'));

    const zodOrderKeys = sortStrings([
      ...Object.keys(orderCreateSchema.shape),
      'createdAt',
      'updatedAt',
    ]);
    const blueprintOrderKeys = sortStrings(Object.keys(blueprint.entities.Order.properties));
    const blueprintOrderRequired = sortStrings(blueprint.entities.Order.required);

    assert.deepEqual(zodOrderKeys, ruleAllowed, 'orderCreateSchema keys must match isValidOrderBase hasOnly');
    const expectedOrderRequired = sortStrings(
      ruleAllowed.filter((k) => k !== 'discountKes' && k !== 'promoCode'),
    );
    assert.deepEqual(ruleRequired, expectedOrderRequired, 'all core Order fields should be required (promo fields optional for legacy compatibility)');
    assert.deepEqual(blueprintOrderKeys, ruleAllowed, 'blueprint Order properties must match isValidOrderBase');
    assert.deepEqual(blueprintOrderRequired, ruleRequired, 'blueprint Order required must match isValidOrderBase');

    // Payment & Fulfillment status enums
    const paymentEnumMatch = orderFn.match(/data\.paymentStatus in \[([^\]]+)\]/);
    assert.ok(paymentEnumMatch, 'isValidOrderBase must enumerate paymentStatus');
    assert.deepEqual(
      sortStrings(parseQuotedList(paymentEnumMatch[1])),
      sortStrings([...paymentStatusSchema.options]),
    );
    assert.deepEqual(
      sortStrings(blueprint.entities.Order.properties.paymentStatus.enum || []),
      sortStrings([...paymentStatusSchema.options]),
    );

    const fulfillmentEnumMatch = orderFn.match(/data\.fulfillmentStatus in \[([^\]]+)\]/);
    assert.ok(fulfillmentEnumMatch, 'isValidOrderBase must enumerate fulfillmentStatus');
    assert.deepEqual(
      sortStrings(parseQuotedList(fulfillmentEnumMatch[1])),
      sortStrings([...fulfillmentStatusSchema.options]),
    );
    assert.deepEqual(
      sortStrings(blueprint.entities.Order.properties.fulfillmentStatus.enum || []),
      sortStrings([...fulfillmentStatusSchema.options]),
    );
  });

  it('keeps StorefrontSettings fields aligned across validation.ts, firestore.rules, and blueprint', () => {
    const settingsFn = extractRuleFunctionBody('isValidStorefrontSettings');
    const ruleAllowed = sortStrings(extractHasOnlyKeys(settingsFn, 'isValidStorefrontSettings'));
    const zodKeys = sortStrings([...Object.keys(storefrontSettingsSchema.shape), 'updatedAt']);
    const blueprintKeys = sortStrings(Object.keys(blueprint.entities.StorefrontSettings.properties));

    assert.deepEqual(zodKeys, ruleAllowed);
    assert.deepEqual(blueprintKeys, ruleAllowed);
  });

  it('keeps InventoryLog adjustment enums aligned across validation.ts, firestore.rules, and server.ts', () => {
    const invFn = extractRuleFunctionBody('isValidInventoryLog');
    const ruleEnumMatch = invFn.match(/data\.adjustmentType in \[([^\]]+)\]/);
    assert.ok(ruleEnumMatch, 'isValidInventoryLog must enumerate adjustmentType');
    assert.deepEqual(
      sortStrings(parseQuotedList(ruleEnumMatch[1])),
      sortStrings([...inventoryAdjustmentTypeSchema.options]),
    );
    assert.deepEqual(
      sortStrings(blueprint.entities.InventoryLogEntry.properties.adjustmentType.enum || []),
      sortStrings([...inventoryAdjustmentTypeSchema.options]),
    );
    const serverEnumMatch = serverText.match(/adjustmentType:\s*z\.enum\(\[([^\]]+)\]\)/);
    assert.ok(serverEnumMatch, 'server.ts adjustInventorySchema must enumerate adjustmentType');
    assert.deepEqual(
      sortStrings(parseQuotedList(serverEnumMatch[1])),
      sortStrings([...inventoryAdjustmentTypeSchema.options]),
    );
    assert.match(
      invFn,
      /data\.adjustmentType in \['SALE', 'DAMAGED', 'GIFT'\] && data\.delta < 0/,
      'firestore.rules must enforce negative delta for SALE, DAMAGED, and GIFT',
    );
  });

  it('keeps StockReservation fields aligned between blueprint and firestore.rules', () => {
    const resFn = extractRuleFunctionBody('isValidStockReservation');
    const ruleAllowed = sortStrings(extractHasOnlyKeys(resFn, 'isValidStockReservation'));
    const ruleRequired = sortStrings(extractHasAllKeys(resFn, 'isValidStockReservation'));
    const blueprintKeys = sortStrings(Object.keys(blueprint.entities.StockReservation.properties));
    const blueprintRequired = sortStrings(blueprint.entities.StockReservation.required);

    assert.deepEqual(blueprintKeys, ruleAllowed);
    assert.deepEqual(blueprintRequired, ruleRequired);
    assert.match(resFn, /data\.items\[data\.items\.size\(\) - 1\]/);
  });

  it('keeps DataRequest fields and enums aligned across validation.ts, firestore.rules, and blueprint', () => {
    const drFn = extractRuleFunctionBody('isValidDataRequest');
    const ruleAllowed = sortStrings(extractHasOnlyKeys(drFn, 'isValidDataRequest'));
    const ruleRequired = sortStrings(extractHasAllKeys(drFn, 'isValidDataRequest'));
    const zodKeys = sortStrings([...Object.keys(dataRequestCreateSchema.shape), 'createdAt', 'updatedAt']);
    const blueprintKeys = sortStrings(Object.keys(blueprint.entities.DataRequest.properties));
    const blueprintRequired = sortStrings(blueprint.entities.DataRequest.required);

    assert.deepEqual(zodKeys, ruleAllowed);
    assert.deepEqual(blueprintKeys, ruleAllowed);
    assert.deepEqual(blueprintRequired, ruleRequired);

    const typeMatch = drFn.match(/data\.requestType in \[([^\]]+)\]/);
    assert.ok(typeMatch, 'isValidDataRequest must enumerate requestType');
    assert.deepEqual(sortStrings(parseQuotedList(typeMatch[1])), sortStrings([...dataRequestTypeSchema.options]));
    assert.deepEqual(
      sortStrings(blueprint.entities.DataRequest.properties.requestType.enum || []),
      sortStrings([...dataRequestTypeSchema.options]),
    );

    const statusMatch = drFn.match(/data\.status in \[([^\]]+)\]/);
    assert.ok(statusMatch, 'isValidDataRequest must enumerate status');
    assert.deepEqual(sortStrings(parseQuotedList(statusMatch[1])), sortStrings([...dataRequestStatusSchema.options]));
    assert.deepEqual(
      sortStrings(blueprint.entities.DataRequest.properties.status.enum || []),
      sortStrings([...dataRequestStatusSchema.options]),
    );

    // Ensure zero public read/list/delete and admin-only PII anonymization paths exist
    assert.match(rulesText, /match \/dataRequests\/\{requestId\}[\s\S]*allow get: if isValidId\(requestId\) && isAdmin\(\);[\s\S]*allow list: if isAdmin\(\);/);
    assert.match(rulesText, /incoming\(\)\.customerEmail == 'redacted@anonymized\.haibahair\.co\.ke'/);
    assert.match(rulesText, /incoming\(\)\.phoneLast4 == '0000'/);
  });

  it('preserves global Firestore security invariants', () => {
    assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
    assert.match(rulesText, /function isValidId\(id\)/);
    assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
    assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
    assert.match(rulesText, /match \/inventoryLogs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
    assert.match(rulesText, /data\.items\[data\.items\.size\(\) - 1\]/);
    assert.match(rulesText, /data\.deliveryZones\[data\.deliveryZones\.size\(\) - 1\]/);
  });

  it('enforces runtime validation rules in Zod schemas', () => {
    const baseProduct = {
      id: 'test-wig-001',
      title: '22" Body Wave HD Lace Unit',
      slug: '22-body-wave-hd-lace-unit',
      sku: 'HH-WIG-099',
      category: 'Lace Wigs',
      tags: ['hd-lace'],
      priceKes: 22500,
      compareAtKes: 25000,
      stock: 5,
      lowStockThreshold: 2,
      published: true,
      featured: false,
      archived: false,
      description: 'Silky 100% virgin human hair.',
      details: '22 inches · 180% density',
      imageUrl: '/images/hero.jpg',
      pinnedRelatedIds: [],
      visualKey: 'lace-wigs',
    };

    assert.equal(storeProductWriteSchema.safeParse(baseProduct).success, true);
    assert.equal(
      storeProductWriteSchema.safeParse({ ...baseProduct, published: true, archived: true }).success,
      false,
      'archived + published must be rejected',
    );
    assert.equal(
      storeProductWriteSchema.safeParse({ ...baseProduct, imageUrl: 'javascript:alert(1)' }).success,
      false,
      'unsafe imageUrl scheme must be rejected',
    );
    assert.equal(
      storeProductWriteSchema.safeParse({ ...baseProduct, priceKes: -100 }).success,
      false,
      'negative price must be rejected',
    );

    const baseOrder = {
      merchantReference: 'HBH-123456-ABCD',
      orderTrackingId: '',
      customerUid: 'guest',
      customerName: 'Amina Hassan',
      customerEmail: 'amina@example.com',
      customerPhone: '+254712345678',
      deliveryZoneId: 'nyali',
      deliveryZoneName: 'Nyali',
      deliveryAddress: 'City Mall, Links Road',
      deliveryFeeKes: 350,
      subtotalKes: 22500,
      discountKes: 0,
      promoCode: '',
      totalKes: 22850,
      items: [
        {
          productId: 'test-wig-001',
          title: '22" Body Wave HD Lace Unit',
          sku: 'HH-WIG-099',
          slug: '22-body-wave-hd-lace-unit',
          imageUrl: '/images/hero.jpg',
          visualKey: 'lace-wigs',
          quantity: 1,
          unitPriceKes: 22500,
          lineTotalKes: 22500,
        },
      ],
      paymentStatus: 'PENDING' as const,
      paymentMethod: 'Pesapal (Pending)',
      pesapalDescription: 'Awaiting redirect',
      fulfillmentStatus: 'Processing' as const,
      notes: '',
    };

    assert.equal(orderCreateSchema.safeParse(baseOrder).success, true);
    assert.equal(
      orderCreateSchema.safeParse({ ...baseOrder, totalKes: 100 }).success,
      false,
      'order total mismatch must be rejected',
    );
    assert.equal(
      orderCreateSchema.safeParse({ ...baseOrder, discountKes: 30000, totalKes: -7150 }).success,
      false,
      'discount exceeding subtotal must be rejected',
    );
  });

  it('redacts tokens, API keys, emails, and phone numbers in sanitizeErrorText', () => {
    const raw =
      'Failed Bearer ya29.abc123def for user amina@haibahair.co.ke phone +254712345678 key=secret999';
    const cleaned = sanitizeErrorText(raw);
    assert.equal(cleaned.includes('ya29.abc123def'), false);
    assert.equal(cleaned.includes('amina@haibahair.co.ke'), false);
    assert.equal(cleaned.includes('254712345678'), false);
    assert.equal(cleaned.includes('secret999'), false);
    assert.match(cleaned, /\[redacted\]/);
    assert.match(cleaned, /\[email-redacted\]/);
    assert.match(cleaned, /\[phone-redacted\]/);
  });
});
