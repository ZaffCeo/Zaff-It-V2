/**
 * What the wallet is allowed to show, and when.
 *
 * ## The bug this module exists to make impossible
 *
 * `WalletScreen` used to open at `balance: 425` and `ledger: SEED_LEDGER` for any
 * signed-in customer. The live path underneath was good — `get_z_coin_summary()`
 * is `SECURITY DEFINER` and `auth.uid()`-scoped, the ledger read is 14 rows with a
 * staleness guard — but the first paint of a *money* screen said 425 coins and
 * listed five orders the customer never placed ("Order #ZAF-84291 delivered",
 * "Referral — Suresh joined", "₹10 OFF redeemed").
 *
 * That is worse than a crash. A crash is obviously broken; a plausible fabricated
 * balance is believed. Someone opens the wallet before checkout, sees four hundred
 * coins they do not have, assumes the discount applies, and finds out at payment.
 *
 * ## The rule, in one line
 *
 * **A signed-in wallet starts at "unknown", never at a number.**
 *
 * `unknown` renders as a skeleton, not as `0` — because `0` is also a claim
 * ("you have no coins"), and for a fraction of a second after mount we do not
 * know that either. The three states a balance can honestly be in are:
 *
 *   - `loading` — we asked, we have not heard back. Show shimmer.
 *   - `ready`   — we asked and the server answered. Show the number.
 *   - `error`   — we asked and it failed. Say so, offer a retry.
 *
 * A guest is a fourth case and it is not "loading": there is no account to read,
 * so guest zero is a *fact*, not a guess, and an empty passbook is correct.
 *
 * ## Why this is a function with tests instead of three `useState` initialisers
 *
 * The initial state is the whole fix, and it is exactly the kind of thing that
 * regresses silently: someone adds a new screen, copies the old initialiser, and
 * the fabricated 425 comes back on a different surface. `initialWalletState()` is
 * pure, so a test can assert the signed-in path never produces a number.
 */

/** Where a piece of wallet data stands, in the only three states that are honest. */
export type WalletLoadState = 'loading' | 'ready' | 'error';

export interface WalletInitialState {
  /**
   * Coins the customer can spend — `null` until the server says otherwise.
   *
   * `null` is not zero. Zero is a statement about the account; null is a
   * statement about us, and the UI must render it differently.
   */
  balance: number | null;
  /** Lifetime earned coins (drives tiers). Same null rule. */
  lifetime: number | null;
  /** Passbook rows — empty until real rows arrive, never seeded. */
  ledger: readonly never[];
  /** Whether the passbook can be trusted as a statement yet. */
  ledgerState: WalletLoadState;
  /** Whether the balance/tier card can be trusted yet. */
  summaryState: WalletLoadState;
  /**
   * True when this is a guest, which is the one case where zero is a fact
   * rather than a guess. Kept explicit so callers do not have to re-derive it
   * from two nulls.
   */
  isGuest: boolean;
}

/**
 * The only values the wallet may mount with.
 *
 * `isGuest` must be passed, not defaulted: a caller that forgets it should fail
 * to compile rather than silently guess that a signed-in user is a guest (which
 * would show them a trustworthy-looking zero, the opposite error and just as
 * wrong).
 */
export function initialWalletState(isGuest: boolean): WalletInitialState {
  if (isGuest) {
    return {
      balance: 0,
      lifetime: 0,
      ledger: [],
      // A guest's passbook genuinely is empty, and saying so is honest.
      ledgerState: 'ready',
      summaryState: 'ready',
      isGuest: true,
    };
  }
  return {
    balance: null,
    lifetime: null,
    ledger: [],
    ledgerState: 'loading',
    summaryState: 'loading',
    isGuest: false,
  };
}

/** What to show where a number would go. `null` → the caller's skeleton. */
export function displayCoins(value: number | null): string | null {
  return value === null ? null : String(value);
}

/**
 * The passbook rows a screen may render.
 *
 * Returns `[]` while loading and on error, so a `SEED_LEDGER`-shaped mistake
 * cannot reach the UI by passing the wrong prop. If there is nothing truthful to
 * show, this shows nothing.
 */
export function visibleLedger<T>(state: WalletLoadState, rows: readonly T[]): readonly T[] {
  return state === 'ready' ? rows : [];
}

/** True when the screen should render its "could not load" affordance. */
export function shouldOfferRetry(state: WalletLoadState): boolean {
  return state === 'error';
}
