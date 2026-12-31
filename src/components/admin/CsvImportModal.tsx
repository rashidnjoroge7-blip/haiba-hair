import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { createAdminProductApi, escapeCsvCell } from '../../lib/adminApi';
import { formatKes, isSafeHttpOrAssetUrl, SKU_REGEX, SLUG_REGEX, slugify } from '../../lib/format';
import type {
  Product as CommerceProduct,
  ProductStatus,
  ProductUpsertPayload,
} from '../../../types/commerce';

const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_CSV_ROWS = 200;

const TEMPLATE_HEADERS = [
  'title',
  'sku',
  'category',
  'price',
  'compareAtPrice',
  'stock',
  'lowStockThreshold',
  'status',
  'featured',
  'shortDescription',
  'description',
  'details',
  'tags',
  'images',
  'lengths',
  'colors',
  'densities',
  'texture',
  'laceType',
  'hairOrigin',
  'capSize',
] as const;

const TEMPLATE_ROWS: Array<Record<(typeof TEMPLATE_HEADERS)[number], string>> = [
  {
    title: 'Raw Bone Straight 5x5 Closure Wig',
    sku: 'HH-BSW-5520',
    category: 'Lace Wigs',
    price: '28500',
    compareAtPrice: '32000',
    stock: '6',
    lowStockThreshold: '2',
    status: 'DRAFT',
    featured: 'true',
    shortDescription: 'Silky bone-straight 5x5 HD closure unit with natural hairline.',
    description: 'Pre-plucked 100% human hair lace closure wig designed for effortless glueless wear in coastal humidity.',
    details: '5x5 HD Lace · 180% Density · Bone Straight · 100% Human Hair',
    tags: 'wig|closure|straight|glueless',
    images: '/images/lace-wig-hero.jpg',
    lengths: '16"|18"|20"|22"',
    colors: 'Natural Black (#1B)|Jet Black (#1)',
    densities: '150%|180%',
    texture: 'Bone Straight',
    laceType: '5x5 HD Lace',
    hairOrigin: '100% Raw Human Hair',
    capSize: 'Medium (22.5") Adjustable',
  },
  {
    title: 'Body Wave Virgin Hair Bundles (3-Pack)',
    sku: 'HH-BWB-1822',
    category: 'Bundles',
    price: '16500',
    compareAtPrice: '',
    stock: '12',
    lowStockThreshold: '3',
    status: 'DRAFT',
    featured: 'false',
    shortDescription: 'Three double-wefted virgin body wave bundles with soft bounce.',
    description: 'Tangle-free, shed-resistant bundles that hold curls well and blend seamlessly with natural hair.',
    details: '300g Total · Body Wave · Double Weft · True to Length',
    tags: 'bundles|body wave|virgin hair',
    images: '',
    lengths: '18"|20"|22"',
    colors: 'Natural Black (#1B)',
    densities: '',
    texture: 'Body Wave',
    laceType: '',
    hairOrigin: '100% Virgin Human Hair',
    capSize: '',
  },
];

interface ParsedRowResult {
  rowNumber: number;
  rawTitle: string;
  rawSku: string;
  rawCategory: string;
  rawPrice: string;
  payload: ProductUpsertPayload | null;
  errors: string[];
}

interface ImportRowOutcome {
  rowNumber: number;
  sku: string;
  title: string;
  ok: boolean;
  message: string;
}

interface CsvImportModalProps {
  existingProducts: CommerceProduct[];
  onClose: () => void;
  onImported: () => Promise<void>;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Minimal RFC-4180 CSV parser supporting UTF-8 BOM, quoted fields, escaped quotes, and CRLF/LF. */
function parseCsvMatrix(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function splitList(raw: string): string[] {
  if (!raw.trim()) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[|;]/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function parseOptionalBool(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  return normalized === 'true' || normalized === 'yes' || normalized === '1' || normalized === 'y';
}

function parseNumberField(raw: string): number | null {
  const cleaned = raw.replace(/[\s,]/g, '').replace(/^kes/i, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function downloadTemplateCsv() {
  const lines = [
    TEMPLATE_HEADERS.map((h) => escapeCsvCell(h)).join(','),
    ...TEMPLATE_ROWS.map((row) =>
      TEMPLATE_HEADERS.map((h) => escapeCsvCell(row[h])).join(','),
    ),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'haibahair-products-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function validateAndParseRows(
  matrix: string[][],
  existingProducts: CommerceProduct[],
): { rows: ParsedRowResult[]; headerError?: string } {
  if (matrix.length < 2) {
    return {
      rows: [],
      headerError: 'CSV must include a header row and at least one product row.',
    };
  }

  const headerRow = matrix[0].map((h) => normalizeHeader(h));
  const indexByKey = new Map<string, number>();
  headerRow.forEach((key, idx) => {
    if (key && !indexByKey.has(key)) {
      indexByKey.set(key, idx);
    }
  });

  const requiredHeaders = ['title', 'sku', 'category', 'price'];
  const missing = requiredHeaders.filter((h) => !indexByKey.has(h));
  if (missing.length > 0) {
    return {
      rows: [],
      headerError: `Missing required column(s): ${missing.join(', ')}. Download the template for the expected format.`,
    };
  }

  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_CSV_ROWS) {
    return {
      rows: [],
      headerError: `CSV contains ${dataRows.length} rows. Maximum is ${MAX_CSV_ROWS} products per import.`,
    };
  }

  const getCell = (cells: string[], ...aliases: string[]): string => {
    for (const alias of aliases) {
      const idx = indexByKey.get(normalizeHeader(alias));
      if (idx !== undefined) return (cells[idx] ?? '').trim();
    }
    return '';
  };

  const existingSkus = new Set(existingProducts.map((p) => p.sku.toUpperCase()));
  const seenCsvSkus = new Set<string>();
  const results: ParsedRowResult[] = [];

  dataRows.forEach((cells, i) => {
    const rowNumber = i + 2;
    const errors: string[] = [];

    const title = getCell(cells, 'title', 'name', 'productTitle');
    const rawSku = getCell(cells, 'sku').toUpperCase();
    const category = getCell(cells, 'category');
    const rawPrice = getCell(cells, 'price', 'priceKes');
    const rawCompareAt = getCell(cells, 'compareAtPrice', 'compareAtKes', 'comparePrice');
    const rawCostPrice = getCell(cells, 'costPriceKes', 'costPrice', 'cost');
    const rawStock = getCell(cells, 'stock', 'quantity');
    const rawVariantStock = getCell(cells, 'variantStock');
    const rawLowThreshold = getCell(cells, 'lowStockThreshold', 'lowStock');
    const rawStatus = getCell(cells, 'status').toUpperCase();
    const rawFeatured = getCell(cells, 'featured');
    const rawSlug = getCell(cells, 'slug');
    const shortDescription = getCell(cells, 'shortDescription', 'summary');
    const description = getCell(cells, 'description');
    const details = getCell(cells, 'details', 'specs', 'specsLine');
    const tags = splitList(getCell(cells, 'tags'));
    const images = splitList(getCell(cells, 'images', 'imageUrl', 'image'));
    const lengths = splitList(getCell(cells, 'lengths', 'length'));
    const colors = splitList(getCell(cells, 'colors', 'colours', 'shades', 'color'));
    const densities = splitList(getCell(cells, 'densities', 'density'));
    const texture = getCell(cells, 'texture', 'style');
    const laceType = getCell(cells, 'laceType', 'lace');
    const hairOrigin = getCell(cells, 'hairOrigin', 'origin');
    const capSize = getCell(cells, 'capSize');

    if (title.length < 2 || title.length > 120) {
      errors.push('Title must be 2–120 characters.');
    }

    if (!rawSku || !SKU_REGEX.test(rawSku)) {
      errors.push('SKU must use A–Z, 0–9, hyphens, or underscores.');
    } else if (existingSkus.has(rawSku)) {
      errors.push(`SKU "${rawSku}" already exists in catalog.`);
    } else if (seenCsvSkus.has(rawSku)) {
      errors.push(`Duplicate SKU "${rawSku}" in CSV.`);
    }

    if (category.length < 2 || category.length > 60) {
      errors.push('Category must be 2–60 characters.');
    }

    const price = parseNumberField(rawPrice);
    if (price === null || Number.isNaN(price) || price < 0 || price > 10_000_000) {
      errors.push('Price must be a valid number between 0 and 10,000,000.');
    }

    const compareAtPrice = parseNumberField(rawCompareAt);
    if (
      compareAtPrice !== null &&
      (Number.isNaN(compareAtPrice) || compareAtPrice < 0 || compareAtPrice > 10_000_000)
    ) {
      errors.push('compareAtPrice must be a valid non-negative number.');
    }

    const costPriceKes = parseNumberField(rawCostPrice);
    if (
      costPriceKes !== null &&
      (Number.isNaN(costPriceKes) || costPriceKes < 0 || costPriceKes > 10_000_000)
    ) {
      errors.push('costPriceKes must be a valid non-negative number.');
    }

    const stock = parseNumberField(rawStock);
    if (stock !== null && (Number.isNaN(stock) || stock < 0 || stock > 100_000)) {
      errors.push('Stock must be between 0 and 100,000.');
    }

    let parsedVariantStock: Record<string, number> | undefined;
    if (rawVariantStock) {
      const entries = splitList(rawVariantStock);
      const map: Record<string, number> = {};
      let badVariant = false;
      for (const entry of entries) {
        const sepIdx = entry.lastIndexOf(':');
        if (sepIdx <= 0) {
          badVariant = true;
          break;
        }
        const vSku = entry.slice(0, sepIdx).trim().toUpperCase();
        const vQty = Number(entry.slice(sepIdx + 1).trim());
        if (!/^[A-Z0-9\-_]{1,64}$/.test(vSku) || !Number.isFinite(vQty) || vQty < 0 || vQty > 100_000) {
          badVariant = true;
          break;
        }
        map[vSku] = Math.round(vQty);
      }
      if (badVariant) {
        errors.push('variantStock must use SKU:qty separated by | (e.g. HH-WIG-18:4|HH-WIG-20:2).');
      } else if (Object.keys(map).length > 40) {
        errors.push('Maximum 40 variant stock SKUs allowed.');
      } else {
        const total = Object.values(map).reduce((s, n) => s + n, 0);
        if (total > 100_000) {
          errors.push('Combined variantStock cannot exceed 100,000 units.');
        } else if (Object.keys(map).length > 0) {
          parsedVariantStock = map;
        }
      }
    }

    const lowStockThreshold = parseNumberField(rawLowThreshold);
    if (
      lowStockThreshold !== null &&
      (Number.isNaN(lowStockThreshold) || lowStockThreshold < 0 || lowStockThreshold > 10_000)
    ) {
      errors.push('lowStockThreshold must be between 0 and 10,000.');
    }

    const resolvedStatus: ProductStatus = rawStatus === '' ? 'DRAFT' : (rawStatus as ProductStatus);
    if (!['DRAFT', 'ACTIVE', 'ARCHIVED'].includes(resolvedStatus)) {
      errors.push('Status must be DRAFT, ACTIVE, or ARCHIVED.');
    }

    const resolvedSlug = rawSlug ? slugify(rawSlug) : slugify(title);
    if (rawSlug && !SLUG_REGEX.test(resolvedSlug)) {
      errors.push('Slug format is invalid.');
    }

    if (images.length > 8) {
      errors.push('Maximum 8 images per product.');
    } else {
      const badImg = images.find((u) => !isSafeHttpOrAssetUrl(u));
      if (badImg) {
        errors.push(`Invalid image URL: "${badImg.slice(0, 40)}".`);
      }
    }

    if (tags.length > 10 || tags.some((t) => t.length > 40)) {
      errors.push('Max 10 tags (40 chars each).');
    }
    if (lengths.length > 12 || lengths.some((l) => l.length > 24)) {
      errors.push('Max 12 lengths (24 chars each).');
    }
    if (colors.length > 12 || colors.some((c) => c.length > 48)) {
      errors.push('Max 12 colors (48 chars each).');
    }
    if (densities.length > 8 || densities.some((d) => d.length > 24)) {
      errors.push('Max 8 densities (24 chars each).');
    }
    if (shortDescription.length > 280) errors.push('shortDescription exceeds 280 chars.');
    if (description.length > 2000) errors.push('description exceeds 2000 chars.');
    if (details.length > 800) errors.push('details exceeds 800 chars.');
    if (texture.length > 60) errors.push('texture exceeds 60 chars.');
    if (laceType.length > 60) errors.push('laceType exceeds 60 chars.');
    if (hairOrigin.length > 80) errors.push('hairOrigin exceeds 80 chars.');
    if (capSize.length > 60) errors.push('capSize exceeds 60 chars.');

    if (rawSku && errors.length === 0) {
      seenCsvSkus.add(rawSku);
    }

    const payload: ProductUpsertPayload | null =
      errors.length === 0 && price !== null
        ? {
            title,
            ...(resolvedSlug && SLUG_REGEX.test(resolvedSlug) ? { slug: resolvedSlug } : {}),
            sku: rawSku,
            category,
            price: Math.round(price),
            compareAtPrice: compareAtPrice !== null ? Math.round(compareAtPrice) : 0,
            ...(costPriceKes !== null ? { costPriceKes: Math.round(costPriceKes) } : {}),
            stock: parsedVariantStock
              ? Object.values(parsedVariantStock).reduce((s, n) => s + n, 0)
              : stock !== null
              ? Math.round(stock)
              : 0,
            ...(parsedVariantStock ? { variantStock: parsedVariantStock } : {}),
            lowStockThreshold: lowStockThreshold !== null ? Math.round(lowStockThreshold) : 3,
            status: resolvedStatus,
            featured: resolvedStatus === 'ARCHIVED' ? false : rawFeatured ? parseOptionalBool(rawFeatured) : false,
            shortDescription,
            description,
            details,
            tags,
            images,
            visualKey: category.toLowerCase(),
            ...(lengths.length ? { lengths } : {}),
            ...(colors.length ? { colors } : {}),
            ...(densities.length ? { densities } : {}),
            ...(texture ? { texture } : {}),
            ...(laceType ? { laceType } : {}),
            ...(hairOrigin ? { hairOrigin } : {}),
            ...(capSize ? { capSize } : {}),
          }
        : null;

    results.push({
      rowNumber,
      rawTitle: title || '(blank)',
      rawSku: rawSku || '(blank)',
      rawCategory: category || '(blank)',
      rawPrice: rawPrice || '—',
      payload,
      errors,
    });
  });

  return { rows: results };
}

export function CsvImportModal({
  existingProducts,
  onClose,
  onImported,
  onNotify,
}: CsvImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedRowResult[]>([]);

  const [importing, setImporting] = useState(false);
  const [progressDone, setProgressDone] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [outcomes, setOutcomes] = useState<ImportRowOutcome[] | null>(null);

  const validRows = parsedRows.filter((r) => r.payload !== null);
  const invalidRows = parsedRows.filter((r) => r.payload === null);

  const resetFile = () => {
    setFileName('');
    setParseError('');
    setParsedRows([]);
    setOutcomes(null);
    setProgressDone(0);
    setProgressTotal(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFile = async (file: File) => {
    setParseError('');
    setOutcomes(null);
    setParsedRows([]);

    const lowerName = file.name.toLowerCase();
    const isCsvType =
      lowerName.endsWith('.csv') ||
      file.type === 'text/csv' ||
      file.type === 'application/vnd.ms-excel';
    if (!isCsvType) {
      setParseError('Please upload a .csv file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size <= 0) {
      setParseError('The selected CSV file is empty.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setParseError('CSV file exceeds the 2 MB limit.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    try {
      const text = await file.text();
      const matrix = parseCsvMatrix(text);
      const { rows, headerError } = validateAndParseRows(matrix, existingProducts);
      if (headerError) {
        setParseError(headerError);
        return;
      }
      setFileName(file.name);
      setParsedRows(rows);
    } catch {
      setParseError('Could not read the CSV file. Make sure it is UTF-8 encoded.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImport = async () => {
    if (validRows.length === 0 || importing) return;
    setImporting(true);
    setProgressDone(0);
    setProgressTotal(validRows.length);
    const results: ImportRowOutcome[] = [];

    for (let i = 0; i < validRows.length; i += 1) {
      const row = validRows[i];
      const payload = row.payload!;
      try {
        await createAdminProductApi(payload);
        results.push({
          rowNumber: row.rowNumber,
          sku: payload.sku,
          title: payload.title,
          ok: true,
          message: 'Created',
        });
      } catch (err) {
        results.push({
          rowNumber: row.rowNumber,
          sku: payload.sku,
          title: payload.title,
          ok: false,
          message: err instanceof Error ? err.message : 'Server rejected row.',
        });
      }
      setProgressDone(i + 1);
    }

    setOutcomes(results);
    setImporting(false);

    const succeeded = results.filter((r) => r.ok).length;
    const failed = results.length - succeeded;
    if (succeeded > 0) {
      await onImported();
      onNotify?.(
        failed > 0
          ? `Imported ${succeeded} product(s); ${failed} failed.`
          : `Imported ${succeeded} product(s) from CSV.`,
        failed > 0 ? 'error' : 'success',
      );
    } else if (failed > 0) {
      onNotify?.(`CSV import failed for all ${failed} row(s).`, 'error');
    }
  };

  const succeededCount = outcomes ? outcomes.filter((o) => o.ok).length : 0;
  const failedCount = outcomes ? outcomes.length - succeededCount : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
    >
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-[1px]"
        onClick={() => !importing && onClose()}
      />
      <div className="relative z-10 w-full max-w-4xl bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-gold-500/15 border border-gold-500/35 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-gold-400" />
            </div>
            <div>
              <h2 id="csv-import-title" className="text-base font-semibold text-zinc-900 dark:text-white">
                Bulk Import Products (CSV)
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Drop a CSV spreadsheet to validate and create up to {MAX_CSV_ROWS} products at once. Defaults to Draft status if omitted.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            aria-label="Close CSV importer"
            className="p-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-950 dark:hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-obsidian-900 border border-zinc-200 dark:border-zinc-800">
            <div className="text-xs text-zinc-700 dark:text-zinc-300 space-y-0.5">
              <p className="font-medium text-zinc-900 dark:text-white">Need the right column headers?</p>
              <p className="text-zinc-600 dark:text-zinc-400">
                Use <span className="font-mono text-zinc-700 dark:text-zinc-300">|</span> or{' '}
                <span className="font-mono text-zinc-700 dark:text-zinc-300">;</span> to separate multiple tags, images, lengths, colors, or densities.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadTemplateCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-gold-300 hover:border-gold-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Template</span>
            </button>
          </div>

          {/* Dropzone */}
          {!outcomes && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />

              <div
                role="button"
                tabIndex={0}
                onClick={() => !importing && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !importing) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragEnter={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragging(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!dragging) setDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.currentTarget === e.target) setDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFile(file);
                }}
                className={`rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors cursor-pointer ${
                  dragging
                    ? 'border-gold-400 bg-gold-500/12 text-gold-200'
                    : 'border-zinc-300 dark:border-zinc-700 bg-obsidian-900/60 text-zinc-600 dark:text-zinc-400 hover:border-gold-500/60 hover:text-zinc-900 dark:hover:text-zinc-200'
                } ${importing ? 'opacity-60 pointer-events-none' : ''}`}
              >
                <Upload className={`w-7 h-7 mx-auto mb-2.5 ${dragging ? 'text-gold-300' : 'text-zinc-500'}`} />
                <p className="text-sm font-medium text-zinc-900 dark:text-white">
                  {fileName ? `Loaded: ${fileName}` : 'Drag & drop your .csv file here'}
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                  {fileName
                    ? 'Click or drop another CSV to replace it'
                    : 'or click to browse · UTF-8 CSV, max 2 MB, up to 200 rows'}
                </p>
              </div>
            </>
          )}

          {parseError && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Import Progress */}
          {importing && (
            <div className="p-4 rounded-xl bg-obsidian-900 border border-gold-500/35 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-900 dark:text-white font-medium">Importing products...</span>
                <span className="font-mono tabular-nums text-gold-300">
                  {progressDone} / {progressTotal}
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-gold-500 transition-all duration-200"
                  style={{
                    width: `${progressTotal > 0 ? Math.round((progressDone / progressTotal) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Final Summary */}
          {outcomes && (
            <div className="space-y-4">
              <div
                className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  failedCount === 0
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-200'
                }`}
              >
                <div className="flex items-center gap-2.5 text-sm font-medium">
                  {failedCount === 0 ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span>
                    {succeededCount} imported, {failedCount} failed
                    {invalidRows.length > 0 ? ` (${invalidRows.length} invalid row(s) skipped)` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetFile}
                  className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                >
                  Import Another CSV
                </button>
              </div>

              <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-obsidian-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <tr>
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">Title</th>
                      <th className="py-2.5 px-3">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                    {outcomes.map((o) => (
                      <tr key={`${o.rowNumber}-${o.sku}`}>
                        <td className="py-2 px-3 font-mono tabular-nums text-zinc-500">#{o.rowNumber}</td>
                        <td className="py-2 px-3 font-mono text-zinc-700 dark:text-zinc-300">{o.sku}</td>
                        <td className="py-2 px-3 text-zinc-900 dark:text-white truncate max-w-[240px]">{o.title}</td>
                        <td className={`py-2 px-3 ${o.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                          {o.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Validation Preview Table */}
          {!outcomes && parsedRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                    Preview ({parsedRows.length} rows)
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
                    {validRows.length} ready
                  </span>
                  {invalidRows.length > 0 && (
                    <span className="text-rose-700 dark:text-rose-300 font-mono tabular-nums">
                      {invalidRows.length} with errors
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={importing}
                  onClick={resetFile}
                  className="text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white underline disabled:opacity-40 cursor-pointer"
                >
                  Clear file
                </button>
              </div>

              <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-obsidian-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <tr>
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Price</th>
                      <th className="py-2.5 px-3">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                    {parsedRows.map((row) => {
                      const valid = row.payload !== null;
                      return (
                        <tr
                          key={row.rowNumber}
                          className={valid ? 'hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30' : 'bg-rose-500/5'}
                        >
                          <td className="py-2.5 px-3 font-mono tabular-nums text-zinc-500">
                            #{row.rowNumber}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-zinc-800 dark:text-zinc-200 whitespace-nowrap">
                            {row.rawSku}
                          </td>
                          <td className="py-2.5 px-3 text-zinc-900 dark:text-white truncate max-w-[200px]">
                            {row.rawTitle}
                          </td>
                          <td className="py-2.5 px-3 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                            {row.rawCategory}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-gold-300 whitespace-nowrap">
                            {row.payload ? formatKes(row.payload.price) : row.rawPrice}
                          </td>
                          <td className="py-2.5 px-3">
                            {valid ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Ready ({row.payload?.status})</span>
                              </span>
                            ) : (
                              <span className="text-rose-700 dark:text-rose-300 break-words">
                                {row.errors.join(' ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 bg-obsidian-900/60">
          <span className="text-[11px] text-zinc-500">
            Invalid rows are automatically skipped; existing SKUs are never overwritten.
          </span>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-40 cursor-pointer"
            >
              {outcomes ? 'Done' : 'Cancel'}
            </button>
            {!outcomes && (
              <button
                type="button"
                disabled={importing || validRows.length === 0}
                onClick={() => void handleImport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {importing
                    ? `Importing (${progressDone}/${progressTotal})...`
                    : `Import ${validRows.length} Valid Product${validRows.length === 1 ? '' : 's'}`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
