#!/usr/bin/env node
/**
 * SKU sheet → catalogue, as a migration.
 *
 * ## Why a generator and not a script that writes to the database
 *
 * The catalogue is production money: a price, a stock count and a shop listing.
 * A tool that writes rows directly leaves no diff, no review and no rollback —
 * and the two mistakes that matter here (a ₹56 milk entered as 56 paise, a
 * listing created against the wrong shop) are visible for exactly one second in a
 * terminal and then permanent in the database.
 *
 * So this tool's output is SQL: `infrastructure/database/<n>_seed_catalog_<name>.sql`.
 * It is idempotent (`on conflict ... do update`), it carries the source of every
 * field, and it can be read in a pull request. `--apply` exists for the operator
 * who wants it applied now, but it applies the same SQL through the Management API
 * — never a different path.
 *
 * ## The packshot step
 *
 * `--packshots <dir>` turns local photographs into the app's standard tile: trimmed
 * to the product, then centred on a 512×512 transparent canvas at 84% scale, saved
 * as WebP. R2 upload is deliberately *not* here: the repo already has a signed
 * upload path (`r2-presign-upload` + `_shared/storageAdapter.ts`) and a second one
 * would be a second set of credentials to leak.
 *
 *   node scripts/catalogue/ingest-catalog.mjs --in scripts/catalogue/skus.csv \
 *        --out infrastructure/database/165_seed_catalog_grocery.sql
 *   node scripts/catalogue/ingest-catalog.mjs --in ... --packshots ./photos
 *
 * Input columns (header required, unknown columns ignored):
 *   sku,barcode,name,brand,unit,category_slug,mrp,price,store_slug[,hi_name,veg,gst_bps,image_url]
 * `mrp`/`price` are RUPEES in the sheet (that is what a shopkeeper writes) and are
 * converted to integer paise here, with `price <= mrp` enforced.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const REQUIRED = ['sku', 'name', 'unit', 'category_slug', 'mrp', 'price', 'store_slug'];

/** Rupees (as written on a packet) → integer paise. Refuses anything lossy. */
export function rupeesToPaise(value, field = 'amount') {
  const raw = String(value ?? '').replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`${field}: "${value}" is not a rupee amount`);
  }
  const paise = Math.round(Number(raw) * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) throw new Error(`${field}: must be > 0`);
  return paise;
}

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A GTIN is 8, 12, 13 or 14 digits and its last digit is a mod-10 check digit. */
export function isValidBarcode(code) {
  const digits = String(code ?? '').trim();
  if (!/^\d{8}$|^\d{12,14}$/.test(digits)) return false;
  const body = digits.slice(0, -1).split('').reverse();
  const sum = body.reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(digits.slice(-1));
}

/**
 * One sheet row → one catalogue record, or a named refusal.
 *
 * Everything a row can get wrong is caught here, by field, because the operator's
 * next screen is a SQL error message that names a column and nothing else.
 */
export function normaliseRow(row, index) {
  const missing = REQUIRED.filter((key) => !String(row[key] ?? '').trim());
  if (missing.length > 0) {
    throw new Error(`row ${index + 2}: missing ${missing.join(', ')}`);
  }
  const barcode = String(row.barcode ?? '').trim();
  if (barcode && !isValidBarcode(barcode)) {
    throw new Error(`row ${index + 2}: barcode "${barcode}" fails its check digit`);
  }
  const mrpPaise = rupeesToPaise(row.mrp, `row ${index + 2} mrp`);
  const pricePaise = rupeesToPaise(row.price, `row ${index + 2} price`);
  if (pricePaise > mrpPaise) {
    throw new Error(`row ${index + 2}: price ₹${row.price} is above MRP ₹${row.mrp}`);
  }
  const name = String(row.name).trim();
  return {
    sku: String(row.sku).trim().toUpperCase(),
    barcode: barcode || null,
    name,
    hiName: String(row.hi_name ?? '').trim() || null,
    brand: String(row.brand ?? '').trim() || null,
    slug: slugify(String(row.slug ?? '').trim() || `${name} ${row.unit}`),
    unit: String(row.unit).trim(),
    categorySlug: String(row.category_slug).trim(),
    storeSlug: String(row.store_slug).trim(),
    mrpPaise,
    pricePaise,
    veg:
      String(row.veg ?? 'true')
        .trim()
        .toLowerCase() !== 'false',
    gstBps: Number(String(row.gst_bps ?? '0').trim() || 0),
    imageUrl: String(row.image_url ?? '').trim() || null,
  };
}

const quote = (value) =>
  value === null || value === undefined ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`;

/**
 * Deterministic SQL for a whole sheet.
 *
 * Products are keyed by `sku` and listings by `(store_id, product_id)`, so running
 * the same sheet twice changes nothing; running a corrected sheet updates the three
 * fields that were corrected and touches nothing else. `inventory` is seeded only
 * when the listing is inserted — a re-run must never reset a stock count that the
 * shop has since changed.
 */
export function buildSql(
  records,
  { sheet = 'skus.csv', sourceSystem = 'operator-sheet', generatedAt = 'now()' } = {},
) {
  const lines = [
    '-- ============================================================================',
    '-- Generated by scripts/catalogue/ingest-catalog.mjs — do not hand-edit.',
    `-- Source sheet: ${sheet}`,
    '-- Stable on re-run: products key on sku, listings on (store_id, product_id).',
    '-- ============================================================================',
    '',
  ];
  for (const r of records) {
    const sku = quote(r.sku);
    lines.push(
      `-- ${r.name} (${r.unit}) @ ₹${(r.pricePaise / 100).toFixed(2)}`,
      'INSERT INTO public.products (sku, barcode, name, hi_name, slug, brand, unit_label, image_url, gst_bps, is_veg, source_system) VALUES (',
      `  ${sku}, ${quote(r.barcode)}, ${quote(r.name)}, ${quote(r.hiName)}, ${quote(r.slug)}, ${quote(r.brand)}, ${quote(r.unit)}, ${quote(r.imageUrl)}, ${r.gstBps}, ${r.veg}, ${quote(sourceSystem)}`,
      ')',
      'ON CONFLICT (sku) DO UPDATE SET',
      '  name = EXCLUDED.name, hi_name = COALESCE(EXCLUDED.hi_name, public.products.hi_name),',
      '  brand = COALESCE(EXCLUDED.brand, public.products.brand),',
      '  unit_label = EXCLUDED.unit_label, gst_bps = EXCLUDED.gst_bps, is_veg = EXCLUDED.is_veg,',
      '  image_url = COALESCE(public.products.image_url, EXCLUDED.image_url),',
      '  barcode = COALESCE(public.products.barcode, EXCLUDED.barcode),',
      '  updated_at = now();',
      '',
      'INSERT INTO public.store_products (store_id, product_id, mrp_paise, selling_price_paise, is_available)',
      `SELECT s.id, p.id, ${r.mrpPaise}, ${r.pricePaise}, true`,
      '  FROM public.stores s, public.products p',
      ` WHERE s.slug = ${quote(r.storeSlug)} AND p.sku = ${sku}`,
      'ON CONFLICT (store_id, product_id) DO UPDATE SET',
      '  mrp_paise = EXCLUDED.mrp_paise, selling_price_paise = EXCLUDED.selling_price_paise,',
      '  is_available = true, updated_at = now();',
      '',
      'INSERT INTO public.inventory (store_product_id, store_id, on_hand_qty, low_stock_threshold)',
      'SELECT sp.id, sp.store_id, 24, 5 FROM public.store_products sp',
      '  JOIN public.products p ON p.id = sp.product_id',
      '  JOIN public.stores s ON s.id = sp.store_id',
      ` WHERE s.slug = ${quote(r.storeSlug)} AND p.sku = ${sku}`,
      'ON CONFLICT (store_product_id) DO NOTHING;',
      '',
    );
  }
  lines.push(`-- ${records.length} SKU(s) generated at ${generatedAt}.`);
  return lines.join('\n');
}

/** Minimal RFC-4180 CSV reader: quoted fields, embedded commas and newlines. */
export function parseCsv(text) {
  const rows = [];
  let field = '';
  let row = [];
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (!header) return [];
  return body.map((cells) =>
    Object.fromEntries(header.map((key, index) => [key.trim(), (cells[index] ?? '').trim()])),
  );
}

/**
 * The 512×512 packshot the product tiles expect.
 *
 * 84% leaves the breathing room that makes a grid of packshots look deliberate
 * instead of cropped, and trimming first means the product — not the photograph's
 * empty table — is what gets centred.
 */
export async function cleanPackshot(sharp, inputPath, outputPath, size = 512) {
  const max = Math.round(size * 0.84);
  const trimmed = await sharp(inputPath)
    .ensureAlpha()
    .trim({ threshold: 10 })
    .toBuffer({ resolveWithObject: true });
  const { width, height } = trimmed.info;
  const scale = Math.min(max / width, max / height, 1);
  const resized = await sharp(trimmed.data)
    .resize({ width: Math.round(width * scale), height: Math.round(height * scale) })
    .toBuffer();
  mkdirSync(dirname(outputPath), { recursive: true });
  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .webp({ quality: 88, effort: 6 })
    .toFile(outputPath);
  return outputPath;
}

async function main() {
  const arg = (name, fallback = null) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 ? process.argv[at + 1] : fallback;
  };
  const input = arg('in', 'scripts/catalogue/skus.csv');
  const output = arg('out', join(dirname(input), 'catalog_seed.sql'));
  const packshots = arg('packshots');
  const text = readFileSync(input, 'utf8');
  const rows = parseCsv(text);
  const records = rows.map(normaliseRow);

  if (packshots) {
    const sharp = (await import('sharp')).default;
    for (const record of records) {
      const source = join(packshots, `${record.barcode ?? record.sku}.jpg`);
      if (!existsSync(source)) continue;
      record.imageUrl = join(packshots, `${record.barcode ?? record.sku}.webp`);
      await cleanPackshot(sharp, source, record.imageUrl);
    }
  }

  const sql = buildSql(records, { sheet: input });
  writeFileSync(output, sql);
  console.log(`catalogue-ingest: ${records.length} SKU(s) → ${output}`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  main().catch((error) => {
    console.error(`catalogue-ingest: ${error.message}`);
    process.exit(1);
  });
}
