export const LENGTH_PRESETS = [
  '8"',
  '10"',
  '12"',
  '14"',
  '16"',
  '18"',
  '20"',
  '22"',
  '24"',
  '26"',
  '28"',
  '30"',
] as const;

export const COLOR_PRESETS = [
  '1B Natural Black',
  '1 Jet Black',
  '2 Dark Brown',
  '4 Chocolate Brown',
  '27 Honey Blonde',
  '30 Auburn',
  '99J Burgundy',
  '613 Platinum Blonde',
  'P4/27 Piano Highlight',
  'Ginger Copper',
] as const;

export const DENSITY_PRESETS = ['130%', '150%', '180%', '200%', '220%', '250%'] as const;

export const TEXTURE_PRESETS = [
  'Straight',
  'Bone Straight',
  'Body Wave',
  'Deep Wave',
  'Water Wave',
  'Loose Wave',
  'Curly',
  'Kinky Curly',
  'Kinky Straight',
  'Yaki Straight',
  'Bob Cut',
] as const;

export const LACE_TYPE_PRESETS = [
  '13×4 HD Frontal',
  '13×6 HD Frontal',
  '5×5 HD Closure',
  '4×4 HD Closure',
  '6×6 HD Closure',
  '360 HD Frontal',
  'Transparent Lace',
  'Glueless Ready',
  'No Lace (Bundles)',
] as const;

export const HAIR_ORIGIN_PRESETS = [
  '100% Virgin Human Hair',
  'Raw Donor Human Hair',
  'Brazilian Virgin',
  'Peruvian Virgin',
  'Cambodian Raw',
  'Indian Remy',
] as const;

export const CAP_SIZE_PRESETS = [
  'Medium (22"–22.5")',
  'Small (21"–21.5")',
  'Large (23"–23.5")',
  'Adjustable Glueless',
  'One Size Fits Most',
] as const;

export function buildSpecsSummaryLine(attrs: {
  lengths?: string[];
  densities?: string[];
  texture?: string;
  laceType?: string;
  colors?: string[];
  hairOrigin?: string;
  capSize?: string;
}): string {
  const parts: string[] = [];
  if (attrs.lengths?.length) {
    parts.push(
      attrs.lengths.length > 2
        ? `${attrs.lengths[0]}–${attrs.lengths[attrs.lengths.length - 1]}`
        : attrs.lengths.join(', '),
    );
  }
  if (attrs.densities?.length) {
    parts.push(`${attrs.densities.join('/')} density`);
  }
  if (attrs.texture?.trim()) parts.push(attrs.texture.trim());
  if (attrs.laceType?.trim()) parts.push(attrs.laceType.trim());
  if (attrs.colors?.length) {
    parts.push(attrs.colors.length <= 2 ? attrs.colors.join(', ') : `${attrs.colors.length} shades`);
  }
  if (attrs.hairOrigin?.trim()) parts.push(attrs.hairOrigin.trim());
  if (attrs.capSize?.trim()) parts.push(attrs.capSize.trim());
  return parts.join(' · ').slice(0, 800);
}
