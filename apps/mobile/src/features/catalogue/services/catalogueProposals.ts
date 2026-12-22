/* Type-only, so this module has no runtime imports: the scan screen can call it
 * without a Supabase client, and `node --test` can load it without an alias
 * resolver. Everything that needs `normaliseGtin` gets the GTIN passed in. */
import type { BarcodeHit } from './catalogueBarcode';

/**
 * What the queue says back, and what the phone is allowed to send it.
 *
 * `197_catalogue_barcode_proposals.sql` is the only path by which a merchant's
 * confirmed scan reaches the catalogue: the phone *proposes*, ops applies, and the
 * apply goes through `attach_master_barcode()` so every refusal still holds. This
 * module is the phone's half of that contract, and it is pure on purpose — the scan
 * screen must be able to call it without a network, a Supabase client or a
 * component tree, and the tests here run under `node --test`.
 */

/** `propose_catalogue_barcode()` answers with exactly these four states. */
export const PROPOSAL_STATES = ['proposed', 'already_proposed', 'already_in_catalogue'] as const;

export type ProposalState = (typeof PROPOSAL_STATES)[number] | 'failed';

export interface ProposalOutcome {
  state: ProposalState;
  /** The canonical GTIN-14 the queue stored, or null when the scan was not a GTIN. */
  gtin14: string | null;
  /** Set when the packet is already ours — the row a scan would have found. */
  masterSku: string | null;
}

/** The rows `propose_catalogue_barcode()` returns, as PostgREST shapes them. */
interface ProposalRow {
  proposal_id: string | null;
  gtin14: string | null;
  state: string | null;
  master_sku: string | null;
}

/**
 * The RPC's arguments. `gtin14` is the caller's `normaliseGtin(barcode)` — the queue's
 * column is `^\d{14}$`, so a phone that sends the digits as scanned is refused by the
 * database after the merchant has already been told "queued".
 *
 * A packet that is already a master row is not a proposal: the catalogue answered
 * the scan, and a queue entry for it would ask ops a question that has an answer.
 * That is why only the *external* branch of the scan calls this.
 */
export function buildProposalArgs(
  hit: Pick<BarcodeHit, 'name' | 'brand' | 'unitLabel' | 'source'>,
  gtin14: string,
) {
  return {
    p_barcode: gtin14,
    p_external_name: hit.name || null,
    p_external_brand: hit.brand || null,
    p_quantity: hit.unitLabel || null,
    /* The queue records *where the name came from*, because a proposal read off Open
     * Food Facts and one typed by the merchant are different claims. */
    p_source: hit.source === 'master' ? 'manual' : hit.source,
    p_note: null,
  };
}

/** PostgREST returns `[row]` for a `returns table` RPC; accept a bare row too. */
export function parseProposal(data: unknown): ProposalOutcome {
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  const row = rows[0] as ProposalRow | undefined;
  if (!row) return { state: 'failed', gtin14: null, masterSku: null };
  const state = (PROPOSAL_STATES as readonly string[]).includes(row.state ?? '')
    ? (row.state as ProposalState)
    : 'failed';
  return {
    state,
    gtin14: row.gtin14 ?? null,
    masterSku: row.master_sku ?? null,
  };
}
