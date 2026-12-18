/**
 * The deal, end to end: who may say yes, when the strip says what, and where the news goes.
 *
 * Round 126 shipped the `reuse_deal` kind and a notification centre that could route it,
 * with nothing writing one. This pins the other half:
 *
 *  1. **The rules are the database's.** `reuse_accept_offer` is the only path that writes
 *     a deal from an offer, it checks the caller is the listing's seller, and it refuses
 *     an offer that is not pending or has expired. A client check would be a suggestion.
 *  2. **The strip tells the truth per role.** A buyer must never see "Accept" on their own
 *     offer, and a live deal retires the offer — otherwise the seller's screen keeps asking
 *     a question that has been answered.
 *  3. **The notification is not the actor's.** Accepting notifies the buyer, never the
 *     seller who just tapped.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dealStrip, isActionable, roleOf } from '../src/core/reuse/deal.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const MIGRATION = readFileSync(
  join(REPO, 'infrastructure', 'database', '196_reuse_deal_settled.sql'),
  'utf8',
);

const THREAD = { buyer_id: 'buyer-1', seller_id: 'seller-1' };
const OFFER = { id: 'offer-1', amount_paise: 45000, status: 'pending' };
const DEAL = { id: 'deal-1', amount_paise: 45000, status: 'held' };

test('a deal beats the offer that made it', () => {
  const strip = dealStrip({ role: 'seller', offer: OFFER, deal: DEAL });
  assert.equal(strip.kind, 'deal');
  assert.equal(isActionable(strip), false, 'an agreed deal is not a button');
});

test('only the seller gets to accept', () => {
  const seller = dealStrip({ role: 'seller', offer: OFFER, deal: null });
  assert.deepEqual(seller, { kind: 'accept', offerId: 'offer-1', amountPaise: 45000 });

  const buyer = dealStrip({ role: 'buyer', offer: OFFER, deal: null });
  assert.equal(buyer.kind, 'waiting', 'the buyer waits; their own offer is not theirs to accept');
  assert.equal(isActionable(buyer), false);

  assert.equal(dealStrip({ role: 'none', offer: OFFER, deal: null }).kind, 'none');
});

test('an answered offer stops being a question', () => {
  for (const status of ['accepted', 'declined', 'expired', 'withdrawn']) {
    const strip = dealStrip({
      role: 'seller',
      offer: { ...OFFER, status },
      deal: null,
    });
    assert.equal(strip.kind, 'none', `${status} must not be actionable`);
  }
});

test('a finished deal reads as finished, and a held one as held', () => {
  const held = dealStrip({ role: 'buyer', offer: OFFER, deal: DEAL });
  assert.equal(held.kind === 'deal' && held.settled, false);
  const released = dealStrip({
    role: 'buyer',
    offer: OFFER,
    deal: { ...DEAL, status: 'released' },
  });
  assert.equal(released.kind === 'deal' && released.settled, true);
});

test('the sides of a thread resolve from its own row, not from the screen', () => {
  assert.equal(roleOf(THREAD, 'buyer-1'), 'buyer');
  assert.equal(roleOf(THREAD, 'seller-1'), 'seller');
  assert.equal(roleOf(THREAD, 'someone-else'), 'none');
  assert.equal(roleOf(null, 'buyer-1'), 'none');
  assert.equal(roleOf(THREAD, null), 'none');
});

test('the accept RPC is seller-only, pending-only and transactional', () => {
  const rpc = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_accept_offer'),
    MIGRATION.indexOf('create or replace view public.reuse_deal_cards'),
  );
  assert.match(rpc, /security definer/, 'the deal write must not depend on client grants');
  assert.match(
    rpc,
    /v_listing\.seller_id is distinct from v_uid[\s\S]*raise exception 'only the seller can accept'/,
    'a buyer must not be able to accept their own offer',
  );
  assert.match(rpc, /v_offer\.status <> 'pending'/, 'one yes per offer');
  assert.match(rpc, /v_offer\.expires_at < now\(\)/, 'a stale offer cannot be accepted');
  assert.match(rpc, /for update/, 'two taps must not write two deals');
  assert.match(rpc, /set status = 'declined'/, 'the other buyers are told no');
  assert.match(
    rpc,
    /grant execute on function public\.reuse_accept_offer\(uuid, text\) to authenticated/,
  );
  assert.doesNotMatch(rpc, /grant execute[\s\S]*to anon/, 'anon never accepts an offer');
});

test('accepting notifies the buyer, not the seller who tapped', () => {
  const trigger = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_notify_deal'),
    MIGRATION.indexOf('create or replace function public.reuse_accept_offer'),
  );
  assert.match(
    trigger,
    /when v_actor is not distinct from new\.seller_id then new\.buyer_id/,
    'the seller acted, so the buyer hears about it',
  );
  assert.match(trigger, /v_to = v_actor/, 'and the actor is guarded against');
  assert.match(trigger, /'reuse_deal'/);
  assert.match(trigger, /'deal_id', new\.id/, 'the tap has to land on the deal');
  assert.match(trigger, /exception[\s\S]*when others then[\s\S]*raise warning/);
});

test('the accepted copy exists in the same file that writes it', () => {
  const body = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_notification_body'),
    MIGRATION.indexOf('create or replace function public.reuse_notify_deal'),
  );
  assert.match(body, /when p_event = 'accepted' then/);
  assert.match(body, /सौदा पक्का/, 'Hindi readers get Hindi');
  assert.match(body, /Sauda pakka/, 'and Hinglish gets Hinglish');
});

test('the thread screen draws from the strip and calls the RPC by name', () => {
  const screen = read('screens/customer/reuse/ReuseChatThreadScreen.tsx');
  assert.match(screen, /dealStrip\(/, 'the decision is the tested module, not inline ifs');
  assert.match(screen, /rpc\('reuse_accept_offer', \{ p_offer_id: strip\.offerId \}\)/);
  assert.match(screen, /strip\.kind === 'accept'/, 'the button only exists for the seller');
  assert.match(screen, /t\.reuseDealAccept/, 'and it is labelled in the customer’s language');
  assert.match(screen, /acceptFailed/, 'a rejected accept says so instead of pretending');
});
