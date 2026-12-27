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

export function resetDefaultSeo(pathname = window.location.pathname): void {
  document.title = DEFAULT_TITLE;
  const canonicalUrl = `${window.location.origin}${pathname || '/'}`;
  setMetaByName('description', DEFAULT_DESCRIPTION);
  setMetaByProperty('og:title', DEFAULT_TITLE);
  setMetaByProperty('og:description', DEFAULT_DESCRIPTION);
  setMetaByProperty('og:type', 'website');
  setMetaByProperty('og:url', canonicalUrl);
  setMetaByProperty('og:image', toAbsoluteUrl(DEFAULT_OG_IMAGE));
  setMetaByName('twitter:card', 'summary_large_image');
  setMetaByName('twitter:title', DEFAULT_TITLE);
  setMetaByName('twitter:description', DEFAULT_DESCRIPTION);
  setMetaByName('twitter:image', toAbsoluteUrl(DEFAULT_OG_IMAGE));
  setCanonical(canonicalUrl);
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
