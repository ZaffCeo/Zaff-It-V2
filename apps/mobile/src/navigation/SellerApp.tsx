/**
 * Seller (merchant) app.
 *
 * Six tabs — Today, Orders, Inventory, Khata, Ads, Store. This module imports
 * only the merchant tree, so a seller build contains no customer discovery, no
 * rider handover and no admin screens.
 *
 * ## The auth wall is real here
 *
 * Unlike the customer app, there is no guest mode: every merchant tab exposes
 * order data and money (khata, payouts). A signed-out or non-merchant session
 * gets the login screen and nothing else.
 *
 * ## Why the role is re-checked here
 *
 * The database already refuses a customer's reads through RLS, so this check is
 * not what protects the data. It is what stops a *signed-in customer* who
 * installs the seller APK from seeing an empty dashboard and reporting the app
 * as broken. Being told "this is the seller app, sign in with a shop account" is
 * a better answer than six blank tabs.
 */
import React, { Suspense, lazy } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAppStore } from '@/store/useAppStore';
import { StaffDock } from '@/core/navigation/docks/StaffDock';
import { ScreenSkeleton } from '@/shared/ui';

import { LoginOtpScreen } from '@/screens/customer/auth/LoginOtpScreen';
import { MerchantDashboardScreen } from '@/screens/merchant/MerchantDashboardScreen';
import { MerchantOrdersScreen } from '@/screens/merchant/MerchantOrdersScreen';
import { MerchantInventoryScreen } from '@/screens/merchant/MerchantInventoryScreen';
import { MerchantKhataScreen } from '@/screens/merchant/MerchantKhataScreen';
import { MerchantAdsScreen } from '@/screens/merchant/MerchantAdsScreen';
import { MerchantStoreScreen } from '@/screens/merchant/MerchantStoreScreen';

import type { MerchantStackParamList, MerchantTabParamList } from './types';

/*
 * The link screen is one button and one RPC, opened by a shopkeeper who has not
 * linked yet — once per shop, ever. Loading it lazily keeps that code out of the
 * customer build's cold start, where the merchant persona is only a switch away.
 */
const LinkShopScreen = lazy(async () => {
  const mod = await import('@/screens/merchant/LinkShopScreen');
  return { default: mod.LinkShopScreen };
});
const MerchantRegistrationScreen = lazy(async () => {
  const mod = await import('@/screens/merchant/MerchantRegistrationScreen');
  return { default: mod.MerchantRegistrationScreen };
});
const RazorpayCheckoutScreen = lazy(async () => {
  const mod = await import('@/screens/customer/cart/RazorpayCheckoutScreen');
  return { default: mod.RazorpayCheckoutScreen };
});

const MerchantTab = createBottomTabNavigator<MerchantTabParamList>();
const SellerStackNav = createNativeStackNavigator<MerchantStackParamList>();

/**
 * "Today" is the merchant's first screen. A shopkeeper opening the app in the
 * morning wants one question answered — what is today doing, and is anything
 * late? — before a list of individual orders.
 */
export const SellerTabs: React.FC = () => (
  <MerchantTab.Navigator
    tabBar={(props) => <StaffDock {...props} />}
    screenOptions={{ headerShown: false }}
  >
    <MerchantTab.Screen name="MerchantDashboard" options={{ title: 'Today' }}>
      {() => <MerchantDashboardScreen />}
    </MerchantTab.Screen>
    <MerchantTab.Screen name="MerchantOrders" options={{ title: 'Orders' }}>
      {() => <MerchantOrdersScreen />}
    </MerchantTab.Screen>
    <MerchantTab.Screen name="MerchantCatalog" options={{ title: 'Inventory' }}>
      {() => <MerchantInventoryScreen />}
    </MerchantTab.Screen>
    <MerchantTab.Screen name="MerchantKhata" options={{ title: 'Khata' }}>
      {() => <MerchantKhataScreen />}
    </MerchantTab.Screen>
    <MerchantTab.Screen name="MerchantAds" options={{ title: 'Ads' }}>
      {() => <MerchantAdsScreen />}
    </MerchantTab.Screen>
    <MerchantTab.Screen name="MerchantStore" options={{ title: 'Store' }}>
      {() => <MerchantStoreScreen />}
    </MerchantTab.Screen>
  </MerchantTab.Navigator>
);

export const SellerApp: React.FC = () => {
  const userId = useAppStore((s) => s.userId);
  /*
   * `roles`, not `role`. A granted role never enters the JWT, so `role` stays
   * `'customer'` for every approved shopkeeper — `SellerApp` was gating on the one
   * field that cannot hold the answer. `CustomerApp` already reads `roles` for its
   * Business tab; this is the same source, kept identical on purpose.
   */
  const roles = useAppStore((s) => s.roles);
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);

  const isMerchant = userId !== null && roles.includes('merchant');

  return (
    <SellerStackNav.Navigator screenOptions={{ headerShown: false }}>
      {/*
        Three doors, not two. Signed out or not onboarded → login. Signed in but
        not yet a merchant → `LinkShopScreen`, because that is a shop that exists
        in the database with no auth user attached (every seeded pilot shop), and
        sending them back to the login screen was a loop with no exit.
      */}
      {!hasCompletedOnboarding || userId === null ? (
        <SellerStackNav.Screen name="LoginOtp" component={LoginOtpScreen} />
      ) : !isMerchant ? (
        <SellerStackNav.Group>
          <SellerStackNav.Screen name="LinkShop">
            {() => (
              <Suspense fallback={<ScreenSkeleton back={false} />}>
                <LinkShopScreen />
              </Suspense>
            )}
          </SellerStackNav.Screen>
          <SellerStackNav.Screen name="MerchantRegister">
            {() => (
              <Suspense fallback={<ScreenSkeleton back={false} />}>
                <MerchantRegistrationScreen />
              </Suspense>
            )}
          </SellerStackNav.Screen>
        </SellerStackNav.Group>
      ) : (
        <SellerStackNav.Group>
          <SellerStackNav.Screen name="SellerTabs" component={SellerTabs} />
          <SellerStackNav.Screen name="RazorpayCheckout">
            {(props) => (
              <Suspense fallback={<ScreenSkeleton back={false} />}>
                <RazorpayCheckoutScreen {...props} />
              </Suspense>
            )}
          </SellerStackNav.Screen>
        </SellerStackNav.Group>
      )}
    </SellerStackNav.Navigator>
  );
};

export default SellerApp;
