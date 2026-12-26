/**
 * Every string the pill says, derived in one place.
 *
 * ## Why not inline the copy in the components
 *
 * Three of the pill's four strings are *decided*, not written: the count needs
 * singular/plural, the status line depends on whether the total is confirmed, being
 * re-checked, cached offline, or blocked by an unavailable item, and the
 * accessibility label is a sentence assembled out of all of them. Spread across
 * five components that logic becomes five chances to ignore the offline state —
 * which is precisely the bug the brief calls out ("do not claim checkout is ready
 * while offline"). Here it is a pure function with a test per status.
 *
 * ## Why the dictionary is passed in, not imported
 *
 * The caller already holds a `t` from `getTranslation(language)`. Taking the six
 * keys it needs as an argument keeps this module free of the i18n barrel — so a
 * node test can feed it English, Hinglish or a fixture with a `{n}` placeholder and
 * assert the sentence, without pulling React or the locale files into the test.
 */

/** How much the pill can vouch for its own total. */
export type PillStatus =
  /** The server has priced this exact basket. */
  | 'verified'
  /** A quote is in flight, or the basket changed since the last one. */
  | 'syncing'
  /** No connection: the total is the last cached quote. */
  | 'offline'
  /** Nothing is in flight, but the basket cannot be checked out as it stands. */
  | 'blocked';

/**
 * The glyph the status disc shows, which must agree with the words beside it.
 *
 * Measured on the export: the disc painted a **green tick** while the status line
 * read "Checking…", because the disc's base style was the verified ink and only
 * `blocked` / `offline` overrode it. A tick is the pill's claim that the server
 * has priced this basket; on a basket whose quote is still in flight it is a
 * claim the pill cannot make, in colour rather than words.
 */
export function pillStatusGlyph(
  status: PillStatus,
): 'checkmark' | 'time-outline' | 'cloud-offline-outline' | 'alert' {
  switch (status) {
    case 'verified':
      return 'checkmark';
    case 'offline':
      return 'cloud-offline-outline';
    case 'blocked':
      return 'alert';
    case 'syncing':
    default:
      return 'time-outline';
  }
}

/** The six dictionary keys the pill reads. */
export interface PillCopyDictionary {
  itemsInCart: string;
  itemsInCartOne: string;
  navBasket: string;
  cartPillVerified: string;
  cartPillSyncing: string;
  cartPillOffline: string;
  /** Contains `{n}`. */
  cartPillUnavailable: string;
  /** "Free delivery unlocked". */
  cartPillFreeDelivery: string;
  /** Contains `{amount}`: "Add ₹40 for free delivery". */
  cartPillAddForFree: string;
  /** Contains `{amount}`: "Add ₹120 for minimum order". */
  cartPillMinShort: string;
  /** "Tap to review basket". */
  cartPillReview: string;
  /** Accessibility label for the CTA. */
  a11yOpenBasket: string;
}

export interface PillLabels {
  /** "3 Items" / "1 Item". */
  countLabel: string;
  /** "Prices checked" · "Checking prices…" · "Saved basket · offline" · "2 unavailable". */
  statusLabel: string;
  /** Which ink the status line paints itself in. */
  status: PillStatus;
  /** "Basket". */
  ctaLabel: string;
  /** "Open basket". */
  ctaA11yLabel: string;
  /** The whole pill, read out as one sentence. */
  a11yLabel: string;
}

/**
 * Builds the pill's copy.
 *
 * `unavailableCount` wins over the connectivity status: an item that cannot be
 * bought is a *fact about the basket*, and it stays true whatever the network is
 * doing. Saying "offline" while two lines are sold out would hide the thing the
 * customer has to fix.
 */
export function buildPillLabels(input: {
  copy: PillCopyDictionary;
  itemCount: number;
  /** Already formatted by the caller, e.g. "₹324". */
  totalLabel: string;
  status: PillStatus;
  /** Lines the server reported as unavailable. */
  unavailableCount?: number;
  /**
   * Delivery progress, when the zone has a free-delivery threshold.
   *
   * Only consulted while the total is `verified`: a "add ₹40" claim built on a
   * total nobody has checked is worse than saying nothing, and an offline basket
   * must keep saying it is offline.
   */
  freeDelivery?: { unlocked: boolean; remainingLabel?: string };
  /**
   * How far the basket is from the shop's minimum order, already formatted.
   *
   * `blocked` used to print "Checking prices…", which is a *wait* message for a
   * state that needs the customer to *do* something: the dot next to it was
   * already the warning ink, so the colour said "attention" and the words said
   * "hold on". Below the minimum the shortfall is known and worth naming; any
   * other block (a closed shop, an invalid line) gets "Tap to review basket".
   */
  minShortfallLabel?: string;
}): PillLabels {
  const { copy, itemCount, totalLabel } = input;
  const unavailable = Math.max(0, Math.trunc(input.unavailableCount ?? 0));
  const count = Math.max(0, Math.trunc(itemCount));

  const countLabel = `${count} ${count === 1 ? copy.itemsInCartOne : copy.itemsInCart}`;

  let status: PillStatus = input.status;
  let statusLabel: string;
  if (unavailable > 0) {
    status = 'blocked';
    statusLabel = copy.cartPillUnavailable.replace('{n}', String(unavailable));
  } else {
    switch (input.status) {
      case 'verified':
        /* Free delivery is the more useful fact once the money is confirmed: it
           tells the customer whether to add one more line. `{amount}` is already
           formatted by the caller — this module never does rupee arithmetic. */
        if (input.freeDelivery) {
          statusLabel = input.freeDelivery.unlocked
            ? copy.cartPillFreeDelivery
            : copy.cartPillAddForFree.replace('{amount}', input.freeDelivery.remainingLabel ?? '');
        } else {
          statusLabel = copy.cartPillVerified;
        }
        break;
      case 'offline':
        statusLabel = copy.cartPillOffline;
        break;
      case 'blocked':
        /* Nothing is wrong with the network and nothing is unavailable — the
           basket is short of the shop's minimum, a line is invalid, or the shop
           is shut. Never "checking": nothing is in flight. */
        statusLabel = input.minShortfallLabel
          ? copy.cartPillMinShort.replace('{amount}', input.minShortfallLabel)
          : copy.cartPillReview;
        break;
      case 'syncing':
      default:
        statusLabel = copy.cartPillSyncing;
        break;
    }
  }

  return {
    countLabel,
    statusLabel,
    status,
    ctaLabel: copy.navBasket,
    ctaA11yLabel: copy.a11yOpenBasket,
    /*
     * One sentence, read by a screen reader in place of four separate nodes.
     * The money goes last because it is the part a listener can drop if they are
     * in a hurry, and the basket size is the part they cannot.
     */
    a11yLabel: `${countLabel}, ${totalLabel}. ${statusLabel}`,
  };
}
