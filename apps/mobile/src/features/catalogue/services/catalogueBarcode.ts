import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

import { creditFor, OFF_LICENCES } from './catalogueLicences';
import { normaliseGtin } from './gtin';
import { lookupBarcodeAny } from './productLookup';

/**
 * Scan → row, from the master catalogue first.
 *
 * The order matters and it is not a performance detail:
 *
 *   1. **Our own catalogue.** If the packet is already a master row, the answer
 *      must be *that* row — our name, our pack, our price, our credit line. Asking
 *      Open Food Facts first would answer with a stranger's name for a product we
 *      already stock, and the merchant would add a second copy of it.
 *   2. **Open Food Facts and friends**, only when our row is missing.
 *
 * Everything that comes back from step 2 is marked as external and carries the
 * licence notice with it, because ODbL and CC-BY-SA require the credit wherever
 * the data or the photo appears. A hit that came from us carries `credit: null`
 * — nobody else needs crediting for our own row.
 */

export type BarcodeSource = 'master' | 'openfoodfacts' | 'openproducts' | 'upcitemdb';

export interface BarcodeHit {
  /** What the operator scanned or typed, digits only. */
  barcode: string;
  /** The canonical GTIN-14, or null when the scan failed its check digit. */
  gtin14: string | null;
  name: string;
  brand: string;
  unitLabel: string;
  categoryHint: string | null;
  imageUrl: string | null;
  source: BarcodeSource;
  /** The price and SKU, only when the row is ours. */
  master: { sku: string; mrpPaise: number; sellingPricePaise: number; isVeg: boolean } | null;
  /** The credit line the UI must render for an external row; null for ours. */
  credit: string | null;
  licence: {
    data: string | null;
    image: string | null;
    attribution: string | null;
    sourceUrl: string | null;
  } | null;
}

interface MasterRow {
  sku: string;
  name: string;
  brand: string | null;
  unit_label: string;
  category_slug: string;
  mrp_paise: number;
  selling_price_paise: number;
  is_veg: boolean;
  image_url: string | null;
  source_system: string | null;
  source_url: string | null;
  data_license: string | null;
  image_license: string | null;
  attribution: string | null;
}

function fromMaster(row: MasterRow, scanned: string): BarcodeHit {
  const external = row.source_system === 'openfoodfacts';
  return {
    barcode: scanned,
    gtin14: normaliseGtin(scanned),
    name: row.name,
    brand: row.brand ?? '',
    unitLabel: row.unit_label,
    categoryHint: row.category_slug,
    imageUrl: row.image_url,
    source: 'master',
    master: {
      sku: row.sku,
      mrpPaise: row.mrp_paise,
      sellingPricePaise: row.selling_price_paise,
      isVeg: row.is_veg,
    },
    // A master row that was *imported* still needs its credit; our own row does
    // not. `source_system` is what tells them apart, which is why 193 stores it.
    credit: external ? (row.attribution ?? OFF_LICENCES.attribution) : null,
    licence: external
      ? {
          data: row.data_license ?? OFF_LICENCES.data,
          image: row.image_license ?? OFF_LICENCES.image,
          attribution: row.attribution ?? OFF_LICENCES.attribution,
          sourceUrl: row.source_url,
        }
      : null,
  };
}

/**
 * The master catalogue's answer, or null.
 *
 * A failure here is not fatal: the scan screen falls through to Open Food Facts,
 * because a Supabase hiccup must not stop a merchant from adding a packet.
 */
async function lookupMasterCatalogue(rawBarcode: string): Promise<BarcodeHit | null> {
  const digits = String(rawBarcode ?? '').replace(/\D/g, '');
  if (!normaliseGtin(digits)) {
    throw new Error('Enter a valid 8–14 digit EAN/GTIN barcode.');
  }
  if (!isSupabaseConfigured()) return null;

  const { data, error } = await supabase.rpc('catalogue_lookup_barcode', { p_barcode: digits });
  if (error) return null;
  const rows = Array.isArray(data) ? (data as MasterRow[]) : data ? [data as MasterRow] : [];
  if (rows.length === 0) return null;
  return fromMaster(rows[0], digits);
}

/**
 * Master first, then Open Food Facts → Open Products Facts → UPCitemdb.
 *
 * The external branch keeps the licence with the row so the card can show it; the
 * sources that are not Open Food Facts answer with their own credit line.
 */
export async function lookupBarcodeMasterFirst(rawBarcode: string): Promise<BarcodeHit | null> {
  const digits = String(rawBarcode ?? '').replace(/\D/g, '');
  const master = await lookupMasterCatalogue(digits).catch(() => null);
  if (master) return master;

  const external = await lookupBarcodeAny(digits);
  if (!external) return null;

  const isFood = external.source === 'open_food_facts_india';
  return {
    barcode: digits,
    gtin14: normaliseGtin(digits),
    name: external.name,
    brand: external.brand,
    unitLabel: external.quantityLabel,
    categoryHint: external.categoryHint,
    imageUrl: external.imageUrl,
    source: isFood
      ? 'openfoodfacts'
      : external.source === 'open_products_facts'
        ? 'openproducts'
        : 'upcitemdb',
    master: null,
    // `creditFor` is the one place that decides which sources need crediting, so a
    // new source cannot be added without answering the licence question.
    credit: creditFor(isFood ? 'openfoodfacts' : external.source),
    licence: isFood
      ? {
          data: OFF_LICENCES.data,
          image: OFF_LICENCES.image,
          attribution: OFF_LICENCES.attribution,
          sourceUrl: `${OFF_LICENCES.source}/product/${digits}`,
        }
      : null,
  };
}
