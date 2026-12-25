/**
 * Cross-links: what a customer should be able to do next, given what they are
 * looking at right now.
 *
 * The rule that makes this worth a module instead of three hardcoded `navigate`
 * calls is the one in the test: **a link is only offered when the thing on the
 * other side already exists and actually helps.** No "coming soon" chips, no
 * vertical linking to itself, no invented route. A customer who taps one of these
 * must land in a working screen of another app inside Zaff-It.
 *
 * The pairs that survived that bar:
 *
 *   property → move      shifting is the next thing a new tenant buys
 *   property → reuse     the flat is empty; a cycle and a fridge are not
 *   reuse (heavy thing)  → move      nobody wants to carry a fridge on a scooter
 *   reuse (heavy thing)  → property  "kiraye ka ghar" is why the fridge is for sale
 *   food → reuse         a function needs 60 plates and 40 chairs, on rent
 *   food → property      a cloud kitchen needs a shop, not a flat
 *
 * Deliberately absent: Food → Property *residential* (a home listing does not sell
 * dinner), Property → Food (a plot does not make anyone hungry). A link that exists
 * to make a grid look fuller is an ad, and the customer pays for it in taps.
 *
 * Pure and alias-free: `node --test` imports it directly.
 */
import type { CustomerStackParamList } from '@/navigation/types';

import type { VerticalId } from './registry';

export type VerticalRoute = Extract<keyof CustomerStackParamList, 'Food' | 'ReUse' | 'Property'>;

export interface CrossLink {
  /** Stable id — used as the React key and to assert order in tests. */
  id: string;
  /** i18n key. Never a literal: four locales, one source. */
  labelKey: string;
  icon: string;
  route: VerticalRoute | 'ZaffMove';
  params?: Record<string, unknown>;
}

export interface CrossLinkContext {
  vertical: VerticalId;
  /** Property intent, when the customer is already inside one tab. */
  intent?: 'rent' | 'sale' | 'commercial';
  /** ReUse category slug, when the customer opened an item. */
  category?: string;
}

/**
 * Second-hand things someone cannot lift alone. These are the ReUse categories where
 * "shift karna hai" and "kiraye ka ghar" are the obvious next questions.
 */
const HEAVY_CATEGORIES = new Set(['furniture', 'appliances', 'kitchen']);

const MOVE: CrossLink = {
  id: 'move',
  labelKey: 'crossLinkMove',
  icon: 'car-outline',
  route: 'ZaffMove',
};

const REUSE_FURNITURE: CrossLink = {
  id: 'reuse-furniture',
  labelKey: 'crossLinkReuseFurniture',
  icon: 'repeat-outline',
  route: 'ReUse',
};

const PROPERTY_RENT: CrossLink = {
  id: 'property-rent',
  labelKey: 'crossLinkPropertyRent',
  icon: 'home-outline',
  route: 'Property',
  params: { intent: 'rent' },
};

const REUSE_PARTY: CrossLink = {
  id: 'reuse-party',
  labelKey: 'crossLinkReuseParty',
  icon: 'restaurant-outline',
  route: 'ReUse',
};

const PROPERTY_KITCHEN: CrossLink = {
  id: 'property-kitchen',
  labelKey: 'crossLinkPropertyKitchen',
  icon: 'storefront-outline',
  route: 'Property',
  params: { intent: 'commercial' },
};

/** Deterministic: same context in, same links in the same order, every render. */
export function crossLinksFor(context: CrossLinkContext): CrossLink[] {
  switch (context.vertical) {
    case 'property':
      /* A sale and a rental both end with somebody carrying furniture. Commercial
       * space is the one case with no home to furnish, so it gets no ReUse chip. */
      return context.intent === 'commercial' ? [MOVE] : [MOVE, REUSE_FURNITURE];
    case 'reuse': {
      const heavy = context.category !== undefined && HEAVY_CATEGORIES.has(context.category);
      return heavy ? [MOVE, PROPERTY_RENT] : [];
    }
    case 'food':
      return [REUSE_PARTY, PROPERTY_KITCHEN];
    default:
      return [];
  }
}
