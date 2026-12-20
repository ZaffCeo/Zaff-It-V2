import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

import { buildProposalArgs, parseProposal, type ProposalOutcome } from './catalogueProposals';
import { normaliseGtin } from './gtin';

import type { BarcodeHit } from './catalogueBarcode';

/**
 * Queue a packet the catalogue does not know, from the merchant who scanned it.
 *
 * Deliberately silent and non-fatal. A proposal is a *courtesy* to the catalogue:
 * if it fails — no session, no network, RLS because the account has no shop — the
 * merchant's scan must still work, because they are standing in an aisle with a
 * packet in their hand. The failure is not hidden from ops: nothing was queued, and
 * `catalogue_barcode_proposals` says so by not having a row.
 *
 * The phone cannot write `catalogue_master`. This calls the queue's RPC, which
 * validates the GTIN, joins a live proposal for the same packet instead of making a
 * second, and answers `already_in_catalogue` with the SKU when we already stock it.
 */
export async function proposeScannedBarcode(hit: BarcodeHit): Promise<ProposalOutcome | null> {
  const gtin = normaliseGtin(hit.barcode);
  if (!gtin || !isSupabaseConfigured()) return null;
  const args = buildProposalArgs(hit, gtin);

  try {
    const { data, error } = await supabase.rpc('propose_catalogue_barcode', args);
    if (error) return null;
    return parseProposal(data);
  } catch {
    return null;
  }
}
