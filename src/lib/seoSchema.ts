export const SITE_NAME = 'HaibaHair';
export const SITE_DOMAIN = 'haibahair.co.ke';
export const DEFAULT_CANONICAL_ORIGIN = 'https://haibahair.co.ke';
export const DEFAULT_SEO_TITLE = 'HaibaHair — Executive Human Hair | haibahair.co.ke';
export const DEFAULT_SEO_DESCRIPTION =
  'Shop refined 100% human hair wigs, virgin bundles, and HD closures. Same-day Mombasa delivery and tracked nationwide Kenya courier.';
export const DEFAULT_OG_IMAGE_PATH = '/og-image.jpg';
export const DEFAULT_OG_IMAGE_ALT = 'HaibaHair executive 100% human hair wigs, bundles, and HD closures in Mombasa, Kenya';
export const DEFAULT_OG_LOCALE = 'en_KE';
export const DEFAULT_WHATSAPP_PHONE = '+254722104820';

export const DEFAULT_SOCIAL_SAME_AS: string[] = [
  'https://www.tiktok.com/@haibahair',
  'https://www.instagram.com/haibahair',
  'https://www.linkedin.com/company/haibahair',
  'https://www.facebook.com/haibahair',
];

export interface RouteSeoMeta {
  title: string;
  description: string;
  robots: string;
  breadcrumbLabel?: string;
  includeCanonical: boolean;
}

export const STATIC_ROUTE_META: Record<string, RouteSeoMeta> = {
  '/': {
    title: DEFAULT_SEO_TITLE,
    description: DEFAULT_SEO_DESCRIPTION,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    includeCanonical: true,
  },
  '/shipping': {
    title: 'Shipping & Delivery — Mombasa & Kenya | HaibaHair',
    description:
      'Same-day discreet Mombasa delivery and tracked nationwide Kenya courier rates from HaibaHair (haibahair.co.ke).',
    robots: 'index, follow',
    breadcrumbLabel: 'Shipping & Delivery',
    includeCanonical: true,
  },
  '/returns': {
    title: 'Returns & Exchanges — 48-Hour Policy | HaibaHair',
    description:
      'Review HaibaHair hygiene standards and 48-hour exchange policy for unworn human hair wigs, bundles, and closures.',
    robots: 'index, follow',
    breadcrumbLabel: 'Returns & Exchanges',
    includeCanonical: true,
  },
  '/privacy': {
    title: 'Privacy Policy & Data Protection | HaibaHair',
    description:
      'Learn how HaibaHair protects customer order information in line with the Kenya Data Protection Act (KDPA, 2019).',
    robots: 'index, follow',
    breadcrumbLabel: 'Privacy Policy',
    includeCanonical: true,
  },
  '/terms': {
    title: 'Terms of Service | HaibaHair',
    description:
      'Pricing in KES, order confirmation, payment verification, and human hair care terms for haibahair.co.ke.',
    robots: 'index, follow',
    breadcrumbLabel: 'Terms of Service',
    includeCanonical: true,
  },
  '/track': {
    title: 'Track Your Order | HaibaHair',
    description:
      'Check live dispatch and payment status for your HaibaHair Mombasa or nationwide Kenya delivery.',
    robots: 'index, follow',
    breadcrumbLabel: 'Track Order',
    includeCanonical: true,
  },
  '/cart': {
    title: 'Your Shopping Bag | HaibaHair',
    description:
      'Review your selected HaibaHair units and checkout securely via Pesapal M-Pesa/card or WhatsApp concierge.',
    robots: 'noindex, nofollow',
    includeCanonical: false,
  },
  '/checkout': {
    title: 'Secure Checkout | HaibaHair',
    description:
      'Complete your HaibaHair order with Mombasa same-day or nationwide Kenya delivery and verified payment.',
    robots: 'noindex, nofollow',
    includeCanonical: false,
  },
  '/checkout/callback': {
    title: 'Payment Verification | HaibaHair',
    description: 'Verifying your HaibaHair order payment status.',
    robots: 'noindex, nofollow',
    includeCanonical: false,
  },
  '/account': {
    title: 'My Account | HaibaHair',
    description: 'Manage your HaibaHair profile, saved delivery details, and order history.',
    robots: 'noindex, nofollow',
    includeCanonical: false,
  },
  '/profile': {
    title: 'My Profile | HaibaHair',
    description: 'Manage your HaibaHair profile, saved delivery details, and order history.',
    robots: 'noindex, nofollow',
    includeCanonical: false,
  },
  '/login': {
    title: 'Sign In | HaibaHair',
    description: 'Sign in to your HaibaHair account for faster checkout and order history.',
    robots: 'noindex, nofollow',
    includeCanonical: false,
  },
  '/signup': {
    title: 'Create Account | HaibaHair',
    description: 'Create a HaibaHair account to save delivery details and track orders.',
    robots: 'noindex, nofollow',
    includeCanonical: false,
  },
};

export interface SeoProductInput {
  title: string;
  slug: string;
  sku?: string;
  category?: string;
  description?: string;
  shortDescription?: string;
  priceKes: number;
  stockQuantity: number;
  images?: string[];
  reviewStats?: {
    average: number;
    count: number;
  };
}

export interface SeoStoreSettingsInput {
  storeLocation?: string;
  whatsappPhone?: string;
  supportPhone?: string;
  socialLinks?: {
    tiktok?: string;
    instagram?: string;
    linkedin?: string;
    facebook?: string;
  };
}

export function normalizePathname(rawPathname: string): string {
  const withoutQuery = (rawPathname || '/').split('?')[0].split('#')[0].trim() || '/';
  const withLeadingSlash = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  if (withLeadingSlash === '/') return '/';
  return withLeadingSlash.replace(/\/+$/, '') || '/';
}

export function buildCanonicalUrl(origin: string, rawPathname: string): string {
  const cleanOrigin = (origin || DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, '');
  const cleanPath = normalizePathname(rawPathname);
  return `${cleanOrigin}${cleanPath}`;
}

export function toAbsoluteSeoUrl(origin: string, maybeRelative: string): string {
  const cleanOrigin = (origin || DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, '');
  const raw = (maybeRelative || '').trim();
  if (!raw) return `${cleanOrigin}${DEFAULT_OG_IMAGE_PATH}`;
  if (/^https?:\/\//i.test(raw)) return raw;
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  return `${cleanOrigin}${normalized}`;
}

export function isCrawlerFriendlyImageUrl(url: string): boolean {
  const raw = (url || '').trim();
  if (!raw) return false;
  // Unbundled Vite /src/assets paths won't exist on production servers for social crawlers
  if (raw.startsWith('/src/')) return false;
  return true;
}

export function resolveOgImageUrl(origin: string, candidate?: string): string {
  if (candidate && isCrawlerFriendlyImageUrl(candidate)) {
    return toAbsoluteSeoUrl(origin, candidate);
  }
  return toAbsoluteSeoUrl(origin, DEFAULT_OG_IMAGE_PATH);
}

export function truncateMetaDescription(raw: string, maxLen = 158): string {
  const compact = (raw || DEFAULT_SEO_DESCRIPTION).replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  const sliced = compact.slice(0, maxLen - 3).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  return `${lastSpace > maxLen * 0.65 ? sliced.slice(0, lastSpace) : sliced}...`;
}

export function formatProductSeoTitle(title: string, priceKes: number): string {
  const base = `${title.trim()} — KES ${Math.round(priceKes).toLocaleString('en-KE')} | ${SITE_NAME}`;
  if (base.length <= 70) return base;
  const short = `${title.trim()} | ${SITE_NAME}`;
  return short.length <= 70 ? short : `${title.trim().slice(0, 56).trimEnd()}… | ${SITE_NAME}`;
}

export function escapeHtmlAttr(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeXml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function safeJsonLdStringify(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function getRouteSeoMeta(pathname: string): RouteSeoMeta {
  const clean = normalizePathname(pathname);
  if (clean.startsWith('/admin')) {
    return {
      title: clean === '/admin/login' ? 'Admin Sign In | HaibaHair' : 'Admin Portal | HaibaHair',
      description: 'Protected HaibaHair store administration portal.',
      robots: 'noindex, nofollow',
      includeCanonical: false,
    };
  }
  const known = STATIC_ROUTE_META[clean];
  if (known) return known;
  return {
    title: 'Page Not Found (404) | HaibaHair',
    description: 'The requested page could not be found on HaibaHair (haibahair.co.ke).',
    robots: 'noindex, follow',
    includeCanonical: false,
  };
}

export function buildStoreGraphJsonLd(
  origin: string,
  settings?: SeoStoreSettingsInput,
): Record<string, unknown> {
  const cleanOrigin = (origin || DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, '');
  const sameAs = settings?.socialLinks
    ? Object.values(settings.socialLinks).filter(
        (u): u is string => typeof u === 'string' && /^https:\/\//i.test(u.trim()),
      )
    : DEFAULT_SOCIAL_SAME_AS;
  const phone = (settings?.supportPhone || settings?.whatsappPhone || DEFAULT_WHATSAPP_PHONE).trim();

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Store',
        '@id': `${cleanOrigin}/#store`,
        name: SITE_NAME,
        url: `${cleanOrigin}/`,
        logo: `${cleanOrigin}/pwa-512x512.png`,
        image: `${cleanOrigin}${DEFAULT_OG_IMAGE_PATH}`,
        description: DEFAULT_SEO_DESCRIPTION,
        priceRange: 'KES',
        currenciesAccepted: 'KES',
        paymentAccepted: 'M-Pesa, Visa, Mastercard, Pesapal',
        telephone: phone,
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Links Road, Nyali',
          addressLocality: 'Mombasa',
          addressRegion: 'Mombasa County',
          addressCountry: 'KE',
        },
        areaServed: [
          { '@type': 'City', name: 'Mombasa' },
          { '@type': 'City', name: 'Nairobi' },
          { '@type': 'Country', name: 'Kenya' },
        ],
        openingHoursSpecification: [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
            opens: '09:00',
            closes: '18:00',
          },
        ],
        contactPoint: {
          '@type': 'ContactPoint',
          telephone: phone,
          contactType: 'customer service',
          areaServed: 'KE',
          availableLanguage: ['en', 'sw'],
        },
        ...(sameAs.length > 0 ? { sameAs } : {}),
      },
      {
        '@type': 'WebSite',
        '@id': `${cleanOrigin}/#website`,
        url: `${cleanOrigin}/`,
        name: SITE_NAME,
        inLanguage: 'en-KE',
        publisher: {
          '@id': `${cleanOrigin}/#store`,
        },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${cleanOrigin}/?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}

export function buildBreadcrumbJsonLd(
  origin: string,
  items: Array<{ name: string; path: string }>,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: buildCanonicalUrl(origin, item.path),
    })),
  };
}

export function buildProductJsonLd(
  origin: string,
  product: SeoProductInput,
): Record<string, unknown> {
  const productPath = `/products/${encodeURIComponent(product.slug)}`;
  const url = buildCanonicalUrl(origin, productPath);
  const description = truncateMetaDescription(
    product.shortDescription || product.description || DEFAULT_SEO_DESCRIPTION,
  );
  const validImages = (product.images || [])
    .filter((img) => isCrawlerFriendlyImageUrl(img))
    .map((img) => toAbsoluteSeoUrl(origin, img));
  const imageList = validImages.length > 0 ? validImages : [toAbsoluteSeoUrl(origin, DEFAULT_OG_IMAGE_PATH)];

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    ...(product.sku ? { sku: product.sku } : {}),
    ...(product.category ? { category: product.category } : {}),
    description,
    image: imageList,
    brand: {
      '@type': 'Brand',
      name: SITE_NAME,
    },
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'KES',
      price: String(Math.round(product.priceKes)),
      availability:
        product.stockQuantity > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: {
        '@type': 'Organization',
        name: SITE_NAME,
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'KE',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 1,
            unitCode: 'DAY',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 2,
            unitCode: 'DAY',
          },
        },
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'KE',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 2,
        returnMethod: 'https://schema.org/ReturnByMail',
      },
    },
  };

  if (product.reviewStats && product.reviewStats.count > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: product.reviewStats.average.toFixed(1),
      reviewCount: product.reviewStats.count,
    };
  }

  return schema;
}

export interface ServerHtmlSeoPatch {
  title: string;
  description: string;
  robots: string;
  canonicalUrl?: string;
  ogType?: 'website' | 'product';
  ogImageUrl: string;
  ogImageAlt?: string;
  productPriceKes?: number;
  extraJsonLd?: Array<Record<string, unknown>>;
}

function replaceTag(html: string, pattern: RegExp, replacement: string): string {
  return pattern.test(html) ? html.replace(pattern, replacement) : html;
}

export function injectSeoIntoHtml(templateHtml: string, patch: ServerHtmlSeoPatch): string {
  let html = templateHtml;
  const safeTitle = escapeHtmlAttr(patch.title);
  const safeDesc = escapeHtmlAttr(patch.description);
  const safeRobots = escapeHtmlAttr(patch.robots);
  const safeOgImage = escapeHtmlAttr(patch.ogImageUrl);
  const safeOgImageAlt = escapeHtmlAttr(patch.ogImageAlt || DEFAULT_OG_IMAGE_ALT);
  const safeOgType = patch.ogType || 'website';

  html = replaceTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  html = replaceTag(
    html,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="robots" content="${safeRobots}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${safeOgType}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${safeOgImage}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:alt" content="${safeOgImageAlt}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${safeTitle}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${safeDesc}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${safeOgImage}" />`,
  );
  html = replaceTag(
    html,
    /<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image:alt" content="${safeOgImageAlt}" />`,
  );

  if (patch.canonicalUrl) {
    const safeCanonical = escapeHtmlAttr(patch.canonicalUrl);
    html = replaceTag(
      html,
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${safeCanonical}" />`,
    );
    html = replaceTag(
      html,
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${safeCanonical}" />`,
    );
  } else {
    html = html.replace(/\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, '');
    html = html.replace(/\s*<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, '');
  }

  const headAdditions: string[] = [];
  if (typeof patch.productPriceKes === 'number' && Number.isFinite(patch.productPriceKes)) {
    headAdditions.push(
      `<meta property="product:price:amount" content="${Math.round(patch.productPriceKes)}" />`,
      `<meta property="product:price:currency" content="KES" />`,
    );
  }
  if (patch.extraJsonLd && patch.extraJsonLd.length > 0) {
    for (const block of patch.extraJsonLd) {
      headAdditions.push(
        `<script id="haiba-jsonld-ssr" type="application/ld+json">${safeJsonLdStringify(block)}</script>`,
      );
    }
  }
  if (headAdditions.length > 0) {
    html = html.replace('</head>', `    ${headAdditions.join('\n    ')}\n  </head>`);
  }

  return html;
}
