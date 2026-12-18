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

/** A deal as the strip needs it: which row, how much, and whether it is still held. */
export type LiveDeal = { id: string; amount_paise: number; status: string };

export type DealStrip =
  | { kind: 'none' }
  /** The seller can accept this offer. */
  | { kind: 'accept'; offerId: string; amountPaise: number }
  /** The buyer is waiting on the seller. */
  | { kind: 'waiting'; amountPaise: number }
  /** A deal exists for this conversation. */
  | { kind: 'deal'; dealId: string; amountPaise: number; settled: boolean };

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
      /* `held` is the one state where the money is still waiting on a handshake; every
       * other status (released, returned, cancelled…) is a finished story. */
      settled: deal.status !== 'held',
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
