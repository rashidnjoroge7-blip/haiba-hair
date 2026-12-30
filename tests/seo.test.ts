import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  DEFAULT_CANONICAL_ORIGIN,
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  buildProductJsonLd,
  buildStoreGraphJsonLd,
  formatProductSeoTitle,
  getRouteSeoMeta,
  injectSeoIntoHtml,
  isCrawlerFriendlyImageUrl,
  normalizePathname,
  resolveOgImageUrl,
  safeJsonLdStringify,
  truncateMetaDescription,
} from '../src/lib/seoSchema.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('SEO configuration & schema helpers', () => {
  it('index.html has optimal title, description, OG/Twitter tags, and valid JSON-LD graph', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
    const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
    assert.ok(titleMatch, 'missing <title>');
    assert.ok(titleMatch[1].length >= 30 && titleMatch[1].length <= 60, `title length ${titleMatch[1].length}`);

    const descMatch = /<meta\s+name="description"\s+content="([^"]+)"/i.exec(html);
    assert.ok(descMatch, 'missing meta description');
    assert.ok(
      descMatch[1].length >= 120 && descMatch[1].length <= 160,
      `description length ${descMatch[1].length}`,
    );

    for (const token of [
      'rel="canonical"',
      'property="og:locale" content="en_KE"',
      'property="og:type" content="website"',
      'property="og:site_name" content="HaibaHair"',
      'property="og:image:width" content="1200"',
      'property="og:image:height" content="630"',
      'property="og:image:alt"',
      'name="twitter:card" content="summary_large_image"',
      'name="twitter:image:alt"',
      'name="geo.region" content="KE-300"',
      'name="robots"',
    ]) {
      assert.ok(html.includes(token), `index.html missing ${token}`);
    }

    const ldMatch = /<script id="haiba-jsonld-store" type="application\/ld\+json">([\s\S]*?)<\/script>/i.exec(html);
    assert.ok(ldMatch, 'missing Store JSON-LD script');
    const parsed = JSON.parse(ldMatch[1]) as { '@graph': Array<Record<string, unknown>> };
    assert.ok(Array.isArray(parsed['@graph']) && parsed['@graph'].length === 2);
    const store = parsed['@graph'][0];
    const site = parsed['@graph'][1];
    assert.equal(store['@type'], 'Store');
    assert.equal(store.currenciesAccepted, 'KES');
    assert.ok(Array.isArray(store.sameAs) && store.sameAs.length === 4);
    assert.equal(site['@type'], 'WebSite');
    assert.ok(site.potentialAction);
  });

  it('public/robots.txt blocks admin/transactional/API routes and references sitemap', () => {
    const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf-8');
    assert.ok(robots.includes('Allow: /'));
    assert.ok(robots.includes('Disallow: /admin'));
    assert.ok(robots.includes('Disallow: /cart'));
    assert.ok(robots.includes('Disallow: /checkout'));
    assert.ok(robots.includes('Disallow: /api/'));
    assert.ok(robots.includes('Sitemap: https://haibahair.co.ke/sitemap.xml'));
  });

  it('public/sitemap.xml includes core public pages and image namespace without admin/cart', () => {
    const xml = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf-8');
    assert.ok(xml.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'));
    for (const loc of ['/', '/shipping', '/returns', '/track', '/privacy', '/terms']) {
      assert.ok(xml.includes(`<loc>https://haibahair.co.ke${loc}</loc>`), `missing ${loc}`);
    }
    assert.ok(!xml.includes('/admin'));
    assert.ok(!xml.includes('/cart'));
    assert.ok(!xml.includes('/checkout'));
  });

  it('normalizes paths and builds clean canonical URLs', () => {
    assert.equal(normalizePathname('/shipping/?ref=wa#top'), '/shipping');
    assert.equal(normalizePathname('/'), '/');
    assert.equal(
      buildCanonicalUrl('https://haibahair.co.ke/', '/products/body-wave/?utm_source=ig'),
      'https://haibahair.co.ke/products/body-wave',
    );
  });

  it('returns noindex for admin, cart, checkout, callback, and 404 routes', () => {
    for (const route of ['/admin', '/admin/products', '/cart', '/checkout', '/checkout/callback', '/does-not-exist']) {
      const meta = getRouteSeoMeta(route);
      assert.ok(meta.robots.includes('noindex'), `${route} should be noindex`);
      assert.equal(meta.includeCanonical, false, `${route} should omit canonical`);
    }
    const home = getRouteSeoMeta('/');
    assert.ok(home.robots.includes('index, follow'));
    assert.equal(home.includeCanonical, true);
  });

  it('filters unbundled /src/ assets from crawler OG images and keeps product JSON-LD accurate', () => {
    assert.equal(isCrawlerFriendlyImageUrl('/src/assets/images/demo.jpg'), false);
    assert.equal(isCrawlerFriendlyImageUrl('https://cdn.example.com/wig.jpg'), true);
    assert.equal(
      resolveOgImageUrl(DEFAULT_CANONICAL_ORIGIN, '/src/assets/images/demo.jpg'),
      'https://haibahair.co.ke/og-image.jpg',
    );

    const productLd = buildProductJsonLd(DEFAULT_CANONICAL_ORIGIN, {
      title: '22" Body Wave HD Lace Unit',
      slug: '22-body-wave-hd-lace-unit',
      sku: 'HH-WIG-001',
      category: 'Lace Wigs',
      description: 'Premium virgin human hair unit crafted for executives across Kenya.',
      priceKes: 22500,
      stockQuantity: 4,
      images: ['/src/assets/images/demo.jpg', 'https://cdn.haibahair.co.ke/body-wave.jpg'],
      reviewStats: { average: 4.9, count: 12 },
    });

    assert.equal(productLd['@type'], 'Product');
    assert.deepEqual(productLd.image, ['https://cdn.haibahair.co.ke/body-wave.jpg']);
    const offers = productLd.offers as Record<string, unknown>;
    assert.equal(offers.priceCurrency, 'KES');
    assert.equal(offers.price, '22500');
    assert.equal(offers.availability, 'https://schema.org/InStock');
    assert.ok(offers.shippingDetails);
    assert.ok(offers.hasMerchantReturnPolicy);
    const rating = productLd.aggregateRating as Record<string, unknown>;
    assert.equal(rating.ratingValue, '4.9');
    assert.equal(rating.reviewCount, 12);
  });

  it('escapes HTML/script breakouts when injecting SEO metadata into HTML templates', () => {
    const template = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
    const maliciousTitle = 'Wig "</script><script>alert(1)</script>';
    const patched = injectSeoIntoHtml(template, {
      title: maliciousTitle,
      description: truncateMetaDescription('Luxury "silk" hair & <closures> crafted for Mombasa professionals.'),
      robots: 'index, follow',
      canonicalUrl: 'https://haibahair.co.ke/products/test',
      ogType: 'product',
      ogImageUrl: 'https://cdn.haibahair.co.ke/test.jpg',
      ogImageAlt: 'Test wig "image"',
      productPriceKes: 18500,
      extraJsonLd: [
        buildBreadcrumbJsonLd(DEFAULT_CANONICAL_ORIGIN, [
          { name: 'Home', path: '/' },
          { name: maliciousTitle, path: '/products/test' },
        ]),
      ],
    });

    assert.ok(!patched.includes('<script>alert(1)</script>'));
    assert.ok(patched.includes('property="og:type" content="product"'));
    assert.ok(patched.includes('property="product:price:amount" content="18500"'));
    assert.ok(patched.includes('property="product:price:currency" content="KES"'));
    assert.ok(patched.includes('id="haiba-jsonld-ssr"'));

    const serialized = safeJsonLdStringify({ name: '</script>' });
    assert.ok(!serialized.includes('</script>'));
    assert.ok(serialized.includes('\\u003c/script\\u003e'));

    const storeGraph = buildStoreGraphJsonLd(DEFAULT_CANONICAL_ORIGIN, {
      socialLinks: {
        tiktok: 'https://www.tiktok.com/@haibahair',
        instagram: 'javascript:alert(1)',
        linkedin: '',
        facebook: 'https://www.facebook.com/haibahair',
      },
    });
    const storeNode = (storeGraph['@graph'] as Array<Record<string, unknown>>)[0];
    assert.deepEqual(storeNode.sameAs, [
      'https://www.tiktok.com/@haibahair',
      'https://www.facebook.com/haibahair',
    ]);

    assert.ok(formatProductSeoTitle('Very Long Executive Luxury Raw Human Hair HD Lace Wig Unit Name That Exceeds Limits', 29500).length <= 70);
  });
});
