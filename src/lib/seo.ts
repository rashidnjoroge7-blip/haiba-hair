import type { Product, StorefrontSettings } from './types';
import {
  DEFAULT_OG_IMAGE_ALT,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_OG_LOCALE,
  DEFAULT_SEO_DESCRIPTION,
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  buildProductJsonLd,
  buildStoreGraphJsonLd,
  formatProductSeoTitle,
  getRouteSeoMeta,
  normalizePathname,
  resolveOgImageUrl,
  safeJsonLdStringify,
  toAbsoluteSeoUrl,
  truncateMetaDescription,
} from './seoSchema';

const STORE_JSON_LD_SCRIPT_ID = 'haiba-jsonld-store';
const PRODUCT_JSON_LD_SCRIPT_ID = 'haiba-jsonld-product';
const BREADCRUMB_JSON_LD_SCRIPT_ID = 'haiba-jsonld-breadcrumb';
const SSR_JSON_LD_SCRIPT_ID = 'haiba-jsonld-ssr';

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

function removeMetaByProperty(property: string): void {
  document.querySelectorAll<HTMLMetaElement>(`meta[property="${property}"]`).forEach((el) => el.remove());
}

function setCanonical(url: string | null): void {
  const existing = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!url) {
    if (existing) existing.remove();
    return;
  }
  const link = existing ?? document.createElement('link');
  link.setAttribute('rel', 'canonical');
  link.setAttribute('href', url);
  if (!existing) document.head.appendChild(link);
}

function setJsonLdScript(id: string, data: Record<string, unknown> | null): void {
  const existing = document.getElementById(id) as HTMLScriptElement | null;
  if (!data) {
    if (existing) existing.remove();
    return;
  }
  const script = existing ?? document.createElement('script');
  script.id = id;
  script.type = 'application/ld+json';
  script.textContent = safeJsonLdStringify(data);
  if (!existing) document.head.appendChild(script);
}

function clearSsrJsonLd(): void {
  document.querySelectorAll(`script#${SSR_JSON_LD_SCRIPT_ID}`).forEach((el) => el.remove());
}

export function syncStoreSeo(settings: StorefrontSettings): void {
  const origin = window.location.origin;
  setJsonLdScript(STORE_JSON_LD_SCRIPT_ID, buildStoreGraphJsonLd(origin, settings));
}

export function resetDefaultSeo(pathname = window.location.pathname): void {
  const cleanPath = normalizePathname(pathname);
  const origin = window.location.origin;
  const routeMeta = getRouteSeoMeta(cleanPath);
  const canonicalUrl = routeMeta.includeCanonical ? buildCanonicalUrl(origin, cleanPath) : null;
  const ogImage = toAbsoluteSeoUrl(origin, DEFAULT_OG_IMAGE_PATH);

  clearSsrJsonLd();
  document.title = routeMeta.title;
  setMetaByName('description', routeMeta.description);
  setMetaByName('robots', routeMeta.robots);
  setMetaByProperty('og:locale', DEFAULT_OG_LOCALE);
  setMetaByProperty('og:type', 'website');
  setMetaByProperty('og:title', routeMeta.title);
  setMetaByProperty('og:description', routeMeta.description);
  if (canonicalUrl) {
    setMetaByProperty('og:url', canonicalUrl);
  } else {
    removeMetaByProperty('og:url');
  }
  setMetaByProperty('og:image', ogImage);
  setMetaByProperty('og:image:alt', DEFAULT_OG_IMAGE_ALT);
  removeMetaByProperty('product:price:amount');
  removeMetaByProperty('product:price:currency');
  setMetaByName('twitter:card', 'summary_large_image');
  setMetaByName('twitter:title', routeMeta.title);
  setMetaByName('twitter:description', routeMeta.description);
  setMetaByName('twitter:image', ogImage);
  setMetaByName('twitter:image:alt', DEFAULT_OG_IMAGE_ALT);
  setCanonical(canonicalUrl);

  setJsonLdScript(PRODUCT_JSON_LD_SCRIPT_ID, null);
  if (routeMeta.breadcrumbLabel) {
    setJsonLdScript(
      BREADCRUMB_JSON_LD_SCRIPT_ID,
      buildBreadcrumbJsonLd(origin, [
        { name: 'Home', path: '/' },
        { name: routeMeta.breadcrumbLabel, path: cleanPath },
      ]),
    );
  } else {
    setJsonLdScript(BREADCRUMB_JSON_LD_SCRIPT_ID, null);
  }
}

export function applyAdminSeo(pathname = window.location.pathname): void {
  const cleanPath = normalizePathname(pathname);
  const routeMeta = getRouteSeoMeta(cleanPath);
  clearSsrJsonLd();
  document.title = routeMeta.title;
  setMetaByName('robots', 'noindex, nofollow');
  setCanonical(null);
  removeMetaByProperty('og:url');
  removeMetaByProperty('product:price:amount');
  removeMetaByProperty('product:price:currency');
  setJsonLdScript(PRODUCT_JSON_LD_SCRIPT_ID, null);
  setJsonLdScript(BREADCRUMB_JSON_LD_SCRIPT_ID, null);
}

export function applyProductSeo(
  product: Product,
  reviewStats?: { average: number; count: number },
): void {
  const origin = window.location.origin;
  const productPath = `/products/${encodeURIComponent(product.slug)}`;
  const url = buildCanonicalUrl(origin, productPath);
  const title = formatProductSeoTitle(product.title, product.priceKes);
  const description = truncateMetaDescription(
    product.shortDescription || product.description || DEFAULT_SEO_DESCRIPTION,
  );
  const rawImages = product.images?.length ? product.images : product.imageUrl ? [product.imageUrl] : [];
  const imageUrl = resolveOgImageUrl(origin, product.imageUrl || rawImages[0]);
  const imageAlt = `${product.title} — ${product.category || 'Human Hair'} by HaibaHair`;

  clearSsrJsonLd();
  document.title = title;
  setMetaByName('description', description);
  setMetaByName('robots', 'index, follow, max-image-preview:large');
  setMetaByProperty('og:locale', DEFAULT_OG_LOCALE);
  setMetaByProperty('og:type', 'product');
  setMetaByProperty('og:title', title);
  setMetaByProperty('og:description', description);
  setMetaByProperty('og:url', url);
  setMetaByProperty('og:image', imageUrl);
  setMetaByProperty('og:image:alt', imageAlt);
  setMetaByProperty('product:price:amount', String(Math.round(product.priceKes)));
  setMetaByProperty('product:price:currency', 'KES');
  setMetaByName('twitter:card', 'summary_large_image');
  setMetaByName('twitter:title', title);
  setMetaByName('twitter:description', description);
  setMetaByName('twitter:image', imageUrl);
  setMetaByName('twitter:image:alt', imageAlt);
  setCanonical(url);

  setJsonLdScript(
    PRODUCT_JSON_LD_SCRIPT_ID,
    buildProductJsonLd(origin, {
      title: product.title,
      slug: product.slug,
      sku: product.sku,
      category: product.category,
      description: product.description,
      shortDescription: product.shortDescription,
      priceKes: product.priceKes,
      stockQuantity: product.stock,
      images: rawImages,
      reviewStats,
    }),
  );

  const breadcrumbs: Array<{ name: string; path: string }> = [{ name: 'Home', path: '/' }];
  if (product.category) {
    breadcrumbs.push({
      name: product.category,
      path: `/?q=${encodeURIComponent(product.category)}`,
    });
  }
  breadcrumbs.push({ name: product.title, path: productPath });
  setJsonLdScript(BREADCRUMB_JSON_LD_SCRIPT_ID, buildBreadcrumbJsonLd(origin, breadcrumbs));
}
