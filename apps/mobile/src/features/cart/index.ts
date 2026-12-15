/**
 * The cart feature's public door.
 *
 * ## Why a barrel, and why only one
 *
 * `docs/ENGINEERING_STANDARD.md` asks for feature-owned logic behind a stable
 * boundary. The cart did not have one: its maths lived in `core/cart`, its state in
 * `store/useAppStore`, its planner loose in `features/cart/`, and its UI in screens.
 * That is why multi-store wiring — which the founder calls the biggest promise of the
 * product — has stayed pending while every other rail shipped: touching "the cart"
 * meant touching four places, so each attempt felt one refactor too risky to start.
 *
 * This file is the contract. Outside code imports from here:
 *
 *     import { planFulfilment, type FulfilmentPlan } from '@/features/cart';
 *
 * and never reaches into `logic/` directly, so the planner can change shape without
 * a screen knowing. Nothing is re-exported that is not genuinely part of the cart's
 * promise: a barrel that re-exports everything is just a second `index` of the same
 * tangle.
 *
 * ## What is deliberately not here yet
 *
 * `useCart`, the quote and the flight bus still live where they were built
 * (`core/cart`, `store/useAppStore`). Moving them is the next slice of the multi-store
 * work, and it is a move with tests behind it, not a rename — the store is imported by
 * nearly every screen and a broken import there is a blank app.
 */

export { groupCartByStore } from './logic/cartStores.ts';
export type { CartStoreGroup } from './logic/cartStores.ts';

export {
  MAX_PICKUP_SPREAD_KM,
  MAX_PICKUPS_PER_RIDER,
  basketIsAccountedFor,
  distanceKm,
  planFulfilment,
  plannedStoreIds,
} from './logic/multiStorePlan.ts';

export type {
  BasketLine,
  BasketStore,
  FulfilmentPlan,
  PlanCaveat,
  PlanLeg,
  PlanMode,
} from './logic/multiStorePlan.ts';
