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

export function getProductVariantConfig(product: Product): ProductVariantConfig | null {
  const category = product.category.toLowerCase();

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
  const unitPriceKes = Math.max(500, Math.round(product.priceKes + delta));

  let compareAtKes = 0;
  if (product.compareAtKes > product.priceKes) {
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
