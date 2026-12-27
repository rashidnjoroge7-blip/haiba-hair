import type { Product } from './types';

export interface VariantOption {
  id: string;
  label: string;
  skuSuffix: string;
  priceDeltaKes: number;
  isDefault?: boolean;
}

export interface ProductVariantConfig {
  primaryLabel: string;
  primaryOptions: VariantOption[];
  secondaryLabel?: string;
  secondaryOptions?: VariantOption[];
}

export interface SelectedVariant {
  cartKey: string;
  variantKey: string;
  variantLabel: string;
  unitPriceKes: number;
  compareAtKes: number;
  sku: string;
}

function normalizeOptionToken(input: string): string {
  return input
    .toLowerCase()
    .replace(/×/g, 'x')
    .replace(/["”″']/g, '')
    .replace(/\b(inches|inch|in|hd|lace|closure|frontal)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function makeSkuSuffix(label: string): string {
  return label
    .toUpperCase()
    .replace(/×/g, 'X')
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 8) || 'STD';
}

function getBaseCategoryVariantConfig(categoryRaw: string): ProductVariantConfig | null {
  const category = categoryRaw.toLowerCase();

  if (category.includes('bob')) {
    return {
      primaryLabel: 'Length',
      primaryOptions: [
        { id: '10in', label: '10"', skuSuffix: '10', priceDeltaKes: -1200 },
        { id: '12in', label: '12"', skuSuffix: '12', priceDeltaKes: 0, isDefault: true },
        { id: '14in', label: '14"', skuSuffix: '14', priceDeltaKes: 1800 },
      ],
      secondaryLabel: 'Lace Construction',
      secondaryOptions: [
        { id: '5x5', label: '5×5 HD Closure', skuSuffix: '5X5', priceDeltaKes: 0, isDefault: true },
        { id: '13x4', label: '13×4 HD Frontal', skuSuffix: '13X4', priceDeltaKes: 2200 },
      ],
    };
  }

  if (category.includes('wig')) {
    return {
      primaryLabel: 'Length',
      primaryOptions: [
        { id: '16in', label: '16"', skuSuffix: '16', priceDeltaKes: -4000 },
        { id: '18in', label: '18"', skuSuffix: '18', priceDeltaKes: -2500 },
        { id: '20in', label: '20"', skuSuffix: '20', priceDeltaKes: -1200 },
        { id: '22in', label: '22"', skuSuffix: '22', priceDeltaKes: 0, isDefault: true },
        { id: '24in', label: '24"', skuSuffix: '24', priceDeltaKes: 2500 },
        { id: '26in', label: '26"', skuSuffix: '26', priceDeltaKes: 4800 },
      ],
      secondaryLabel: 'Lace Construction',
      secondaryOptions: [
        { id: '5x5', label: '5×5 HD Closure', skuSuffix: '5X5', priceDeltaKes: -1500 },
        { id: '13x4', label: '13×4 HD Frontal', skuSuffix: '13X4', priceDeltaKes: 0, isDefault: true },
        { id: '13x6', label: '13×6 HD Frontal', skuSuffix: '13X6', priceDeltaKes: 2800 },
      ],
    };
  }

  if (category.includes('bundle')) {
    return {
      primaryLabel: 'Length Set',
      primaryOptions: [
        { id: '14-18', label: '14"/16"/18"', skuSuffix: '1418', priceDeltaKes: -2400 },
        { id: '16-20', label: '16"/18"/20"', skuSuffix: '1620', priceDeltaKes: -1200 },
        { id: '18-22', label: '18"/20"/22"', skuSuffix: '1822', priceDeltaKes: 0, isDefault: true },
        { id: '20-24', label: '20"/22"/24"', skuSuffix: '2024', priceDeltaKes: 2600 },
        { id: '22-26', label: '22"/24"/26"', skuSuffix: '2226', priceDeltaKes: 4800 },
      ],
      secondaryLabel: 'Bundle Pack',
      secondaryOptions: [
        { id: '3pack', label: '3-Pack (300g)', skuSuffix: '3PK', priceDeltaKes: 0, isDefault: true },
        { id: '4pack', label: '4-Pack (400g)', skuSuffix: '4PK', priceDeltaKes: 4800 },
      ],
    };
  }

  if (category.includes('closure')) {
    return {
      primaryLabel: 'Length',
      primaryOptions: [
        { id: '14in', label: '14"', skuSuffix: '14', priceDeltaKes: -900 },
        { id: '16in', label: '16"', skuSuffix: '16', priceDeltaKes: 0, isDefault: true },
        { id: '18in', label: '18"', skuSuffix: '18', priceDeltaKes: 1100 },
        { id: '20in', label: '20"', skuSuffix: '20', priceDeltaKes: 2200 },
      ],
      secondaryLabel: 'Lace Size',
      secondaryOptions: [
        { id: '4x4', label: '4×4 HD Lace', skuSuffix: '4X4', priceDeltaKes: -1000 },
        { id: '5x5', label: '5×5 HD Lace', skuSuffix: '5X5', priceDeltaKes: 0, isDefault: true },
        { id: '6x6', label: '6×6 HD Lace', skuSuffix: '6X6', priceDeltaKes: 1600 },
      ],
    };
  }

  if (category.includes('care')) {
    return {
      primaryLabel: 'Bottle Size',
      primaryOptions: [
        { id: '50ml', label: '50 ml Travel', skuSuffix: '50ML', priceDeltaKes: -900 },
        { id: '100ml', label: '100 ml Signature', skuSuffix: '100ML', priceDeltaKes: 0, isDefault: true },
        { id: '200ml', label: '200 ml Salon', skuSuffix: '200ML', priceDeltaKes: 1900 },
      ],
    };
  }

  return null;
}

export function getProductVariantConfig(product: Product): ProductVariantConfig | null {
  const baseConfig = getBaseCategoryVariantConfig(product.category);
  const customLengths = (product.lengths || []).map((l) => l.trim()).filter(Boolean);
  const customLaceRaw = (product.laceType || '').trim();
  const category = product.category.toLowerCase();

  let primaryOptions = baseConfig?.primaryOptions || [];
  let primaryLabel =
    baseConfig?.primaryLabel ||
    (category.includes('bundle')
      ? 'Length Set'
      : category.includes('care')
      ? 'Size'
      : 'Length');

  if (customLengths.length > 0) {
    const mapped: VariantOption[] = customLengths.map((label, idx) => {
      const norm = normalizeOptionToken(label);
      const matched = baseConfig?.primaryOptions.find(
        (opt) =>
          normalizeOptionToken(opt.label) === norm ||
          normalizeOptionToken(opt.id) === norm,
      );
      if (matched) {
        return { ...matched, label, isDefault: false };
      }
      const id =
        label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `opt-${idx + 1}`;
      return {
        id,
        label,
        skuSuffix: makeSkuSuffix(label),
        priceDeltaKes: 0,
        isDefault: false,
      };
    });

    // Deduplicate IDs while keeping order
    const seenIds = new Set<string>();
    primaryOptions = mapped.map((opt, idx) => {
      let id = opt.id;
      if (seenIds.has(id)) id = `${id}-${idx + 1}`;
      seenIds.add(id);
      return { ...opt, id };
    });

    // Prefer the category preset default when present, else the first custom option
    const presetDefault = baseConfig?.primaryOptions.find((o) => o.isDefault);
    const defaultIdx = presetDefault
      ? primaryOptions.findIndex(
          (opt) =>
            normalizeOptionToken(opt.label) === normalizeOptionToken(presetDefault.label) ||
            opt.id === presetDefault.id,
        )
      : -1;
    const chosenDefault = defaultIdx >= 0 ? defaultIdx : 0;
    primaryOptions = primaryOptions.map((opt, idx) => ({
      ...opt,
      isDefault: idx === chosenDefault,
    }));
  }

  let secondaryLabel = baseConfig?.secondaryLabel;
  let secondaryOptions = baseConfig?.secondaryOptions;

  if (customLaceRaw && !category.includes('care')) {
    const parts = customLaceRaw
      .split(/\s*[\/,]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      secondaryLabel = secondaryLabel || 'Lace Construction';
      const mappedLace: VariantOption[] = parts.map((label, idx) => {
        const norm = normalizeOptionToken(label);
        const matched = baseConfig?.secondaryOptions?.find(
          (opt) =>
            normalizeOptionToken(opt.label) === norm ||
            normalizeOptionToken(opt.id) === norm,
        );
        if (matched && parts.length > 1) {
          return { ...matched, label, isDefault: false };
        }
        const id =
          label
            .toLowerCase()
            .replace(/×/g, 'x')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || `lace-${idx + 1}`;
        return {
          id,
          label,
          skuSuffix: matched?.skuSuffix || makeSkuSuffix(label),
          priceDeltaKes: 0,
          isDefault: false,
        };
      });

      const presetDefault = baseConfig?.secondaryOptions?.find((o) => o.isDefault);
      const defaultIdx = presetDefault
        ? mappedLace.findIndex(
            (opt) =>
              normalizeOptionToken(opt.label) === normalizeOptionToken(presetDefault.label) ||
              opt.id === presetDefault.id,
          )
        : -1;
      const chosenDefault = defaultIdx >= 0 ? defaultIdx : 0;
      secondaryOptions = mappedLace.map((opt, idx) => ({
        ...opt,
        isDefault: idx === chosenDefault,
      }));
    }
  }

  if (primaryOptions.length === 0) {
    if (secondaryOptions && secondaryOptions.length > 0) {
      return {
        primaryLabel: secondaryLabel || 'Option',
        primaryOptions: secondaryOptions,
      };
    }
    return null;
  }

  return {
    primaryLabel,
    primaryOptions,
    ...(secondaryOptions && secondaryOptions.length > 0
      ? { secondaryLabel: secondaryLabel || 'Option', secondaryOptions }
      : {}),
  };
}

export function getDefaultVariantSelection(config: ProductVariantConfig | null): {
  primaryId: string;
  secondaryId: string;
} {
  if (!config) return { primaryId: '', secondaryId: '' };
  const defaultPrimary =
    config.primaryOptions.find((o) => o.isDefault) || config.primaryOptions[0];
  const defaultSecondary =
    config.secondaryOptions?.find((o) => o.isDefault) || config.secondaryOptions?.[0];
  return {
    primaryId: defaultPrimary?.id || '',
    secondaryId: defaultSecondary?.id || '',
  };
}

export function resolveSelectedVariant(
  product: Product,
  config: ProductVariantConfig | null,
  primaryId: string,
  secondaryId: string,
): SelectedVariant {
  if (!config) {
    return {
      cartKey: product.id,
      variantKey: 'default',
      variantLabel: '',
      unitPriceKes: product.priceKes,
      compareAtKes: product.compareAtKes,
      sku: product.sku,
    };
  }

  const primary =
    config.primaryOptions.find((o) => o.id === primaryId) ||
    config.primaryOptions.find((o) => o.isDefault) ||
    config.primaryOptions[0];
  const secondary = config.secondaryOptions
    ? config.secondaryOptions.find((o) => o.id === secondaryId) ||
      config.secondaryOptions.find((o) => o.isDefault) ||
      config.secondaryOptions[0]
    : undefined;

  const delta = (primary?.priceDeltaKes || 0) + (secondary?.priceDeltaKes || 0);
  const scaledDelta =
    delta < 0 && product.priceKes > 0 && product.priceKes < Math.abs(delta) * 1.5
      ? Math.round(((delta / Math.max(4000, Math.abs(delta))) * product.priceKes * 0.35) / 100) * 100
      : delta;
  const unitPriceKes =
    product.priceKes <= 0 ? 0 : Math.max(500, Math.round(product.priceKes + scaledDelta));

  let compareAtKes = 0;
  if (product.compareAtKes > product.priceKes && product.priceKes > 0) {
    const baseRatio = product.compareAtKes / product.priceKes;
    compareAtKes = Math.round((unitPriceKes * baseRatio) / 100) * 100;
  }

  const labelParts = [primary?.label, secondary?.label].filter(Boolean);
  const variantLabel = labelParts.join(' · ');
  const keyParts = [primary?.id, secondary?.id].filter(Boolean);
  const variantKey = keyParts.join('-') || 'default';

  const isDefaultChoice =
    Boolean(primary?.isDefault) && (!secondary || Boolean(secondary.isDefault));
  const suffixParts = [primary?.skuSuffix, secondary?.skuSuffix].filter(Boolean);
  const sku = isDefaultChoice
    ? product.sku
    : `${product.sku}-${suffixParts.join('-')}`;

  return {
    cartKey: `${product.id}::${variantKey}`,
    variantKey,
    variantLabel,
    unitPriceKes,
    compareAtKes,
    sku,
  };
}

/**
 * Appends selected (or default first) color/shade and density attributes so
 * adding a default item from StorefrontHome matches ProductDetailPage's cartKey.
 */
export function appendAttributesToVariant(
  product: Product,
  baseVariant: SelectedVariant,
  selectedColor?: string,
  selectedDensity?: string,
  availableColors?: string[],
  availableDensities?: string[],
): SelectedVariant {
  const colors = availableColors?.length ? availableColors : product.colors || [];
  const densities = availableDensities?.length ? availableDensities : product.densities || [];
  const extraParts = [
    colors.length ? selectedColor || colors[0] : '',
    densities.length ? selectedDensity || densities[0] : '',
  ].filter(Boolean);

  if (extraParts.length === 0) return baseVariant;

  const extraKey = extraParts
    .map((x) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
    .join('-');
  return {
    ...baseVariant,
    cartKey: `${baseVariant.cartKey}::${extraKey}`,
    variantLabel: [baseVariant.variantLabel, ...extraParts].filter(Boolean).join(' · '),
  };
}

/**
 * Returns available stock for a specific variant SKU when per-variant tracking
 * is configured on the product, otherwise falls back to overall product stock.
 */
export function getVariantStock(product: Pick<Product, 'stock' | 'variantStock'>, sku?: string): number {
  const overall = Math.max(0, Math.floor(Number(product.stock) || 0));
  if (!sku || !product.variantStock) return overall;
  const upper = sku.trim().toUpperCase();
  if (upper && Object.prototype.hasOwnProperty.call(product.variantStock, upper)) {
    return Math.max(0, Math.floor(Number(product.variantStock[upper]) || 0));
  }
  return overall;
}

/**
 * Enumerates all unique SKU combinations for a product so admin forms and
 * inventory adjustment modals can manage per-variant stock cleanly.
 */
export function listAllProductVariants(
  product: Product,
): Array<{ sku: string; label: string; unitPriceKes: number }> {
  const config = getProductVariantConfig(product);
  if (!config) {
    return [{ sku: product.sku, label: 'Standard', unitPriceKes: product.priceKes }];
  }
  const secondaries = config.secondaryOptions?.length ? config.secondaryOptions : [undefined];
  const seen = new Set<string>();
  const results: Array<{ sku: string; label: string; unitPriceKes: number }> = [];
  for (const primary of config.primaryOptions) {
    for (const secondary of secondaries) {
      const resolved = resolveSelectedVariant(product, config, primary.id, secondary?.id || '');
      const sku = resolved.sku.toUpperCase();
      if (seen.has(sku)) continue;
      seen.add(sku);
      results.push({
        sku,
        label: resolved.variantLabel || 'Standard',
        unitPriceKes: resolved.unitPriceKes,
      });
    }
  }
  return results.length > 0
    ? results
    : [{ sku: product.sku, label: 'Standard', unitPriceKes: product.priceKes }];
}

