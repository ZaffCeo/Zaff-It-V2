#!/usr/bin/env node
/**
 * off-import.mjs — barcodes in, catalogue rows out. Legally.
 *
 * WHAT THIS IS FOR
 * ----------------
 * The master catalogue (169) grows from three places: hand-typed rows, the SKU
 * sheet, and Open Food Facts. This script is the third one. It takes barcodes —
 * typed, pasted, or picked from a brand search — asks Open Food Facts what they
 * are, keeps the ones that pass the same filter `174_off_ingest_filter.sql`
 * applies, and writes SQL that lands them in `catalogue_master` through
 * `catalogue_record_barcode()` (193), provenance and all.
 *
 * WHAT IT REFUSES TO DO
 * ---------------------
 *
 *   * **Invent a price.** Open Food Facts has no prices. `174` estimates one from
 *     pack size, which is defensible for a staging shelf nobody is charged from;
 *     this script writes straight to the master catalogue, which
 *     `apply_master_catalogue()` copies onto real shelves. So a price must come
 *     from you (`--price-map`), and a row without one is *reported*, not
 *     guessed at.
 *   * **Copy a row that would put a wrong picture under a right name.** The
 *     filter is the one 174 learned the hard way: an English front-of-pack photo,
 *     a name that says more than the brand, a pack size that parses, a real GTIN.
 *     A dropped row prints its reason — silence is how a bad row gets in.
 *   * **Quietly satisfy the licence.** Open Food Facts data is ODbL-1.0 and its
 *     photos are CC-BY-SA-3.0. Both require credit. Every row carries
 *     `attribution`, and `--credits` writes the file that must ship next to any
 *     mirror of those photos (`--images`).
 *
 * USAGE
 *   node scripts/catalogue/off-import.mjs --barcodes 8901719101007,4006381333931 \
 *     --price-map prices.csv --sql import.sql --credits CREDITS.md
 *
 *   node scripts/catalogue/off-import.mjs --brand "amul" --limit 20 --json rows.json
 *   node scripts/catalogue/off-import.mjs --barcodes … --offline fixture.json   # no network
 *   node scripts/catalogue/off-import.mjs --barcodes … --images ./photos        # mirror photos
 *
 * `--offline` takes the recorded JSON this script would have fetched, so the
 * whole path is testable — and runnable — without the internet.
 *
 * LICENCES (keep these in sync with supabase/functions/_shared/catalogueLicences.ts)
 *   data  ODbL-1.0       https://opendatacommons.org/licenses/odbl/1-0/
 *   photo CC-BY-SA-3.0   https://creativecommons.org/licenses/by-sa/3.0/
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const OFF_LICENCES = {
  data: 'ODbL-1.0',
  image: 'CC-BY-SA-3.0',
  attribution: 'Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0)',
  dataUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  imageUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  source: 'https://world.openfoodfacts.org',
};

export const USER_AGENT = 'ZaffIt-Catalogue/1.0 (contact@zaffmind.in)';
const OFF_PRODUCT = 'https://world.openfoodfacts.org/api/v2/product';
const OFF_SEARCH = 'https://world.openfoodfacts.org/cgi/search.pl';
const FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'brands',
  'quantity',
  'categories',
  'image_front_url',
  'image_front_en_url',
  'image_url',
  'countries_tags',
].join(',');

/**
 * GTIN-14 or null — the same rule as public.gtin14() in 193.
 *
 * Kept as a separate implementation on purpose: the SQL one protects the table,
 * this one protects the script, and they are tested against the same vectors. A
 * script that disagrees with the table produces a row the table refuses, at the
 * end of a long import.
 */
export function normaliseGtin(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!/^(?:\d{8}|\d{12,14})$/.test(digits)) return null;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const digit = Number(body[body.length - 1 - i]);
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  if ((10 - (sum % 10)) % 10 !== Number(digits.slice(-1))) return null;
  return digits.padStart(14, '0');
}

/** Pack size in grams, from OFF's free-text `quantity`. Same rules as 174. */
export function parseQuantityGrams(quantity) {
  const q = String(quantity ?? '').trim();
  const mass = /^(\d+(?:\.\d+)?)\s*(kg|g|gm|gram|grams)\b/i.exec(q);
  if (mass) return Number(mass[1]) * (/kg/i.test(mass[2]) ? 1000 : 1);
  const volume = /^(\d+(?:\.\d+)?)\s*(ml|l|ltr|litre|litres)\b/i.exec(q);
  if (volume) return Number(volume[1]) * (/^(l|ltr|litre)/i.test(volume[2]) ? 1000 : 1);
  return null;
}

/**
 * Category, by name — the same ladder, in the same order, as 174's `category_slug`
 * case. Order matters: "chocolate biscuit" is a biscuit here and there.
 */
export function categoryFor(name) {
  const n = String(name ?? '').toLowerCase();
  const rules = [
    [
      /biscuit|cookie|wafer|chips|namkeen|bhujia|sev|mixture|rusk|toast|cracker|croissant|popcorn|papad|noodle|pasta/,
      'snacks-biscuits',
    ],
    [/chocolate|toffee|candy|eclair|dairy milk|5 star|kitkat|munch/, 'chocolates'],
    [
      /masala|spice|haldi|turmeric|chilli|mirch|coriander|dhania|garam|jeera|hing|sambar|pav bhaji|chaat/,
      'oils-masala',
    ],
    [
      /atta|flour|rice|basmati|dal|daal|toor|moong|chana|rajma|besan|suji|sooji|poha|salt|namak|sugar|shakkar/,
      'atta-rice-dal',
    ],
    [/tea|coffee|chai/, 'tea-coffee'],
    [
      /milk|curd|dahi|paneer|butter|ghee|cheese|yoghurt|yogurt|corn ?flakes|oats|jam|honey|bournvita|horlicks|malt|cream/,
      'dairy-breakfast',
    ],
    [
      /soap|shampoo|toothpaste|toothbrush|face ?wash|lotion|deodorant|razor|shaving|sanitary|hair oil/,
      'personal-care',
    ],
    [
      /detergent|surf|vim|phenyl|cleaner|harpic|lizol|dishwash|bleach|toilet|freshener/,
      'household-cleaning',
    ],
    [/water/, 'packaged-water'],
    [/juice|frooti|slice|maaza|tropicana|real/, 'juices'],
    [/cola|pepsi|coke|sprite|fanta|thums|soda|lemonade|energy drink/, 'cold-drinks'],
  ];
  /* Word boundaries, which 174's substring match does not have: `hing` inside
   * "Thing" made every unclassifiable name a masala. This tightens the rule in
   * the safe direction — a stricter filter drops rows, it never adds a wrong one. */
  for (const [pattern, slug] of rules) {
    const bounded = new RegExp(`\\b(?:${pattern.source})\\b`);
    if (bounded.test(n)) return slug;
  }
  return null;
}

/** First brand, cleaned of OFF's `xx:` prefixes and stray brackets (as 174 does). */
function firstBrand(brands) {
  return String(brands ?? '')
    .split(',')[0]
    .replace(/xx:/gi, '')
    .replace(/["[\]]/g, '')
    .trim();
}

/**
 * One OFF row → one catalogue row, or one named refusal.
 *
 * `requestedBarcode` is what the scan asked for. A row that comes back for a
 * *different* barcode is not an answer to the question — OFF redirects some codes
 * to a sibling — so it is dropped rather than imported under the wrong packet.
 */
export function mapOffRow(raw, requestedBarcode = null) {
  if (typeof raw !== 'object' || raw === null) return { drop: 'not an object' };
  const row = raw;

  const gtin = normaliseGtin(row.code ?? requestedBarcode);
  if (!gtin) return { drop: `code ${JSON.stringify(row.code ?? requestedBarcode)} is not a GTIN` };
  if (requestedBarcode && gtin !== normaliseGtin(requestedBarcode)) {
    return { drop: `asked for ${requestedBarcode}, got ${row.code}` };
  }

  const name = String(row.product_name_en || row.product_name || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (name.length < 6) return { drop: `name too short (${JSON.stringify(name)})` };

  const brand = firstBrand(row.brands);
  const nameLow = name.toLowerCase();
  if (
    brand.length >= 3 &&
    nameLow.replace(/\s+/g, '') === brand.toLowerCase().replace(/\s+/g, '')
  ) {
    return { drop: `name is only the brand (${brand})` };
  }
  if (brand.length < 3) return { drop: 'no usable brand' };

  const words = name.split(/\s+/).length;
  if (words < 2 && name.length < 8) return { drop: 'name does not identify a product' };

  /* The English front-of-pack photo is the one that survives 174's rule: a
   * `front_fr` shot is the French packet of the same article, wrong language on
   * the shelf. Fall back in one direction only — English front, then front, then
   * any front — and refuse http, which is mixed content on web and invisible on
   * the phone. */
  const imageUrl = [row.image_front_en_url, row.image_front_url, row.image_url]
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .find((u) => u.startsWith('https://'));
  if (!imageUrl) return { drop: 'no https front-of-pack photo' };

  const grams = parseQuantityGrams(row.quantity);
  if (grams === null)
    return { drop: `pack size does not parse (${JSON.stringify(row.quantity ?? '')})` };
  if (grams <= 0 || grams > 10000) return { drop: `implausible pack size (${grams} g)` };

  const categorySlug = categoryFor(name);
  if (!categorySlug) return { drop: 'no category ladder matches the name' };

  return {
    row: {
      gtin,
      barcode: String(row.code ?? requestedBarcode),
      name: name.slice(0, 120),
      brand: brand.slice(0, 60),
      unit:
        String(row.quantity ?? '')
          .trim()
          .slice(0, 40) || '1 unit',
      grams,
      categorySlug,
      imageUrl,
      imageLicense: OFF_LICENCES.image,
      dataLicense: OFF_LICENCES.data,
      attribution: OFF_LICENCES.attribution,
      sourceUrl: `${OFF_LICENCES.source}/product/${gtin}`,
    },
  };
}

/** A price map is `barcode,mrp,price` in rupees — the operator's numbers, never ours. */
export function parsePriceMap(text) {
  const map = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#')) continue;
    const [barcode, mrp, price] = clean.split(',').map((c) => c.trim());
    const gtin = normaliseGtin(barcode);
    if (!gtin) continue;
    const mrpPaise = Math.round(Number(mrp) * 100);
    const pricePaise = Math.round(Number(price) * 100);
    if (!Number.isFinite(mrpPaise) || !Number.isFinite(pricePaise)) continue;
    if (mrpPaise <= 0 || pricePaise <= 0 || pricePaise > mrpPaise) continue;
    map.set(gtin, { mrpPaise, pricePaise });
  }
  return map;
}

const sqlText = (value) =>
  value === null || value === undefined ? 'null' : `'${String(value).replace(/'/g, "''")}'`;

/**
 * Rows → the SQL that records them.
 *
 * One statement per row, calling `catalogue_record_barcode()` — the writer that
 * refuses an invalid GTIN, refuses a missing licence, and refuses to re-price a
 * row that already exists. The script does not re-implement those guarantees; it
 * goes through them. A row with no price in the map is skipped and named.
 */
export function buildImportSql(rows, { priceMap = new Map(), header = true } = {}) {
  const lines = [];
  const skipped = [];
  if (header) {
    lines.push(
      '-- Generated by scripts/catalogue/off-import.mjs',
      '-- Data: Open Food Facts, ODbL-1.0. Photos: CC-BY-SA-3.0.',
      '-- Attribution: Open Food Facts contributors.',
      "-- Prices are the operator's, from the --price-map file; OFF has none.",
      '',
    );
  }
  for (const row of rows) {
    const price = priceMap.get(row.gtin);
    if (!price) {
      skipped.push({ gtin: row.gtin, reason: 'no price in --price-map' });
      continue;
    }
    lines.push(
      `select public.catalogue_record_barcode(${[
        sqlText(row.barcode),
        sqlText(row.name),
        sqlText(row.brand),
        sqlText(row.unit),
        sqlText(row.categorySlug),
        String(price.mrpPaise),
        String(price.pricePaise),
        'true',
        sqlText(row.imageUrl),
        sqlText('openfoodfacts'),
        sqlText(row.sourceUrl),
        sqlText(row.dataLicense),
        sqlText(row.imageLicense),
        sqlText(row.attribution),
      ].join(', ')});`,
    );
  }
  return { sql: lines.join('\n'), skipped };
}

/**
 * The credit file. CC-BY-SA-3.0 requires attribution for every photo, and ODbL
 * requires it for the data; a mirror with no CREDITS.md is a licence breach with
 * extra steps.
 */
export function buildCreditsMarkdown(rows, { generatedAt = new Date().toISOString() } = {}) {
  const lines = [
    '# Catalogue photo + data credits',
    '',
    `Generated ${generatedAt} by \`scripts/catalogue/off-import.mjs\`.`,
    '',
    'Product names, brands, pack sizes and photographs come from **Open Food Facts**,',
    'a crowd-sourced database of food products.',
    '',
    `- Data: [Open Database License 1.0](${OFF_LICENCES.dataUrl}) (ODbL-1.0).`,
    `- Photographs: [CC BY-SA 3.0](${OFF_LICENCES.imageUrl}) (CC-BY-SA-3.0).`,
    `- Source: <${OFF_LICENCES.source}>`,
    '',
    'Attribution must be shown wherever these rows or their photographs appear.',
    'Keep this file next to any local mirror of the photographs.',
    '',
    '| GTIN | Product | Photo credit |',
    '| --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| ${r.gtin} | ${r.name.replace(/\|/g, '/')} | Open Food Facts contributors, CC-BY-SA-3.0 |`,
    ),
    '',
  ];
  return lines.join('\n');
}

/** Stable file name for a mirrored photo: the GTIN, not a URL we do not control. */
export const imageFileName = (row) => `${row.gtin}.jpg`;

async function fetchJson(url, { fetchImpl, timeoutMs = 12_000 } = {}) {
  const doFetch = fetchImpl ?? fetch;
  const res = await doFetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Open Food Facts answered ${res.status} for ${url}`);
  return res.json();
}

export async function fetchByBarcode(barcode, options = {}) {
  const gtin = normaliseGtin(barcode);
  if (!gtin) throw new Error(`${barcode} is not a GTIN`);
  const data = await fetchJson(
    `${OFF_PRODUCT}/${encodeURIComponent(String(barcode).replace(/\D/g, ''))}.json?fields=${FIELDS}`,
    options,
  );
  return data?.status === 1 && data?.product ? data.product : null;
}

export async function searchByBrand(brand, { limit = 20, ...options } = {}) {
  const url =
    `${OFF_SEARCH}?search_terms=${encodeURIComponent(brand)}&search_simple=1&action=process` +
    `&json=1&page_size=${Math.min(limit, 100)}&fields=${FIELDS}`;
  const data = await fetchJson(url, options);
  const products = Array.isArray(data?.products) ? data.products : [];
  return products.slice(0, limit);
}

/** Politeness: OFF asks for no more than ~10 requests a minute on the legacy API. */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

async function main(argv) {
  const args = parseArgs(argv);
  const barcodes = String(args.barcodes ?? '')
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);
  const brand = typeof args.brand === 'string' ? args.brand : null;
  const limit = Number(args.limit ?? 20);
  const offline =
    typeof args.offline === 'string' ? JSON.parse(readFileSync(args.offline, 'utf8')) : null;
  const priceMap =
    typeof args['price-map'] === 'string'
      ? parsePriceMap(readFileSync(args['price-map'], 'utf8'))
      : new Map();

  if (barcodes.length === 0 && !brand && !offline) {
    console.error(
      'usage: off-import.mjs --barcodes a,b,c | --brand <brand> [--limit n] [--offline fixture.json]',
    );
    process.exit(2);
  }

  let raw = [];
  if (offline) {
    raw = Array.isArray(offline) ? offline : (offline.products ?? [offline]);
  } else if (brand) {
    if (!args['no-rate-limit']) await sleep(1000);
    raw = await searchByBrand(brand, { limit });
  } else {
    for (const [index, barcode] of barcodes.entries()) {
      if (index > 0 && !args['no-rate-limit']) await sleep(6000); // ≤10/min
      const product = await fetchByBarcode(barcode);
      if (product) raw.push(product);
      else console.error(`miss  ${barcode}  not in Open Food Facts`);
    }
  }

  const rows = [];
  for (const [index, product] of raw.entries()) {
    const requested = barcodes[index] ?? null;
    const mapped = mapOffRow(product, requested);
    if (mapped.drop) {
      console.error(`drop  ${product?.code ?? requested ?? index}  ${mapped.drop}`);
      continue;
    }
    rows.push(mapped.row);
  }

  // Mirror the photos when asked. The URLs still go into the catalogue; the files
  // are what a shopkeeper can see when the phone has no signal.
  if (typeof args.images === 'string') {
    mkdirSync(args.images, { recursive: true });
    for (const row of rows) {
      try {
        const res = await fetch(row.imageUrl, { headers: { 'User-Agent': USER_AGENT } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buffer = Buffer.from(await res.arrayBuffer());
        const digest = createHash('sha256').update(buffer).digest('hex').slice(0, 12);
        writeFileSync(join(args.images, imageFileName(row)), buffer);
        row.imageSha256 = digest;
      } catch (error) {
        console.error(`image ${row.gtin}  ${error.message}`);
      }
    }
  }

  const { sql, skipped } = buildImportSql(rows, { priceMap });
  for (const s of skipped) console.error(`hold  ${s.gtin}  ${s.reason}`);
  console.error(
    `\n${rows.length} row(s) kept, ${skipped.length} waiting for a price, ${raw.length - rows.length} dropped`,
  );

  if (typeof args.sql === 'string') {
    mkdirSync(dirname(args.sql), { recursive: true });
    writeFileSync(args.sql, sql);
    console.error(`wrote ${args.sql}`);
  } else if (!args.json) {
    process.stdout.write(`${sql}\n`);
  }
  if (typeof args.json === 'string') {
    writeFileSync(args.json, `${JSON.stringify(rows, null, 2)}\n`);
    console.error(`wrote ${args.json}`);
  }
  if (typeof args.credits === 'string' && rows.length > 0) {
    writeFileSync(args.credits, buildCreditsMarkdown(rows));
    console.error(`wrote ${args.credits}`);
  }
}

if (process.argv[1] && process.argv[1].endsWith('off-import.mjs')) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`off-import failed: ${error.message}`);
    process.exit(1);
  });
}
