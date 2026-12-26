/**
 * The deal strip: what a ReUse conversation shows above its composer.
 *
 * ## Why this is a module and not four `if`s in the screen
 *
 * The moment an offer is accepted is the only place in ReUse where money is agreed, and
 * the screen has three different truths to tell depending on who is looking:
 *
 *   * the **seller** with a pending offer can say yes, so the strip is an action;
 *   * the **buyer** with a pending offer cannot, so the same offer is a wait;
 *   * either party with a live deal sees the deal — never the offer again.
 *
 * Getting that wrong is how a buyer is shown an "Accept" button for their own offer, and
 * it is invisible in a screenshot because the button looks fine. So the decision lives
 * here, pure, with the server's rules copied rather than guessed:
 *
 *   * a deal beats an offer, always;
 *   * an offer is only actionable by the listing's seller;
 *   * nothing is actionable once the offer is not pending (accepted/declined/expired).
 */

export type ThreadParty = { buyer_id: string; seller_id: string };

/** A pending offer as the strip needs it: which row, and how much. */
export type PendingOffer = { id: string; amount_paise: number; status: string };

/**
 * A deal as the strip needs it: which row, how much, whether it is still held, and
 * for a rental the dates and deposit from `reuse_rentals` (migration 253).
 */
export type LiveDeal = {
  id: string;
  amount_paise: number;
  status: string;
  deal_kind?: string | null;
  deposit_paise?: number | null;
  starts_on?: string | null;
  days?: number | null;
};

export type DealRole = 'buyer' | 'seller' | 'none';

export type DealStrip =
  | { kind: 'none' }
  /** The seller can accept this offer. */
  | { kind: 'accept'; offerId: string; amountPaise: number }
  /** The buyer is waiting on the seller. */
  | { kind: 'waiting'; amountPaise: number }
  /** A deal exists for this conversation. */
  | {
      kind: 'deal';
      dealId: string;
      amountPaise: number;
      settled: boolean;
      /** Whose side of the handover the signed-in customer is on. */
      role: DealRole;
      /** `sale` or `rent`. A rental shows its dates and deposit beside the amount. */
      dealKind: string;
      depositPaise: number;
      startsOn: string | null;
      rentalDays: number | null;
    };

/** Which side of the conversation the signed-in customer is on. */
export function roleOf(
  thread: ThreadParty | null,
  userId: string | null,
): 'buyer' | 'seller' | 'none' {
  if (!thread || !userId) return 'none';
  if (thread.buyer_id === userId) return 'buyer';
  if (thread.seller_id === userId) return 'seller';
  return 'none';
}

/**
 * The one strip the screen should draw.
 *
 * `offer` and `deal` are what the queries returned — newest first is the caller's job, so
 * this takes the single row it should consider rather than a list it might mis-sort.
 */
export function dealStrip(input: {
  role: 'buyer' | 'seller' | 'none';
  offer: PendingOffer | null;
  deal: LiveDeal | null;
}): DealStrip {
  const { role, offer, deal } = input;

  if (deal) {
    return {
      kind: 'deal',
      dealId: deal.id,
      amountPaise: deal.amount_paise,
      /* `held` means "agreed, handover not confirmed yet" — no money moves in ReUse,
       * the customer pays at handover. `released` (both sides confirmed the handover)
       * and every other status (returned, cancelled…) are a finished story. */
      settled: deal.status !== 'held',
      role,
      dealKind: deal.deal_kind ?? 'sale',
      depositPaise: deal.deposit_paise ?? 0,
      startsOn: deal.starts_on ?? null,
      rentalDays: deal.days ?? null,
    };
  }

  if (!offer || offer.status !== 'pending') return { kind: 'none' };

  if (role === 'seller') {
    return { kind: 'accept', offerId: offer.id, amountPaise: offer.amount_paise };
  }
  if (role === 'buyer') {
    return { kind: 'waiting', amountPaise: offer.amount_paise };
  }
  return { kind: 'none' };
}

/** Is this strip an action the customer can take right now? */
export function isActionable(strip: DealStrip): boolean {
  return strip.kind === 'accept';
}

/** A handover PIN is exactly four digits; anything else is not a guess to send. */
export function pinLooksValid(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/** Why a handover RPC said no, in the three cases the customer can act on. */
export type HandshakeProblem = 'wrong' | 'locked' | 'no_pin' | 'generic';

/**
 * Map the database's `reason` to a message. `reuse_verify_handshake` and
 * `reuse_handshake_issue` return `{ ok: false, reason }` rather than raising, so the
 * screen never has to show a raw error string or guess from an HTTP code.
 */
export function handshakeProblem(reason: string | null | undefined): HandshakeProblem {
  if (reason === 'wrong') return 'wrong';
  if (reason === 'locked') return 'locked';
  if (reason === 'no_pin') return 'no_pin';
  return 'generic';
}
