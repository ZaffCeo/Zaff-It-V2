/**
 * Navigation param lists — the single import surface for route types.
 *
 * These lived in `RootNavigator.tsx`, so every screen that typed its own
 * `navigation` prop imported the navigator, which imports the screen: a cycle
 * per screen (22 of them, all `import type`, so runtime-safe but structurally
 * wrong). Route types belong to navigation, not to the thing that mounts the
 * routes.
 *
 * Each variant's root imports only its own list, so a customer build cannot
 * type-reference a seller route.
 */

import type { ZaffyScreen } from '@/integrations/ai/zaffy';
import type { ProductDetailInput } from '@zaff-it/shared/types';

export type RazorpayCheckoutParams =
  | {
      razorpayOrderId: string;
      amountPaise: number;
      currency: string;
      orderNumber: string;
      orderId: string;
      kind?: 'order' | 'pro' | 'ad';
      /** Tab to open on + any handle to fill (paymentPrefill.ts). */
      prefill?: import('@/integrations/razorpay/checkout').RazorpayPrefill;
    }
  | undefined;

export type CustomerStackParamList = {
  /**
   * Onboarding is a route in the customer stack, not a separate root navigator.
   * A first-run user sees it before the tabs; `CustomerApp` chooses which of the
   * two grids to mount, so the back stack never contains both.
   */
  SplashAndOnboarding: undefined;
  CustomerTabs: undefined;
  // Guest -> sign-in (only mounted for the customer role; merchants/riders/
  // admins keep the root-level login wall).
  LoginOtp: undefined;
  AddressBook: undefined;
  Wallet: undefined;
  ProductDetail: { productId?: string; product?: ProductDetailInput; storeId?: string } | undefined;
  OrderTracking: { orderId?: string } | undefined;
  UniversalSearch: { initialQuery?: string; initialStoreId?: string } | undefined;
  CategoryDeepDive: { category?: string } | undefined;
  /**
   * The Shop-by-Category screen opens on the tier it was asked for.
   *
   * Two callers pass it today: the home tier pills ("Explore all" keeps the
   * customer's choice) and deep links — `zaffit://shop?tier=same-day` — which is
   * how a WhatsApp share of "Same Day" lands somewhere sensible instead of on a
   * screen that ignores the word.
   */
  ShopByCategory: { tier?: 'kwick' | 'same-day' } | undefined;
  StoreDetail: { storeId: string; storeName?: string } | undefined;
  NotificationCenter: undefined;
  RequestIt: { initialRequest?: string } | undefined;
  VipConcierge: undefined;
  /**
   * `fromScreen` is what makes a chat reply concrete: "yeh le lo" on the
   * product screen means THAT product. Optional because chat is also opened
   * from the tab bar, where there is no specific context worth claiming.
   */
  ZaffyChat: { initialQuery?: string; fromScreen?: ZaffyScreen } | undefined;
  ShoppingList: undefined;
  RazorpayCheckout: RazorpayCheckoutParams;
  RatingTip: { orderId: string } | undefined;
  Invite: undefined;
  Pro: undefined;
  ZaffId: undefined;
  Laundry: undefined;
  Medicine: undefined;
  /** Zaff Food — the inbuilt food mini app home, kitchen menus and combos. */
  Food: undefined;
  /** Zaff-It Partner onboarding for new restaurants and cloud kitchens. */
  FoodPartner: undefined;
  /**
   * Zaff ReUse — neighbours' items to buy, rent or list.
   *
   * `listingId` is how a card on the Home rail opens the thing it shows: the rail is
   * a preview, and tapping a cycle there should put the offer sheet for that cycle in
   * front of the customer, not drop them at the top of a grid to hunt for it again.
   */
  ReUse: { listingId?: string } | undefined;
  /**
   * Zaff Property — the third vertical, with its own tables and its own route.
   *
   * Not a tab inside ReUse: a rental is a months-long relationship and a sale is a
   * contract, so the filters and the money lines are different (deposit and
   * brokerage are separate asks, not a price).
   */
  Property: { listingId?: string; intent?: 'rent' | 'sale' | 'commercial' } | undefined;
  /**
   * One ReUse conversation. The title travels with the route so the header can name the
   * thing being discussed before a single message has loaded — a chat screen headed
   * "Chat" makes the customer open it to find out who they are talking to.
   */
  ReUseChat: { threadId: string; listingTitle: string };
  Services: undefined;
  ServiceJobs: undefined;
  /**
   * The three Explore verticals. Each is a full screen of its own because Move
   * quotes a trip, Pros lists people and Meds uploads a prescription — cramming
   * them into one scroll is what made the old hub a menu instead of a product.
   */
  ZaffMove: { pickup?: string; drop?: string } | undefined;
  ZaffPros: { kind?: string } | undefined;
  ZaffMeds: undefined;
  MerchantRegister: undefined;
};

export type CustomerTabParamList = {
  HomeTab: undefined;
  ExploreTab: undefined;
  TrackingTab: { orderId?: string } | undefined;
  CartTab: undefined;
  AccountTab: undefined;
  /**
   * The merchant console, as a sixth tab.
   *
   * Registered only when the signed-in person holds the merchant role — see
   * `CustomerTabs`. Declared here unconditionally because the param list is the
   * type of the navigator, not of a particular user's tab bar; a customer build
   * simply never registers the route.
   */
  BusinessTab: undefined;
};

/**
 * Staff stacks.
 *
 * The seller and rider apps are a login wall in front of their tabs, so the
 * stack has exactly two routes.
 */
export type MerchantStackParamList = {
  LoginOtp: undefined;
  /** Signed in, but the account is not attached to a shop yet. */
  LinkShop: undefined;
  MerchantRegister: undefined;
  SellerTabs: undefined;
  RazorpayCheckout: RazorpayCheckoutParams;
};

export type RiderStackParamList = {
  LoginOtp: undefined;
  RiderTabs: undefined;
  /*
   * Signed in, but `my_roles()` has no `rider`. Reached instead of bouncing back
   * to LoginOtp — that bounce was an infinite loop for a rider whose account had
   * not been approved yet.
   */
  RiderApplication: undefined;
  /** Rider-only Zaffy chat: read-only tasks and payout questions. */
  RiderZaffy: undefined;
  /** Laundry board (259): claim pickups, mark picked up / delivered. */
  RiderLaundry: undefined;
};

export type MerchantTabParamList = {
  MerchantDashboard: undefined;
  MerchantOrders: undefined;
  MerchantAds: undefined;
  MerchantCatalog: undefined;
  MerchantKhata: undefined;
  MerchantStore: undefined;
};

export type RiderTabParamList = {
  RiderDuty: undefined;
  /**
   * Handover verification, split out from `RiderEarnings`.
   *
   * The route names were honest about the dock and wrong about the screens:
   * `RiderEarnings` rendered the OTP handover screen and `RiderProfile` rendered
   * KYC, so the tab labelled "Earnings" (cash icon, drawn since the dock was
   * built) had no earnings screen behind it. Two separate concerns, two routes.
   */
  RiderHandover: undefined;
  RiderEarnings: undefined;
  RiderProfile: undefined;
};

export type AdminTabParamList = {
  AdminApprovals: undefined;
  AdminRadar: undefined;
  AdminCatalog: undefined;
  AdminMerchants: undefined;
  AdminVault: undefined;
  AdminCoinVault: undefined;
  AdminGeofence: undefined;
};
