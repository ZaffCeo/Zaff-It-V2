/**
 * The handover loop: an agreed ReUse deal can now actually finish.
 *
 * Before migration 251 the strip said "Deal agreed" for ever: nothing created a
 * `reuse_handshakes` row, so verification always answered `no_pin`, and nothing moved a
 * deal off `held`. These tests pin the three pieces that close it:
 *
 *  1. **The database owns the rules** — buyer-only issue, hashed PIN, both-sides release,
 *     notifications for both, no direct grant to `anon` (proved on PGlite by
 *     `scripts/test-sql-reuse-handover.mjs`; the shape is pinned here).
 *  2. **The strip tells each side what to do** — the buyer shows the PIN and confirms
 *     receipt, the seller types the PIN, and `deal.ts` hands the screen the role instead
 *     of letting the screen guess.
 *  3. **Broken RPC answers read as sentences** — `{ ok:false, reason }` maps to the right
 *     translated line rather than a raw error.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dealStrip, handshakeProblem, pinLooksValid } from '../src/core/reuse/deal.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const MIGRATION = readFileSync(
  join(REPO, 'infrastructure', 'database', '251_reuse_handover.sql'),
  'utf8',
);

const OFFER = { id: 'offer-1', amount_paise: 45000, status: 'accepted' };
const DEAL = { id: 'deal-1', amount_paise: 45000, status: 'held' };

test('the deal strip carries the side of the handover, per viewer', () => {
  const buyer = dealStrip({ role: 'buyer', offer: OFFER, deal: DEAL });
  assert.equal(buyer.kind === 'deal' && buyer.role, 'buyer');
  assert.equal(buyer.kind === 'deal' && buyer.settled, false);

  const seller = dealStrip({ role: 'seller', offer: OFFER, deal: DEAL });
  assert.equal(seller.kind === 'deal' && seller.role, 'seller');

  const done = dealStrip({ role: 'buyer', offer: OFFER, deal: { ...DEAL, status: 'released' } });
  assert.equal(done.kind === 'deal' && done.settled, true);
});

test('a PIN is four digits, nothing else', () => {
  assert.equal(pinLooksValid('0042'), true);
  assert.equal(pinLooksValid('1234'), true);
  assert.equal(pinLooksValid('123'), false);
  assert.equal(pinLooksValid('12345'), false);
  assert.equal(pinLooksValid('12a4'), false);
  assert.equal(pinLooksValid(''), false);
});

test('each RPC refusal maps to a sentence the customer can act on', () => {
  assert.equal(handshakeProblem('wrong'), 'wrong');
  assert.equal(handshakeProblem('locked'), 'locked');
  assert.equal(handshakeProblem('no_pin'), 'no_pin');
  assert.equal(handshakeProblem('not_yours'), 'generic');
  assert.equal(handshakeProblem(undefined), 'generic');
  assert.equal(handshakeProblem(null), 'generic');
});

test('the issue RPC is buyer-only, hashes the PIN and never returns it twice', () => {
  const fn = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_handshake_issue'),
    MIGRATION.indexOf('create or replace function public.reuse_verify_handshake'),
  );
  assert.match(fn, /security definer/);
  assert.match(fn, /if d\.buyer_id <> auth\.uid\(\) then/);
  assert.match(fn, /raise|return jsonb_build_object\('ok', false, 'reason', 'not_yours'\)/);
  assert.match(fn, /lpad\(v_rnd::text, 4, '0'\)/, 'a 4-digit, zero-padded PIN');
  assert.match(fn, /digest\(v_salt \|\| v_pin, 'sha256'\)/, 'only a salted hash is stored');
  assert.match(fn, /on conflict \(deal_id\) do update/, 'asking again rotates the PIN');
  assert.match(fn, /attempts = 0,\s+locked_until = null/, 'and clears a lockout');
  assert.match(
    fn,
    /revoke all on function public\.reuse_handshake_issue\(uuid\) from public, anon, authenticated/,
  );
  assert.match(
    fn,
    /grant execute on function public\.reuse_handshake_issue\(uuid\) to authenticated/,
  );
});

test('verification releases the deal only when both sides confirmed, and tells both', () => {
  const fn = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_verify_handshake'),
    MIGRATION.indexOf('comment on function public.reuse_handshake_issue'),
  );
  assert.match(fn, /security definer/);
  assert.match(fn, /p_pin !~ '\^\[0-9\]\{4\}\$'/, 'a malformed PIN is not a guess');
  assert.match(fn, /v_both := h\.confirmed_by_buyer and h\.confirmed_by_seller/);
  assert.match(fn, /if v_both and d\.status = 'held' then/);
  assert.match(fn, /set status = 'released', updated_at = now\(\)/);
  assert.match(fn, /reuse_notification_body\('released', v_lang, d\.amount_paise\)/);
  assert.match(fn, /d\.buyer_id[\s\S]*d\.seller_id/, 'both parties are written to');
  assert.match(
    fn,
    /exception\s+when others then\s+raise warning/,
    'a notification cannot undo a handover',
  );
  assert.match(
    fn,
    /grant execute on function public\.reuse_verify_handshake\(uuid, text\) to authenticated/,
  );
  assert.doesNotMatch(
    fn.slice(fn.indexOf('revoke all on function public.reuse_verify_handshake')),
    /grant execute[\s\S]*to anon/,
    'anon never verifies a handover',
  );
});

test('the handover strip calls the RPCs and speaks through i18n, not literals', () => {
  const strip = read('screens/customer/reuse/ReuseHandoverStrip.tsx');
  assert.match(strip, /rpc\('reuse_handshake_issue', \{ p_deal_id: dealId \}\)/);
  assert.match(
    strip,
    /rpc\('reuse_verify_handshake', \{[\s\S]*?p_deal_id: dealId,[\s\S]*?p_pin: value/,
  );
  assert.match(strip, /pinLooksValid\(entered\)/, 'the confirm button waits for four digits');
  assert.match(strip, /handshakeProblem\(res\.reason\)/, 'refusals are mapped, not shown raw');
  assert.match(
    strip,
    /res\.both_confirmed[\s\S]*?await onRefresh\(\)/,
    'a finished handover re-reads the deal',
  );
  for (const key of [
    'reuseDealDone',
    'reuseDealDoneNote',
    'reuseHandoverShowPin',
    'reuseHandoverPinNote',
    'reuseHandoverReceived',
    'reuseHandoverEnterPin',
    'reuseHandoverConfirm',
    'reuseHandoverCancel',
    'reuseHandoverWaitingBuyer',
    'reuseHandoverWaitingSeller',
    'reuseHandoverFailed',
    'reuseHandoverWorking',
    'reusePinWrong',
    'reusePinLocked',
    'reusePinNoPin',
  ]) {
    assert.match(strip, new RegExp(`t\\.${key}\\b`), `${key} must be translated`);
  }
});

test('the chat screen delegates the deal strip to the handover component', () => {
  const screen = read('screens/customer/reuse/ReuseChatThreadScreen.tsx');
  assert.match(screen, /<ReuseHandoverStrip/);
  assert.match(screen, /role=\{strip\.role\}/, 'the viewer side comes from the tested strip');
  assert.match(screen, /onRefresh=\{refreshStrip\}/);
  assert.match(
    screen,
    /const refreshStrip = async \(\) => \{\s+const next = await fetchDealStrip\(threadId, userId\);\s+setStrip\(next\.strip\);/,
  );
});

test('the property photo upload sends the byte size the presigner requires', () => {
  const photo = read('features/property/usePropertyPhoto.ts');
  assert.match(photo, /size_bytes:\s*bytes\.byteLength/, 'missing size_bytes failed validation');
  assert.match(
    photo,
    /'Content-Length':\s*String\(bytes\.byteLength\)/,
    'R2 checks the signed length',
  );
  assert.match(photo, /body:\s*bytes/, 'the decoded bytes are the PUT body');
});

test('the strip announces what it puts on screen, and its failures look like failures', () => {
  const strip = read('screens/customer/reuse/ReuseHandoverStrip.tsx');
  const styles = read('screens/customer/reuse/reuseSellerStyles.ts');
  const chat = read('screens/customer/reuse/ReuseChatThreadScreen.tsx');

  /*
   * Everything this component adds arrives *silently*: the PIN replaces a button, the
   * failure replaces nothing, the "waiting" line appears below the fold of a loop. A
   * reader with a screen reader got no reason to re-read the strip — the buyer tapped
   * "Show handover PIN" and heard nothing. Android reads a live region; iOS needs the
   * announcement spelled out, so both must be present.
   */
  assert.match(strip, /accessibilityLiveRegion=/, 'Android announces the change');
  assert.match(strip, /announceForAccessibility/, 'iOS needs the announcement, not the region');
  assert.match(strip, /accessibilityState=\{\{/, 'a disabled button says it is disabled');
  assert.match(strip, /accessibilityRole="alert"/, 'a failure is announced as a failure');

  /*
   * `WARM.cta` is Obsidian ink. Error copy drawn in it is indistinguishable from the
   * amount above it — which is how the whole strip shipped: "PIN galat hai" in the same
   * colour as the price. `WARM.danger` is `SURFACE_CREAM.dangerText`, 8.5:1 on the card.
   */
  assert.match(styles, /handoverError: \{[^}]*color: WARM\.danger/);
  assert.match(chat, /failed: \{\s+\.\.\.TYPOGRAPHY\.captionMin,\s+color: WARM\.danger/);
});
