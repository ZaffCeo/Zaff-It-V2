/**
 * Customer app — tabs, stack and root.
 *
 * Extracted from the omnibus `RootNavigator` so a customer build imports only
 * the customer tree. That file statically imported `AdminTabs`, `MerchantTabs`
 * and `RiderTabs`, so every customer APK carried 2,711 lines of admin screens
 * plus the merchant and rider trees. RLS protected the data; nothing protected
 * the code.
 *
 * This file is the boundary. Nothing in it reaches another role's screens, so
 * Metro cannot put them in a customer bundle.
 *
 * Behaviour is unchanged from the navigator this came out of — cart pill, dock
 * tones, tab order and guest browsing are all as they were.
 */
import React from 'react';
import { View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigationState } from '@react-navigation/native';

import { useAppStore, computeLocalCartTotalsPaise, formatPaise } from '@/store/useAppStore';
import { CustomerDock } from '@/core/navigation/docks/CustomerDock';
import { useCartThumbnails } from '@/core/cart/useCartThumbnails';
import { usePendingOrderCount } from '@/features/merchant/usePendingOrderCount';
import { OfflineBanner } from '@/components/OfflineBanner';

/*
 * The merchant console.
 *
 * This is the one cross-role import in the customer tree, and it is intentional:
 * a shop owner is a customer who also runs a shop, and the console is a tab in
 * *his* app rather than a second app he must install. The import is gated at
 * the route level below, so a customer who does not hold the merchant role never
 * gets the route registered.
 */
import { BusinessTabs } from './BusinessTabs';

/* Screens — customer tree only. */
import { SplashAndOnboardingScreen } from '@/screens/customer/auth/SplashAndOnboardingScreen';
import { LoginOtpScreen } from '@/screens/customer/auth/LoginOtpScreen';
import { CustomerHomeScreen } from '@/screens/customer/home/CustomerHomeScreen';
import { OrdersAndSupportScreen } from '@/screens/customer/orders/OrdersAndSupportScreen';
import { CartCheckoutScreen } from '@/screens/customer/cart/CartCheckoutScreen';
import { AccountComplianceScreen } from '@/screens/customer/account/AccountComplianceScreen';
import { AddressBookScreen } from '@/screens/customer/account/AddressBookScreen';
import { WalletScreen } from '@/screens/customer/account/WalletScreen';
import { ProductDetailScreen } from '@/screens/customer/discovery/ProductDetailScreen';
import { OrderTrackingScreen } from '@/screens/customer/orders/OrderTrackingScreen';
import { UniversalSearchScreen } from '@/screens/customer/discovery/UniversalSearchScreen';
import { CategoryDeepDiveScreen } from '@/screens/customer/discovery/CategoryDeepDiveScreen';
import { ExploreHubScreen } from '@/screens/customer/explore/ExploreHubScreen';
import { ShopByCategoryScreen } from '@/screens/customer/discovery/ShopByCategoryScreen';
import { StoreDetailScreen } from '@/screens/customer/discovery/StoreDetailScreen';
import { NotificationCenterScreen } from '@/screens/customer/account/NotificationCenterScreen';
import { RequestItScreen } from '@/screens/customer/orders/RequestItScreen';
import { VipConciergeScreen } from '@/screens/customer/account/VipConciergeScreen';
import { ZaffyChatScreen } from '@/screens/customer/support/ZaffyChatScreen';
import { RazorpayCheckoutScreen } from '@/screens/customer/cart/RazorpayCheckoutScreen';
import { RatingTipScreen } from '@/screens/customer/orders/RatingTipScreen';
import { InviteScreen } from '@/screens/customer/account/InviteScreen';
import { ProScreen } from '@/screens/customer/account/ProScreen';
import { ZaffIdScreen } from '@/screens/customer/account/ZaffIdScreen';
import { LaundryScreen } from '@/screens/customer/services/LaundryScreen';
import { MedicineScreen } from '@/screens/customer/services/MedicineScreen';
import { ServicesScreen } from '@/screens/customer/services/ServicesScreen';
import { ServiceJobsScreen } from '@/screens/customer/services/ServiceJobsScreen';
import { MerchantRegistrationScreen } from '@/screens/customer/merchant/MerchantRegistrationScreen';

import type { CustomerStackParamList, CustomerTabParamList } from './types';

const CustomerStackNav = createNativeStackNavigator<CustomerStackParamList>();
const CustomerTab = createBottomTabNavigator<CustomerTabParamList>();

/**
 * Tabs whose page ground is dark — the dock's ground is the page colour (see
 * `ZaffTabBar`'s `tone` prop), so this belongs beside the tab definitions rather
 * than in the navigator.
 *
 * Empty today: every customer tab renders on `SURFACE_CREAM`. The set stays
 * because a dark tab is a real possibility — getting it wrong is exactly what
 * once put a dark band across a cream page — and when one is added it must be
 * named here, at the tab, not matched by colour somewhere else.
 *
 * Do not "tidy" this away as dead code. When this navigator was extracted from
 * the omnibus `RootNavigator`, `HomeTab` and `AccountTab` were added to it by
 * mistake: the extraction looked plausible, typechecked, and silently turned two
 * cream tabs dark. The empty set is the correct state.
 */
const DARK_TABS = new Set<string>();

export const CustomerTabs: React.FC = () => {
  /*
   * The deepest focused route *above* these tabs.
   *
   * The tab bar is rendered by this navigator, so it can only ever say which tab
   * is selected — never that `LoginOtp` or `RazorpayCheckout` was pushed over the
   * whole tab set. Reading the parent stack's state is the only correct source
   * for "what is the user actually looking at", and it is what lets the cart pill
   * hide on checkout without hiding on Explore.
   *
   * Only the top route's *name* is read, so this re-renders on navigation and not
   * on every state change inside a screen.
   */
  const focusedRouteName = useNavigationState((navState) => {
    const top = navState.routes[navState.index];
    return top?.name ?? undefined;
  });

  /*
   * Does this person run a shop?
   *
   * `roles` is written only by `useHeldRoles` (App shell) from `my_roles()`, so
   * this is the database's answer, not a guess from a JWT claim that nothing
   * writes. A customer's list is `['customer']` and the tab is never registered.
   */
  const holdsMerchantRole = useAppStore((s) => s.roles.includes('merchant'));
  /*
   * The badge on Business is the reason a shopkeeper opens the app: orders
   * waiting on him. Real count, queried only when the role is held — a customer
   * never runs the query at all.
   */
  const pendingMerchantOrders = usePendingOrderCount(holdsMerchantRole);

  const cartItems = useAppStore((s) => s.cartItems);
  const zone = useAppStore((s) => s.zone);
  const cartCount = useAppStore((s) => s.cartItems.reduce((sum, item) => sum + item.quantity, 0));

  /*
   * The floating cart pill needs three numbers: how many items, what they cost,
   * and how far the basket is from free delivery. All three are derived from the
   * same local estimate the cart screen uses (`computeLocalCartTotalsPaise`), so
   * the pill and the cart can never disagree by a rupee. Server pricing from
   * `cart-preview` remains authoritative at checkout.
   */
  const cartSummary = React.useMemo(() => {
    if (cartCount <= 0) return null;
    const totals = computeLocalCartTotalsPaise(cartItems, zone);
    const remainingForFreePaise = Math.max(
      0,
      Math.trunc(zone.freeDeliveryThresholdPaise) - totals.subtotalPaise,
    );
    return {
      itemCount: cartCount,
      totalPaise: totals.grandTotalPaise,
      remainingForFreePaise,
      subtotalPaise: totals.subtotalPaise,
      freeDeliveryThresholdPaise: Math.trunc(zone.freeDeliveryThresholdPaise),
    };
  }, [cartCount, cartItems, zone]);

  /*
   * Bumped on every basket mutation. The pill pops on it and the flight layer
   * uses the same signal, so the token landing and the count changing are one
   * perceived event rather than two.
   */
  /*
   * The pill's thumbnail track. Lives here rather than in the pill because it is
   * derived from the basket, and the basket is already read at this level for the
   * summary — one subscription instead of two, and the pill stays a pure view.
   */
  const cartThumbnails = useCartThumbnails();

  const [cartPulseKey, setCartPulseKey] = React.useState(0);
  const lastCartSignature = React.useRef<string>('');

  React.useEffect(() => {
    const signature = cartItems.map((i) => `${i.productId}:${i.quantity}`).join('|');
    if (signature === lastCartSignature.current) return;
    lastCartSignature.current = signature;
    if (cartItems.length > 0) setCartPulseKey((k) => k + 1);
  }, [cartItems]);

  const navigationForCart = React.useRef<{
    navigate: (name: 'CartTab') => void;
  } | null>(null);

  return (
    <CustomerTab.Navigator
      tabBar={(props) => {
        navigationForCart.current = props.navigation as unknown as {
          navigate: (name: 'CartTab') => void;
        };
        return (
          <CustomerDock
            {...props}
            cartPulseKey={cartPulseKey}
            /*
             * `CustomerTabs` is the only route that means "the tabs are showing";
             * anything else is a screen pushed over them and gets to decide
             * whether a cart belongs there (see `cartVisibility.ts`).
             */
            focusedRouteName={focusedRouteName === 'CustomerTabs' ? undefined : focusedRouteName}
            tone={
              DARK_TABS.has(props.state.routes[props.state.index]?.name ?? '') ? 'dark' : 'cream'
            }
            cart={
              cartSummary
                ? {
                    ...cartSummary,
                    formatPaise,
                    itemsLabel: cartSummary.itemCount === 1 ? 'Item' : 'Items',
                    deliveryHint: `Add ${formatPaise(cartSummary.remainingForFreePaise)} for Free Delivery`,
                    deliveryUnlockedLabel: 'Free delivery unlocked',
                    ctaLabel: 'Basket →',
                    onPressCta: () => navigationForCart.current?.navigate('CartTab'),
                    onPress: () => navigationForCart.current?.navigate('CartTab'),
                    thumbnails: cartThumbnails.visible,
                    overflowCount: cartThumbnails.overflow,
                  }
                : null
            }
          />
        );
      }}
      /*
       * No `tabBarStyle` here: react-navigation only applies it to its own
       * `BottomTabBar`, and this navigator passes a custom `tabBar`. The dock
       * positions itself (see `CustomerDock`'s `wrap` style), and each screen pads
       * its content by `useBottomBarHeight()`.
       */
      screenOptions={{
        headerShown: false,
      }}
    >
      <CustomerTab.Screen
        name="HomeTab"
        component={CustomerHomeScreen}
        options={{
          title: 'Home',
        }}
      />
      {/*
        Explore is the town, not the shelf (founder split, 2026-11-26):
        products, categories and offers all live on Home, so a tab that listed
        them again was a second Home. `CategoryDeepDiveScreen` still exists and
        is still where a category tile lands — it just is not a destination of
        its own any more. See `ExploreHubScreen`'s header for the reasoning.
      */}
      <CustomerTab.Screen
        name="ExploreTab"
        component={ExploreHubScreen}
        options={{
          title: 'Explore',
        }}
      />
      {/*
        The ZAFF/account tab is the raised centre disc (founder reference,
        2026-12-03). Order matters: the bar renders routes in declaration
        order and the disc lands in the middle slot, so AccountTab must sit
        between Explore and Basket for the layout to read
        Home · Explore · [ZAFF] · Basket · Orders.
      */}
      <CustomerTab.Screen
        name="AccountTab"
        component={AccountComplianceScreen}
        options={{
          title: 'ZAFF',
        }}
      />
      <CustomerTab.Screen
        name="CartTab"
        component={CartCheckoutScreen}
        options={{
          title: 'Basket',
          tabBarBadge: cartCount > 0 ? cartCount : undefined,
        }}
      />
      <CustomerTab.Screen
        name="TrackingTab"
        component={OrdersAndSupportScreen}
        options={{
          title: 'Orders',
        }}
      />
      {/*
        ── BUSINESS ──────────────────────────────────────────────────────────
        The merchant console, appended as a sixth tab and registered **only**
        when this person actually holds the merchant role.

        Why conditional registration rather than a hidden tab: a tab that exists
        but is invisible is still a route, still in the back stack, and still
        discoverable by a deep link. Registering it only for holders means a
        customer's navigator has five routes and the word "merchant" never
        appears in their tab state.

        This is a navigation decision, not a security one. `my_roles()` is
        server-authoritative and every console screen is RLS-gated on
        `is_merchant_owner_of_store`, so a customer who somehow reached this
        route would see refusals, not data. The check is here to keep the *app*
        honest: no dead tabs, no confusing empty console.

        The five shopping tabs above are unchanged and always present. That is
        the whole point of the design: a seller keeps shopping.
      */}
      {holdsMerchantRole ? (
        <CustomerTab.Screen
          name="BusinessTab"
          component={BusinessTabs}
          options={{
            title: 'Business',
            tabBarBadge: pendingMerchantOrders > 0 ? pendingMerchantOrders : undefined,
          }}
        />
      ) : null}
    </CustomerTab.Navigator>
  );
};

/**
 * The customer stack: tabs, plus every screen pushed over them.
 *
 * `MerchantRegister` lives here rather than in a merchant build on purpose — a
 * customer applies to become a merchant from inside the customer app, and that
 * form is not the merchant console.
 */
export const CustomerStack: React.FC = () => (
  <CustomerStackNav.Navigator screenOptions={{ headerShown: false }}>
    <CustomerStackNav.Screen name="CustomerTabs" component={CustomerTabs} />
    <CustomerStackNav.Screen name="LoginOtp" component={LoginOtpScreen} />
    <CustomerStackNav.Screen name="AddressBook" component={AddressBookScreen} />
    <CustomerStackNav.Screen name="Wallet" component={WalletScreen} />
    <CustomerStackNav.Screen name="ProductDetail" component={ProductDetailScreen} />
    <CustomerStackNav.Screen name="OrderTracking" component={OrderTrackingScreen} />
    <CustomerStackNav.Screen name="UniversalSearch" component={UniversalSearchScreen} />
    <CustomerStackNav.Screen name="CategoryDeepDive" component={CategoryDeepDiveScreen} />
    <CustomerStackNav.Screen name="ShopByCategory" component={ShopByCategoryScreen} />
    <CustomerStackNav.Screen name="StoreDetail" component={StoreDetailScreen} />
    <CustomerStackNav.Screen name="NotificationCenter" component={NotificationCenterScreen} />
    <CustomerStackNav.Screen name="RequestIt" component={RequestItScreen} />
    <CustomerStackNav.Screen name="VipConcierge" component={VipConciergeScreen} />
    <CustomerStackNav.Screen name="ZaffyChat" component={ZaffyChatScreen} />
    <CustomerStackNav.Screen name="RazorpayCheckout" component={RazorpayCheckoutScreen} />
    <CustomerStackNav.Screen name="RatingTip" component={RatingTipScreen} />
    <CustomerStackNav.Screen name="Invite" component={InviteScreen} />
    <CustomerStackNav.Screen name="Pro" component={ProScreen} />
    <CustomerStackNav.Screen name="ZaffId" component={ZaffIdScreen} />
    <CustomerStackNav.Screen name="Laundry" component={LaundryScreen} />
    <CustomerStackNav.Screen name="Medicine" component={MedicineScreen} />
    <CustomerStackNav.Screen name="Services" component={ServicesScreen} />
    <CustomerStackNav.Screen name="ServiceJobs" component={ServiceJobsScreen} />
    <CustomerStackNav.Screen name="MerchantRegister" component={MerchantRegistrationScreen} />
  </CustomerStackNav.Navigator>
);

/**
 * The customer app root — onboarding, then the stack.
 *
 * Guest browsing (founder decision 2026-12-02): a customer can explore the
 * catalogue, stores, search and cart without an account. Sign-in is only
 * demanded at checkout, which pushes `LoginOtp` from inside the stack. That is
 * why there is no auth wall here: unlike the staff roots, a customer's first
 * screen is not a login form.
 */
export const CustomerApp: React.FC = () => {
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);

  if (!hasCompletedOnboarding) {
    return (
      <CustomerStackNav.Navigator screenOptions={{ headerShown: false }}>
        <CustomerStackNav.Screen name="SplashAndOnboarding" component={SplashAndOnboardingScreen} />
      </CustomerStackNav.Navigator>
    );
  }

  return (
    /*
     * A4 — the offline banner sits ABOVE the stack, not inside a screen.
     *
     * Placed here rather than in Home/Search/Basket/Orders individually for three
     * reasons: it is one mount instead of four, it cannot be forgotten when a
     * fifth screen is added, and it stays visible while the customer navigates —
     * which is the point. A banner that disappears when you switch tabs is a
     * banner that tells you once.
     *
     * It does not cover content: the stack still renders, the basket is still
     * readable, and every screen keeps its own error handling for requests that
     * fail. This says why; it does not take the app away.
     */
    <View style={{ flex: 1 }}>
      <OfflineBanner />
      <CustomerStack />
    </View>
  );
};

export default CustomerApp;
