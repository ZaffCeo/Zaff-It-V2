/**
 * Substitution: what may be offered, and what may never happen without consent.
 *
 * The rule the founder gave is the rule this file encodes: **never substitute without
 * appropriate consent**. So the engine has no "apply" function. It produces *offers*,
 * each carrying the exact price difference, and a separate `recordConsent` produces the
 * only artifact that can authorise a swap — one a customer created, with a timestamp and
 * a channel.
 *
 * That shape is deliberate. If `evaluateSubstitutions` could also mutate an order, some
 * future caller would eventually use it for the happy path and a bag would arrive with
 * the wrong brand in it.
 *
 * ## What counts as a reasonable offer
 *
 *   - in stock, or it is not an offer (offering a sold-out alternative is a second
 *     disappointment)
 *   - same category, because "we are out of Amul butter, here is a battery" is not a
 *     substitution
 *   - **the price delta is always shown**, and never hidden inside "similar item"
 *   - a cheaper or equal swap is a *suggestion*; a more expensive one is still legal
 *     (pack sizes differ) but is marked `needsExplicitApproval` so no UI can one-tap it
 *
 * ## What is not here
 *
 * No ranking by margin, no "push the sponsored alternative". The customer is already
 * having a small bad moment; the only correct ordering is closeness to what they chose.
 */

export interface SubstitutionCandidate {
  product_id: string;
  name: string;
  category_name?: string | null;
  unit_label?: string | null;
  selling_price_paise: number;
  available_to_sell: number;
}

export interface SubstitutionOffer {
  product_id: string;
  name: string;
  /** Positive means the customer pays more; negative means less. Never zero silently. */
  price_delta_paise: number;
  same_category: boolean;
  same_unit: boolean;
  /** True when the customer must confirm consciously, e.g. because it costs more. */
  needs_explicit_approval: boolean;
  reason: 'same_category' | 'same_unit_only';
}

export interface SubstitutionRequest {
  original: SubstitutionCandidate & { selling_price_paise: number };
  candidates: readonly SubstitutionCandidate[];
  limit?: number;
}

/**
 * Return the offers a customer may be shown, closest first.
 *
 * Closeness is: same category and same unit > same category > same unit. Within a tier,
 * the smallest price difference wins — which is also the most honest ordering, since a
 * bigger pack is a real (but different) choice.
 */
export function evaluateSubstitutions(request: SubstitutionRequest): SubstitutionOffer[] {
  const { original, candidates, limit = 5 } = request;
  const originalCategory = (original.category_name ?? '').trim().toLowerCase();
  const originalUnit = (original.unit_label ?? '').trim().toLowerCase();

  const offers: SubstitutionOffer[] = [];
  for (const candidate of candidates) {
    if (candidate.product_id === original.product_id) continue;
    if (Number(candidate.available_to_sell) <= 0) continue;

    const category = (candidate.category_name ?? '').trim().toLowerCase();
    const unit = (candidate.unit_label ?? '').trim().toLowerCase();
    const sameCategory = originalCategory.length > 0 && category === originalCategory;
    const sameUnit = originalUnit.length > 0 && unit === originalUnit;

    // A candidate with neither signal is not a substitute, it is a different product.
    if (!sameCategory && !sameUnit) continue;

    const delta = Number(candidate.selling_price_paise) - Number(original.selling_price_paise);
    offers.push({
      product_id: candidate.product_id,
      name: candidate.name,
      price_delta_paise: delta,
      same_category: sameCategory,
      same_unit: sameUnit,
      needs_explicit_approval: delta > 0,
      reason: sameCategory ? 'same_category' : 'same_unit_only',
    });
  }

  return offers
    .sort((a, b) => {
      const tier = (offer: SubstitutionOffer): number =>
        (offer.same_category ? 0 : 2) + (offer.same_unit ? 0 : 1);
      return (
        tier(a) - tier(b) ||
        Math.abs(a.price_delta_paise) - Math.abs(b.price_delta_paise) ||
        a.name.localeCompare(b.name)
      );
    })
    .slice(0, limit);
}

export interface ConsentRecord {
  order_id: string;
  original_product_id: string;
  replacement_product_id: string;
  price_delta_paise: number;
  /** Who said yes. Only a customer may authorise a substitution. */
  approved_by: 'customer';
  channel: 'app_push' | 'in_app' | 'call';
  approved_at: string;
}

/**
 * The only way a swap may be authorised.
 *
 * `approved_by` is typed as the literal `'customer'` rather than a string on purpose: a
 * seller or rider "approving" a substitution is not consent, and the type should refuse
 * to compile any code that tries.
 */
export function recordConsent(input: {
  orderId: string;
  originalProductId: string;
  replacementProductId: string;
  priceDeltaPaise: number;
  channel: ConsentRecord['channel'];
  now?: Date;
}): ConsentRecord {
  return {
    order_id: input.orderId,
    original_product_id: input.originalProductId,
    replacement_product_id: input.replacementProductId,
    price_delta_paise: input.priceDeltaPaise,
    approved_by: 'customer',
    channel: input.channel,
    approved_at: (input.now ?? new Date()).toISOString(),
  };
}

/** A refund is always a valid answer to "your item is unavailable". */
export function refundInsteadOfSubstitution(orderId: string, productId: string): ConsentRecord {
  return {
    order_id: orderId,
    original_product_id: productId,
    replacement_product_id: productId,
    price_delta_paise: 0,
    approved_by: 'customer',
    channel: 'in_app',
    approved_at: new Date().toISOString(),
  };
}
