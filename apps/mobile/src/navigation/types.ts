/**
 * Navigation param lists — the single import surface for route types.
 *
 * These lived in `RootNavigator.tsx`, so every screen that typed its own
 * `navigation` prop imported the navigator, which imports the screen: a cycle
 * per screen (22 of them, all `import type`, so runtime-safe but structurally
 * wrong). Route types belong to navigation, not to the thing that mounts the
 * routes.
 *
 * `RootNavigator.tsx` re-exports all of these, so existing imports keep working
 * while new code imports from here.
 */

import type { ZaffyScreen } from '@/integrations/ai/zaffy';
import type { ProductDetailInput } from '@zaff-it/shared/types';

export type RootStackParamList = {
  SplashAndOnboarding: undefined;
  LoginOtp: undefined;
  CustomerRoot: undefined;
  MerchantRoot: undefined;
  RiderRoot: undefined;
  AdminRoot: undefined;
};

export type CustomerStackParamList = {
  CustomerTabs: undefined;
  // Guest -> sign-in (only mounted for the customer role; merchants/riders/
  // admins keep the root-level login wall).
  LoginOtp: undefined;
  AddressBook: undefined;
  Wallet: undefined;
  ProductDetail: { product?: ProductDetailInput } | undefined;
  OrderTracking: { orderId?: string } | undefined;
  UniversalSearch: { initialQuery?: string; initialStoreId?: string } | undefined;
  CategoryDeepDive: { category?: string } | undefined;
  ShopByCategory: undefined;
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
  RazorpayCheckout: { razorpayOrderId: string; amountPaise: number; currency: string; orderNumber: string; orderId: string } | undefined;
  RatingTip: { orderId: string } | undefined;
  Invite: undefined;
  Pro: undefined;
  ZaffId: undefined;
  Laundry: undefined;
  Medicine: undefined;
  Services: undefined;
  ServiceJobs: undefined;
  MerchantRegister: undefined;
};

export type CustomerTabParamList = {
  HomeTab: undefined;
  ExploreTab: undefined;
  TrackingTab: { orderId?: string } | undefined;
  CartTab: undefined;
  AccountTab: undefined;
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
  RiderEarnings: undefined;
  RiderProfile: undefined;
};

export type AdminTabParamList = {
  AdminApprovals: undefined;
  AdminRadar: undefined;
  AdminCatalog: undefined;
  AdminMerchants: undefined;
  AdminVault: undefined;
  AdminGeofence: undefined;
};
