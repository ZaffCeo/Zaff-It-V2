import React from 'react';
import { StyleSheet, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAppStore, type UserRole } from '@/store/useAppStore';
import { PremiumTabBar } from '@/components/PremiumTabBar';
import { useNavigationState } from '@react-navigation/native';
import { ZaffTabBar, type DockTab } from '@/components/nav/ZaffTabBar';
import { StickyCartPill } from '@/components/nav/StickyCartPill';
import { isCartVisibleOn } from '@/components/nav/cartVisibility';
import { PETAL_BOTTOM, PETAL_HEIGHT, PILL_GAP } from '@/components/nav/navMetrics';
import { useCartThumbnails } from '@/components/nav/useCartThumbnails';
import { computeLocalCartTotalsPaise, formatPaise } from '@/store/useAppStore';
import { SplashAndOnboardingScreen } from '@/screens/customer/SplashAndOnboardingScreen';
import { LoginOtpScreen } from '@/screens/customer/LoginOtpScreen';
import { CustomerHomeScreen } from '@/screens/customer/CustomerHomeScreen';
import { OrdersAndSupportScreen } from '@/screens/customer/OrdersAndSupportScreen';
import { CartCheckoutScreen } from '@/screens/customer/CartCheckoutScreen';
import { AccountComplianceScreen } from '@/screens/customer/AccountComplianceScreen';
import { AddressBookScreen } from '@/screens/customer/AddressBookScreen';
import {
  ProductDetailScreen,
  type ProductDetailInput,
} from '@/screens/customer/ProductDetailScreen';
import { OrderTrackingScreen } from '@/screens/customer/OrderTrackingScreen';
import { UniversalSearchScreen } from '@/screens/customer/UniversalSearchScreen';
import { CategoryDeepDiveScreen } from '@/screens/customer/CategoryDeepDiveScreen';
import { StoreDetailScreen } from '@/screens/customer/StoreDetailScreen';
import { NotificationCenterScreen } from '@/screens/customer/NotificationCenterScreen';
import { RequestItScreen } from '@/screens/customer/RequestItScreen';
import { VipConciergeScreen } from '@/screens/customer/VipConciergeScreen';
import { ZaffyChatScreen } from '@/screens/customer/ZaffyChatScreen';
import { RazorpayCheckoutScreen } from '@/screens/customer/RazorpayCheckoutScreen';
import { RatingTipScreen } from '@/screens/customer/RatingTipScreen';
import { InviteScreen } from '@/screens/customer/InviteScreen';
import { ProScreen } from '@/screens/customer/ProScreen';
import { ZaffIdScreen } from '@/screens/customer/ZaffIdScreen';
import { LaundryScreen } from '@/screens/customer/LaundryScreen';
import { ServicesScreen } from '@/screens/customer/ServicesScreen';
import { ServiceJobsScreen } from '@/screens/customer/ServiceJobsScreen';
import { MerchantRegistrationScreen } from '@/screens/customer/MerchantRegistrationScreen';
import { MerchantKhataScreen } from '@/screens/merchant/MerchantKhataScreen';
import { MerchantInventoryScreen } from '@/screens/merchant/MerchantInventoryScreen';
import { MerchantOrdersScreen } from '@/screens/merchant/MerchantOrdersScreen';
import { MerchantAdsScreen } from '@/screens/merchant/MerchantAdsScreen';
import { RiderShiftKycScreen } from '@/screens/rider/RiderShiftKycScreen';
import { RiderTasksScreen } from '@/screens/rider/RiderTasksScreen';
import { RiderDeliveryOtpScreen } from '@/screens/rider/RiderDeliveryOtpScreen';
import { AdminOpsBoardScreen } from '@/screens/admin/AdminOpsBoardScreen';
import { AdminApprovalsScreen } from '@/screens/admin/AdminApprovalsScreen';
import { CatalogReviewScreen } from '@/screens/admin/CatalogReviewScreen';
import { AdminVaultScreen } from '@/screens/admin/AdminVaultScreen';
import { AdminMerchantsScreen } from '@/screens/admin/AdminMerchantsScreen';
import { AdminZonesScreen } from '@/screens/admin/AdminZonesScreen';
import { MerchantStoreScreen } from '@/screens/merchant/MerchantStoreScreen';
import { WalletScreen } from '@/screens/customer/WalletScreen';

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
  StoreDetail: { storeId: string; storeName?: string } | undefined;
  NotificationCenter: undefined;
  RequestIt: { initialRequest?: string } | undefined;
  VipConcierge: undefined;
  ZaffyChat: { initialQuery?: string } | undefined;
  RazorpayCheckout: { razorpayOrderId: string; amountPaise: number; currency: string; orderNumber: string; orderId: string } | undefined;
  RatingTip: { orderId: string } | undefined;
  Invite: undefined;
  Pro: undefined;
  ZaffId: undefined;
  Laundry: undefined;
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

const RootStack = createNativeStackNavigator<RootStackParamList>();
const CustomerStackNav = createNativeStackNavigator<CustomerStackParamList>();
const CustomerTab = createBottomTabNavigator<CustomerTabParamList>();
const MerchantTab = createBottomTabNavigator<MerchantTabParamList>();
const RiderTab = createBottomTabNavigator<RiderTabParamList>();
const AdminTab = createBottomTabNavigator<AdminTabParamList>();

const CustomerTabs: React.FC = () => {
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

  const cartItems = useAppStore((s) => s.cartItems);
  const zone = useAppStore((s) => s.zone);
  const cartCount = useAppStore((s) =>
    s.cartItems.reduce((sum, item) => sum + item.quantity, 0),
  );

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

  const navigationForCart = React.useRef<{
    navigate: (name: 'CartTab') => void;
  } | null>(null);

  return (
    <CustomerTab.Navigator
      tabBar={(props) => {
        navigationForCart.current = props.navigation as unknown as {
          navigate: (name: 'CartTab') => void;
        };

        /*
         * The five routes, in the order the dock paints them. The ZAFF/account
         * route is kept in the middle so the disc lands between Explore and Basket,
         * which is the reference's arrangement (Home · Explore · ZAFF · Basket ·
         * Orders).
         *
         * The disc itself is not one of the four tabs — it is a separate control
         * that opens the account route. `activeIndex` therefore maps the *selected*
         * route onto the four-label order, and the account route is not one of them.
         */
        const tabs: DockTab[] = [
          { key: 'HomeTab', label: 'Home', icon: 'home-outline', iconActive: 'home' },
          { key: 'ExploreTab', label: 'Explore', icon: 'compass-outline', iconActive: 'compass' },
          {
            key: 'CartTab',
            label: 'Basket',
            icon: 'basket-outline',
            iconActive: 'basket',
            badge: cartCount > 0 ? cartCount : undefined,
          },
          { key: 'TrackingTab', label: 'Orders', icon: 'receipt-outline', iconActive: 'receipt' },
        ];

        const routeName = props.state.routes[props.state.index]?.name ?? 'HomeTab';
        const dockIndex = Math.max(
          0,
          tabs.findIndex((t) => t.key === routeName),
        );

        const onSelect = (index: number) => {
          const target = tabs[index];
          if (target) props.navigation.navigate(target.key as never);
        };

        return (
          <View style={styles.dockHost} pointerEvents="box-none">
            {/*
              The pill floats above the dock. It is rendered here — by the same
              navigator that owns the dock — so both share one hide/show signal and
              can never slide out of step.

              `cartVisibility` decides whether a basket belongs on the current
              screen; the pill simply renders nothing when it does not.
            */}
            {cartSummary && isCartVisibleOn(focusedRouteName) ? (
              <StickyCartPill
                itemCount={cartSummary.itemCount}
                totalPaise={cartSummary.totalPaise}
                remainingForFreePaise={cartSummary.remainingForFreePaise}
                formatPaise={formatPaise}
                itemsLabel={cartSummary.itemCount === 1 ? 'Item' : 'Items'}
                deliveryHint={`Add ${formatPaise(cartSummary.remainingForFreePaise)} for Free Delivery`}
                deliveryUnlockedLabel="Free delivery unlocked"
                ctaLabel="Basket →"
                onPressCta={() => navigationForCart.current?.navigate('CartTab')}
                onPress={() => navigationForCart.current?.navigate('CartTab')}
                thumbnails={cartThumbnails.visible}
                overflowCount={cartThumbnails.overflow}
                /*
                 * Sitting this far above the dock's own box: the dock is
                 * `PETAL_HEIGHT + PETAL_BOTTOM + inset` tall and the pill needs
                 * `PILL_GAP` of clear page above the petal's top edge.
                 */
                bottomOffset={PETAL_HEIGHT + PETAL_BOTTOM + PILL_GAP}
              />
            ) : null}

            <ZaffTabBar
              tabs={tabs}
              activeIndex={dockIndex}
              onSelect={onSelect}
            />
          </View>
        );
      }}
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
      <CustomerTab.Screen
        name="ExploreTab"
        component={CategoryDeepDiveScreen}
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
    </CustomerTab.Navigator>
  );
};

const CustomerStack: React.FC = () => (
  <CustomerStackNav.Navigator screenOptions={{ headerShown: false }}>
    <CustomerStackNav.Screen name="CustomerTabs" component={CustomerTabs} />
    <CustomerStackNav.Screen name="LoginOtp" component={LoginOtpScreen} />
    <CustomerStackNav.Screen name="AddressBook" component={AddressBookScreen} />
    <CustomerStackNav.Screen name="Wallet" component={WalletScreen} />
    <CustomerStackNav.Screen name="ProductDetail" component={ProductDetailScreen} />
    <CustomerStackNav.Screen name="OrderTracking" component={OrderTrackingScreen} />
    <CustomerStackNav.Screen name="UniversalSearch" component={UniversalSearchScreen} />
    <CustomerStackNav.Screen name="CategoryDeepDive" component={CategoryDeepDiveScreen} />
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
    <CustomerStackNav.Screen name="Services" component={ServicesScreen} />
    <CustomerStackNav.Screen name="ServiceJobs" component={ServiceJobsScreen} />
    <CustomerStackNav.Screen name="MerchantRegister" component={MerchantRegistrationScreen} />
  </CustomerStackNav.Navigator>
);

const MerchantTabs: React.FC = () => (
  <MerchantTab.Navigator
    tabBar={(props) => <PremiumTabBar {...props} />}
    screenOptions={{ headerShown: false }}
  >
    <MerchantTab.Screen
      name="MerchantOrders"
      options={{ title: 'Orders' }}
    >
      {() => <MerchantOrdersScreen initialState="ready" />}
    </MerchantTab.Screen>
    <MerchantTab.Screen
      name="MerchantCatalog"
      options={{ title: 'Inventory' }}
    >
      {() => <MerchantInventoryScreen initialState="ready" />}
    </MerchantTab.Screen>
    <MerchantTab.Screen
      name="MerchantKhata"
      options={{ title: 'Khata' }}
    >
      {() => <MerchantKhataScreen />}
    </MerchantTab.Screen>
    <MerchantTab.Screen
      name="MerchantAds"
      options={{ title: 'Ads' }}
    >
      {() => <MerchantAdsScreen />}
    </MerchantTab.Screen>
    <MerchantTab.Screen
      name="MerchantStore"
      options={{ title: 'Store' }}
    >
      {() => <MerchantStoreScreen />}
    </MerchantTab.Screen>
  </MerchantTab.Navigator>
);

const RiderTabs: React.FC = () => (
  <RiderTab.Navigator
    tabBar={(props) => <PremiumTabBar {...props} />}
    screenOptions={{ headerShown: false }}
  >
    <RiderTab.Screen name="RiderDuty" options={{ title: 'Duty' }}>
      {({ navigation }) => (
        <RiderTasksScreen
          initialState="ready"
          initialOnline
          onProceedToOtp={() => navigation.navigate('RiderEarnings')}
        />
      )}
    </RiderTab.Screen>
    <RiderTab.Screen name="RiderEarnings" options={{ title: 'Handover' }}>
      {({ navigation }) => (
        <RiderDeliveryOtpScreen
          initialState="ready"
          onFinishHandover={() => navigation.navigate('RiderDuty')}
        />
      )}
    </RiderTab.Screen>
    <RiderTab.Screen name="RiderProfile" options={{ title: 'KYC' }}>
      {() => <RiderShiftKycScreen initialState="ready" />}
    </RiderTab.Screen>
  </RiderTab.Navigator>
);

const AdminTabs: React.FC = () => (
  <AdminTab.Navigator
    tabBar={(props) => <PremiumTabBar {...props} />}
    screenOptions={{ headerShown: false }}
  >
    <AdminTab.Screen name="AdminApprovals" options={{ title: 'Approvals' }}>
      {() => <AdminApprovalsScreen />}
    </AdminTab.Screen>
    <AdminTab.Screen name="AdminRadar" options={{ title: 'Radar' }}>
      {() => <AdminOpsBoardScreen initialState="ready" />}
    </AdminTab.Screen>
    <AdminTab.Screen name="AdminCatalog" options={{ title: 'Catalog' }}>
      {() => <CatalogReviewScreen />}
    </AdminTab.Screen>
    <AdminTab.Screen name="AdminMerchants" options={{ title: 'Merchants' }}>
      {() => <AdminMerchantsScreen />}
    </AdminTab.Screen>
    <AdminTab.Screen name="AdminVault" options={{ title: 'COD Vault' }}>
      {() => <AdminVaultScreen />}
    </AdminTab.Screen>
    <AdminTab.Screen name="AdminGeofence" options={{ title: 'Geofence' }}>
      {() => <AdminZonesScreen />}
    </AdminTab.Screen>
  </AdminTab.Navigator>
);

function getRoleRootRoute(role: UserRole): keyof RootStackParamList {
  switch (role) {
    case 'merchant':
      return 'MerchantRoot';
    case 'rider':
      return 'RiderRoot';
    case 'admin':
      return 'AdminRoot';
    case 'customer':
    default:
      return 'CustomerRoot';
  }
}

export const RootNavigator: React.FC = () => {
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  const userId = useAppStore((s) => s.userId);
  const role = useAppStore((s) => s.role);

  const isAuthenticated = userId !== null;
  const activeRoleRoute = getRoleRootRoute(role);

  // Guest browsing (founder decision 2026-12-02): a customer can explore the
  // catalogue, stores, search and cart without an account. Sign-in is only
  // demanded at checkout (CartCheckoutScreen pushes the customer-stack
  // LoginOtp route). Merchant / rider / admin keep the hard root-level wall —
  // their tabs expose order data and money surfaces.
  const isGuestCustomer = !isAuthenticated && role === 'customer';

  return (
    <RootStack.Navigator screenOptions={{ headerShown: false }}>
      {!hasCompletedOnboarding ? (
        <RootStack.Screen
          name="SplashAndOnboarding"
          component={SplashAndOnboardingScreen}
        />
      ) : !isAuthenticated && !isGuestCustomer ? (
        <RootStack.Screen name="LoginOtp" component={LoginOtpScreen} />
      ) : activeRoleRoute === 'MerchantRoot' ? (
        <RootStack.Screen name="MerchantRoot" component={MerchantTabs} />
      ) : activeRoleRoute === 'RiderRoot' ? (
        <RootStack.Screen name="RiderRoot" component={RiderTabs} />
      ) : activeRoleRoute === 'AdminRoot' ? (
        <RootStack.Screen name="AdminRoot" component={AdminTabs} />
      ) : (
        <RootStack.Screen name="CustomerRoot" component={CustomerStack} />
      )}
    </RootStack.Navigator>
  );
};

const styles = StyleSheet.create({
  /*
   * The pill and the dock are both absolutely positioned, so this host only needs
   * to be a transparent full-size box that lets touches through to the screen
   * behind it. `pointerEvents="box-none"` on the element itself does that.
   */
  dockHost: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
  },
});
