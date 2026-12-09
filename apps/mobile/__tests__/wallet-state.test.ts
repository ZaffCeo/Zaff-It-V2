/**
 * The wallet must never show a customer money they do not have.
 *
 * ── THE BUG THIS PINS ───────────────────────────────────────────────────────
 * `WalletScreen` mounted a signed-in customer at `balance: 425` and
 * `ledger: SEED_LEDGER`, where the seed rows were five invented transactions:
 * "Order #ZAF-84291 delivered", "Photo review bonus", "Referral — Suresh joined",
 * "₹10 OFF redeemed".
 *
 * The live path underneath was correct, so the bug only existed between mount and
 * the first successful RPC — a window of a few hundred milliseconds on wifi and
 * several seconds on the 3G that Makrana actually has. That is precisely long
 * enough for a customer to read a number, believe it, and plan a purchase around
 * it. A crash announces itself; this does not.
 *
 * ── WHY THE TESTS LOOK LIKE THIS ────────────────────────────────────────────
 * The fix is entirely in the *initial* state, which is the easiest kind of code to
 * regress: nobody edits a `useState` default on purpose, they copy a neighbouring
 * one. So the assertions are about the shape of the state rather than the widget —
 * `null`, never a number; `[]`, never seed rows — and they would fail if anyone
 * reintroduced a default that lies.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { initialWalletState, displayCoins, visibleLedger, shouldOfferRetry } = await import(
  '../src/screens/customer/account/walletState.ts'
);

test('a signed-in wallet starts at unknown, not at a number', () => {
  const state = initialWalletState(false);
  assert.equal(state.balance, null, 'a fresh signed-in balance must be null, never a number');
  assert.equal(state.lifetime, null);
  assert.equal(state.summaryState, 'loading');
  assert.equal(state.isGuest, false);
});

test('a signed-in wallet never mounts with seed rows', () => {
  const state = initialWalletState(false);
  assert.deepEqual(state.ledger, [], 'the passbook must start empty');
  assert.notEqual(
    state.ledgerState,
    'ready',
    'an unloaded passbook must not claim to be ready — that is how seed rows reached the UI',
  );
});

test('a guest zero is a fact, so a guest may mount at zero', () => {
  const state = initialWalletState(true);
  assert.equal(state.balance, 0, 'a guest genuinely has no coins — zero is honest here');
  assert.equal(state.lifetime, 0);
  // And their passbook is genuinely empty, so it is allowed to be "ready".
  assert.equal(state.ledgerState, 'ready');
  assert.equal(state.summaryState, 'ready');
});

test('the guest and signed-in paths cannot be confused for one another', () => {
  const guest = initialWalletState(true);
  const member = initialWalletState(false);
  assert.notDeepEqual(guest, member);
  // The distinguishing property is `null` vs `0`, which is the whole point:
  // "we do not know" and "you have none" must never be the same value.
  assert.equal(guest.balance, 0);
  assert.equal(member.balance, null);
});

test('displayCoins refuses to turn "unknown" into a digit', () => {
  assert.equal(displayCoins(null), null, 'null must stay null so the caller renders a skeleton');
  assert.equal(displayCoins(0), '0');
  assert.equal(displayCoins(425), '425');
});

test('the passbook renders rows only when the load actually succeeded', () => {
  const rows = [{ id: 'e1' }, { id: 'e2' }];
  assert.deepEqual(visibleLedger('loading', rows), [], 'loading must show nothing');
  assert.deepEqual(visibleLedger('error', rows), [], 'a failed load must show nothing');
  assert.deepEqual(visibleLedger('ready', rows), rows, 'a successful load shows the rows');
});

test('retry is offered only for a real failure, not for slow', () => {
  assert.equal(shouldOfferRetry('loading'), false, 'still loading is not an error');
  assert.equal(shouldOfferRetry('error'), true);
  assert.equal(shouldOfferRetry('ready'), false);
});
