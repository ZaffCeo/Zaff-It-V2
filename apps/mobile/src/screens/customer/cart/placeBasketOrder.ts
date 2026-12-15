/**
 * One tap, one basket — even when the platform splits it into packs.
 *
 * A basket that spans shops becomes one order per shop (each shop packs its own
 * lines, and each pack has its own seller to pay). The customer does not see
 * that split: they press one button. This module owns the "press one button"
 * part — the loop, the stopping rule and the celebration — so the screen keeps
 * its turn on layout.
 *
 * The rule that matters: **stop at the first refusal.** If the second pack is
 * refused (stock, price change, out of zone) the first pack's order already
 * exists and has been paid for or reserved; continuing would charge for a basket
 * the customer cannot receive in full. A partial order the customer can cancel is
 * recoverable; a silent double charge is not.
 */
import type { CartStoreGroup } from '@/features/cart';

export interface PlaceBasketResult {
  /** Packs that became orders. */
  placed: number;
  /** True when a pack was refused — the loop stopped there. */
  stopped: boolean;
}

export async function placeBasketFlow(
  groups: ReadonlyArray<CartStoreGroup>,
  placeOne: (group: CartStoreGroup, isLast: boolean) => Promise<{ ok: boolean }>,
): Promise<PlaceBasketResult> {
  let placed = 0;
  for (let index = 0; index < groups.length; index += 1) {
    const isLast = index === groups.length - 1;
    const result = await placeOne(groups[index], isLast);
    if (!result.ok) return { placed, stopped: true };
    placed += 1;
  }
  return { placed, stopped: false };
}
