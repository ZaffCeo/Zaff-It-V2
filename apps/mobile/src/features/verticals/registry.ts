/**
 * The three verticals, declared once as data.
 *
 * ReUse, Food and Property are separate apps inside Zaff-It — separate routes,
 * separate tables, separate vocabulary. Today they live in one binary; the plan is
 * that a good one can later ship standalone. The cheapest way to keep that door
 * open is to stop re-stating "what a vertical is" in every screen and let this file
 * be the single answer.
 *
 * The test next to it checks the registry against the migrations on disk, so a table
 * rename that forgets the registry (or the reverse) fails CI. That is the difference
 * between an architecture note and an architecture.
 *
 * `money` is the honest field, not decoration: `none` means no rupya of the
 * customer's ever sits with Zaff in that app — the promise the screens, the SQL
 * comments and the i18n copy all repeat.
 */
import type { CustomerStackParamList } from '@/navigation/types';

export type VerticalId = 'food' | 'reuse' | 'property';

export interface VerticalDefinition {
  id: VerticalId;
  /** The customer-stack route that opens this app. */
  route: keyof CustomerStackParamList;
  /** Every table this vertical owns starts with this. Nothing else may. */
  tablePrefix: 'food_' | 'reuse_' | 'property_';
  /** Translation key for the app's name, shown on its entry card and header. */
  nameKey: string;
  /** Ionicons glyph used by the home index and cross-links. */
  icon: string;
  money: 'none' | 'checkout';
}

export const VERTICALS: Record<VerticalId, VerticalDefinition> = {
  food: {
    id: 'food',
    route: 'Food',
    tablePrefix: 'food_',
    nameKey: 'homeFoodTitle',
    icon: 'fast-food-outline',
    /* Dishes go into the normal cart and the normal checkout — the money that moves
     * is an order's, not a kitchen's. */
    money: 'checkout',
  },
  reuse: {
    id: 'reuse',
    route: 'ReUse',
    tablePrefix: 'reuse_',
    nameKey: 'reuseTitle',
    icon: 'repeat-outline',
    /* Cash at handover, agreed between two people. `held` is a deal state, not escrow. */
    money: 'none',
  },
  property: {
    id: 'property',
    route: 'Property',
    tablePrefix: 'property_',
    nameKey: 'propertyBadge',
    icon: 'home-outline',
    /* Deposit goes to the owner, brokerage to the broker; a visit lead costs nothing. */
    money: 'none',
  },
};

export const VERTICAL_LIST: readonly VerticalDefinition[] = Object.values(VERTICALS);

/** The vertical a customer route belongs to, if any. */
export function verticalForRoute(route: string): VerticalDefinition | null {
  return VERTICAL_LIST.find((vertical) => vertical.route === route) ?? null;
}
