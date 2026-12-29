import type { Product } from './types';

const DEFAULT_TITLE = 'HaibaHair — Executive Human Hair | haibahair.co.ke';
const DEFAULT_DESCRIPTION =
  'HaibaHair — refined midrange human hair wigs, virgin bundles, and HD closures crafted for career women, executives, and professionals across Kenya.';
const DEFAULT_OG_IMAGE = '/og-image.jpg';
const JSON_LD_SCRIPT_ID = 'haiba-jsonld-product';

function setMetaByName(name: string, content: string): void {
  let tag = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute('name', name);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function setMetaByProperty(property: string, content: string): void {
  let tag = document.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute('property', property);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function setCanonical(url: string): void {
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function toAbsoluteUrl(maybeRelative: string): string {
  if (!maybeRelative) return `${window.location.origin}${DEFAULT_OG_IMAGE}`;
  if (/^https?:\/\//i.test(maybeRelative)) return maybeRelative;
  const normalized = maybeRelative.startsWith('/') ? maybeRelative : `/${maybeRelative}`;
  return `${window.location.origin}${normalized}`;
}

const ROUTE_META: Record<string, { title: string; description: string }> = {
  '/shipping': {
    title: 'Shipping & Delivery — Mombasa & Kenya | HaibaHair',
    description:
      'Same-day discreet Mombasa delivery and tracked nationwide Kenya courier rates from HaibaHair (haibahair.co.ke).',
  },
  '/returns': {
    title: 'Returns & Exchanges — 48-Hour Policy | HaibaHair',
    description:
      'Review HaibaHair hygiene standards and 48-hour exchange policy for unworn human hair wigs, bundles, and closures.',
  },
  '/privacy': {
    title: 'Privacy Policy & Data Protection | HaibaHair',
    description:
      'Learn how HaibaHair protects customer order information in line with the Kenya Data Protection Act (KDPA, 2019).',
  },
  '/terms': {
    title: 'Terms of Service | HaibaHair',
    description:
      'Pricing in KES, order confirmation, payment verification, and human hair care terms for haibahair.co.ke.',
  },
  '/track': {
    title: 'Track Your Order | HaibaHair',
    description:
      'Check live dispatch and payment status for your HaibaHair Mombasa or nationwide Kenya delivery.',
  },
  '/cart': {
    title: 'Your Shopping Bag | HaibaHair',
    description:
      'Review your selected HaibaHair units and checkout securely via Pesapal M-Pesa/card or WhatsApp concierge.',
  },
  '/checkout': {
    title: 'Secure Checkout | HaibaHair',
    description:
      'Complete your HaibaHair order with Mombasa same-day or nationwide Kenya delivery and verified payment.',
  },
};

function removeMetaByProperty(property: string): void {
  const tag = document.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
  if (tag) tag.remove();
}

export function resetDefaultSeo(pathname = window.location.pathname): void {
  const routeCopy = ROUTE_META[pathname] || {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  };
  document.title = routeCopy.title;
  const canonicalUrl = `${window.location.origin}${pathname || '/'}`;
  setMetaByName('description', routeCopy.description);
  setMetaByProperty('og:title', routeCopy.title);
  setMetaByProperty('og:description', routeCopy.description);
  setMetaByProperty('og:type', 'website');
  setMetaByProperty('og:url', canonicalUrl);
  setMetaByProperty('og:image', toAbsoluteUrl(DEFAULT_OG_IMAGE));
  removeMetaByProperty('product:price:amount');
  removeMetaByProperty('product:price:currency');
  setMetaByName('robots', 'index, follow');
  setMetaByName('twitter:card', 'summary_large_image');
  setMetaByName('twitter:title', routeCopy.title);
  setMetaByName('twitter:description', routeCopy.description);
  setMetaByName('twitter:image', toAbsoluteUrl(DEFAULT_OG_IMAGE));
  setCanonical(canonicalUrl);
  const existing = document.getElementById(JSON_LD_SCRIPT_ID);
  if (existing) existing.remove();
}

export function applyAdminSeo(pathname = window.location.pathname): void {
  document.title =
    pathname === '/admin/login' ? 'Admin Sign In | HaibaHair' : 'Admin Portal | HaibaHair';
  setMetaByName('robots', 'noindex, nofollow');
  removeMetaByProperty('product:price:amount');
  removeMetaByProperty('product:price:currency');
  const existing = document.getElementById(JSON_LD_SCRIPT_ID);
  if (existing) existing.remove();
}

export function applyProductSeo(product: Product, reviewStats?: { average: number; count: number }): void {
  const title = `${product.title} — KES ${product.priceKes.toLocaleString('en-KE')} | HaibaHair`.slice(0, 80);
  const descBase = (product.shortDescription || product.description || DEFAULT_DESCRIPTION).replace(/\s+/g, ' ').trim();
  const description = descBase.length > 158 ? `${descBase.slice(0, 155)}...` : descBase;
  const url = `${window.location.origin}/products/${encodeURIComponent(product.slug)}`;
  const imageUrl = toAbsoluteUrl(product.imageUrl || DEFAULT_OG_IMAGE);

  document.title = title;
  setMetaByName('description', description);
  setMetaByProperty('og:title', title);
  setMetaByProperty('og:description', description);
  setMetaByProperty('og:type', 'product');
  setMetaByProperty('og:url', url);
  setMetaByProperty('og:image', imageUrl);
  setMetaByProperty('product:price:amount', String(product.priceKes));
  setMetaByProperty('product:price:currency', 'KES');
  setMetaByName('robots', 'index, follow');
  setMetaByName('twitter:card', 'summary_large_image');
  setMetaByName('twitter:title', title);
  setMetaByName('twitter:description', description);
  setMetaByName('twitter:image', imageUrl);
  setCanonical(url);

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    sku: product.sku,
    category: product.category,
    description,
    image: (product.images?.length ? product.images : [imageUrl]).map(toAbsoluteUrl),
    brand: {
      '@type': 'Brand',
      name: 'HaibaHair',
    },
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'KES',
      price: String(product.priceKes),
      availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  };

  if (reviewStats && reviewStats.count > 0) {
    jsonLd.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: reviewStats.average.toFixed(1),
      reviewCount: reviewStats.count,
    };
  }

  let script = document.getElementById(JSON_LD_SCRIPT_ID) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = JSON_LD_SCRIPT_ID;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(jsonLd);
}
