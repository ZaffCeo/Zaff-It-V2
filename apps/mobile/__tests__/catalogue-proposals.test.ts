/**
 * The phone's half of the barcode-proposal contract.
 *
 * `197_catalogue_barcode_proposals.sql` decides whether a packet enters the queue;
 * this decides what the phone sends it and how it reads the answer. Both halves are
 * small, and both are the kind of small that goes wrong quietly:
 *
 *   1. **A scan is a GTIN, not a string.** The queue's column is `^\d{14}$`, so a
 *      phone that sends the digits as scanned is refused by the database after the
 *      merchant has already seen "queued".
 *   2. **We never propose a packet we already stock.** The catalogue answered that
 *      scan; a queue entry for it asks ops a question that has an answer.
 *   3. **The state is one of four.** An unknown state is `failed`, not a guess — the
 *      caller must be able to tell "queued" from "we do not know".
 *   4. **The evidence travels with the name.** A reviewer has to see where a name
 *      came from, because a proposal typed by a merchant and one read off Open Food
 *      Facts are different claims.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildProposalArgs,
  parseProposal,
} from '../src/features/catalogue/services/catalogueProposals.ts';
import { normaliseGtin } from '../src/features/catalogue/services/gtin.ts';

const hit = (over = {}) => ({
  barcode: '8904043901015',
  name: 'Tata Salt',
  brand: 'Tata',
  unitLabel: '1 kg',
  source: 'openfoodfacts' as const,
  ...over,
});

test('the phone sends the canonical GTIN the queue stores', () => {
  assert.equal(buildProposalArgs(hit(), '08904043901015').p_barcode, '08904043901015');
  /* And an EAN-8 is padded to the same column width before it is sent. */
  assert.equal(normaliseGtin('96385074'), '00000096385074');
});

test('a barcode that is not a GTIN never reaches the queue', () => {
  assert.equal(normaliseGtin('8904043901016'), null);
  assert.equal(normaliseGtin(''), null);
});

test('the evidence travels with the proposal', () => {
  const args = buildProposalArgs(hit(), '08904043901015');
  assert.deepEqual(args, {
    p_barcode: '08904043901015',
    p_external_name: 'Tata Salt',
    p_external_brand: 'Tata',
    p_quantity: '1 kg',
    p_source: 'openfoodfacts',
    p_note: null,
  });
});

test('a merchant-typed row is marked manual, not credited to a source', () => {
  assert.equal(buildProposalArgs(hit({ source: 'master' }), '08904043901015').p_source, 'manual');
});

test('the source the name came from is part of the evidence', () => {
  assert.equal(buildProposalArgs(hit(), '08904043901015').p_source, 'openfoodfacts');
  assert.equal(
    buildProposalArgs(hit({ source: 'upcitemdb' }), '08904043901015').p_source,
    'upcitemdb',
  );
});

test('the four states are read, and anything else is failed', () => {
  assert.equal(parseProposal([{ state: 'proposed' }]).state, 'proposed');
  assert.equal(parseProposal([{ state: 'already_proposed' }]).state, 'already_proposed');
  const known = parseProposal([{ state: 'already_in_catalogue', master_sku: 'GRO-SALT-001' }]);
  assert.equal(known.state, 'already_in_catalogue');
  assert.equal(known.masterSku, 'GRO-SALT-001');
  assert.equal(parseProposal([{ state: 'queued-ish' }]).state, 'failed');
  assert.equal(parseProposal(null).state, 'failed');
  assert.equal(parseProposal([]).state, 'failed');
});

test('a bare row (no array) is accepted, because PostgREST does both', () => {
  assert.equal(
    parseProposal({ state: 'proposed', gtin14: '08904043901015' }).gtin14,
    '08904043901015',
  );
});
