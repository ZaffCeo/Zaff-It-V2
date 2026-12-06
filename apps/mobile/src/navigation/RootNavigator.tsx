import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAppStore, type UserRole } from '@/store/useAppStore';
import { PremiumTabBar } from '@/components/PremiumTabBar';
import { ZaffTabBar } from '@/components/nav/ZaffTabBar';
import { computeLocalCartTotalsPaise, formatPaise } from '@/store/useAppStore';
import { lazyScreen } from '@/navigation/lazyScreen';
import type { ProductDetailInput } from '@/screens/customer/ProductDetailScreen';

/*
 * Bundle P0: every screen below is code-split behind `React.lazy`, so cold
 * start only pays for the shell (navigators, tab bars, store) and each route's
 * chunk loads when the route first mounts. Paths stay identical to the former
 * static imports, so screen behaviour is unchanged.
 */
const SplashAndOnboardingScreen = lazyScreen(
  () => import('@/screens/customer/SplashAndOnboardingScreen'),
  'SplashAndOnboardingScreen',
);
const LoginOtpScreen = lazyScreen(
  () => import('@/screens/customer/LoginOtpScreen'),
  'LoginOtpScreen',
);
const CustomerHomeScreen = lazyScreen(
  () => import('@/screens/customer/CustomerHomeScreen'),
  'CustomerHomeScreen',
);
const OrdersAndSupportScreen = lazyScreen(
  () => import('@/screens/customer/OrdersAndSupportScreen'),
  'OrdersAndSupportScreen',
);
const CartCheckoutScreen = lazyScreen(
  () => import('@/screens/customer/CartCheckoutScreen'),
  'CartCheckoutScreen',
);
const AccountComplianceScreen = lazyScreen(
  () => import('@/screens/customer/AccountComplianceScreen'),
  'AccountComplianceScreen',
);
const AddressBookScreen = lazyScreen(
  () => import('@/screens/customer/AddressBookScreen'),
  'AddressBookScreen',
);
const ProductDetailScreen = lazyScreen(
  () => import('@/screens/customer/ProductDetailScreen'),
  'ProductDetailScreen',
);
const OrderTrackingScreen = lazyScreen(
  () => import('@/screens/customer/OrderTrackingScreen'),
  'OrderTrackingScreen',
);
const UniversalSearchScreen = lazyScreen(
  () => import('@/screens/customer/UniversalSearchScreen'),
  'UniversalSearchScreen',
);
const CategoryDeepDiveScreen = lazyScreen(
  () => import('@/screens/customer/CategoryDeepDiveScreen'),
  'CategoryDeepDiveScreen',
);
const StoreDetailScreen = lazyScreen(
  () => import('@/screens/customer/StoreDetailScreen'),
  'StoreDetailScreen',
);
const NotificationCenterScreen = lazyScreen(
  () => import('@/screens/customer/NotificationCenterScreen'),
  'NotificationCenterScreen',
);
const RequestItScreen = lazyScreen(
  () => import('@/screens/customer/RequestItScreen'),
  'RequestItScreen',
);
const VipConciergeScreen = lazyScreen(
  () => import('@/screens/customer/VipConciergeScreen'),
  'VipConciergeScreen',
);
const ZaffyChatScreen = lazyScreen(
  () => import('@/screens/customer/ZaffyChatScreen'),
  'ZaffyChatScreen',
);
const RazorpayCheckoutScreen = lazyScreen(
  () => import('@/screens/customer/RazorpayCheckoutScreen'),
  'RazorpayCheckoutScreen',
);
const RatingTipScreen = lazyScreen(
  () => import('@/screens/customer/RatingTipScreen'),
  'RatingTipScreen',
);
const InviteScreen = lazyScreen(
  () => import('@/screens/customer/InviteScreen'),
  'InviteScreen',
);
const ProScreen = lazyScreen(
  () => import('@/screens/customer/ProScreen'),
  'ProScreen',
);
const ZaffIdScreen = lazyScreen(
  () => import('@/screens/customer/ZaffIdScreen'),
  'ZaffIdScreen',
);
const LaundryScreen = lazyScreen(
  () => import('@/screens/customer/LaundryScreen'),
  'LaundryScreen',
);
const ServicesScreen = lazyScreen(
  () => import('@/screens/customer/ServicesScreen'),
  'ServicesScreen',
);
const ServiceJobsScreen = lazyScreen(
  () => import('@/screens/customer/ServiceJobsScreen'),
  'ServiceJobsScreen',
);
const MerchantRegistrationScreen = lazyScreen(
  () => import('@/screens/customer/MerchantRegistrationScreen'),
  'MerchantRegistrationScreen',
);
const MerchantKhataScreen = lazyScreen(
  () => import('@/screens/merchant/MerchantKhataScreen'),
  'MerchantKhataScreen',
);
const MerchantInventoryScreen = lazyScreen(
  () => import('@/screens/merchant/MerchantInventoryScreen'),
  'MerchantInventoryScreen',
);
const MerchantOrdersScreen = lazyScreen(
  () => import('@/screens/merchant/MerchantOrdersScreen'),
  'MerchantOrdersScreen',
);
const MerchantDashboardScreen = lazyScreen(
  () => import('@/screens/merchant/MerchantDashboardScreen'),
  'MerchantDashboardScreen',
);
const MerchantAdsScreen = lazyScreen(
  () => import('@/screens/merchant/MerchantAdsScreen'),
  'MerchantAdsScreen',
);
const MerchantStoreScreen = lazyScreen(
  () => import('@/screens/merchant/MerchantStoreScreen'),
  'MerchantStoreScreen',
);
const RiderShiftKycScreen = lazyScreen(
  () => import('@/screens/rider/RiderShiftKycScreen'),
  'RiderShiftKycScreen',
);
const RiderTasksScreen = lazyScreen(
  () => import('@/screens/rider/RiderTasksScreen'),
  'RiderTasksScreen',
);
const RiderDeliveryOtpScreen = lazyScreen(
  () => import('@/screens/rider/RiderDeliveryOtpScreen'),
  'RiderDeliveryOtpScreen',
);
const AdminOpsBoardScreen = lazyScreen(
  () => import('@/screens/admin/AdminOpsBoardScreen'),
  'AdminOpsBoardScreen',
);
const AdminApprovalsScreen = lazyScreen(
  () => import('@/screens/admin/AdminApprovalsScreen'),
  'AdminApprovalsScreen',
);
const CatalogReviewScreen = lazyScreen(
  () => import('@/screens/admin/CatalogReviewScreen'),
  'CatalogReviewScreen',
);
const AdminVaultScreen = lazyScreen(
  () => import('@/screens/admin/AdminVaultScreen'),
  'AdminVaultScreen',
);
const AdminMerchantsScreen = lazyScreen(
  () => import('@/screens/admin/AdminMerchantsScreen'),
  'AdminMerchantsScreen',
);
const AdminZonesScreen = lazyScreen(
  () => import('@/screens/admin/AdminZonesScreen'),
  'AdminZonesScreen',
);
const WalletScreen = lazyScreen(
  () => import('@/screens/customer/WalletScreen'),
  'WalletScreen',
);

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

const RootStack = createNativeStackNavigator<RootStackParamList>();
const CustomerStackNav = createNativeStackNavigator<CustomerStackParamList>();
const CustomerTab = createBottomTabNavigator<CustomerTabParamList>();
const MerchantTab = createBottomTabNavigator<MerchantTabParamList>();
const RiderTab = createBottomTabNavigator<RiderTabParamList>();
const AdminTab = createBottomTabNavigator<AdminTabParamList>();

const CustomerTabs: React.FC = () => {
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
      /* Lets the pill drop a recent-thumb the moment its product leaves the
       * basket, whichever screen did the removing. */
      productIds: [...new Set(cartItems.map((item) => item.productId))],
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
          <ZaffTabBar
            {...props}
            cartPulseKey={cartPulseKey}
            cart={
              cartSummary
                ? {
                    ...cartSummary,
                    formatPaise,
                    itemsLabel: cartSummary.itemCount === 1 ? 'Item' : 'Items',
                    deliveryHint: `Add ${formatPaise(cartSummary.remainingForFreePaise)} for Free Delivery`,
                    deliveryUnlockedLabel: 'Free delivery unlocked',
                    ctaLabel: 'Basket →',
                    onPressCta: () =>
                      navigationForCart.current?.navigate('CartTab'),
                    onPress: () => navigationForCart.current?.navigate('CartTab'),
                  }
                : null
            }
          />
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
      name="MerchantDashboard"
      options={{ title: 'Home' }}
    >
      {({ navigation }) => (
        <MerchantDashboardScreen
          onOpenOrders={() => navigation.navigate('MerchantOrders')}
          onOpenInventory={() => navigation.navigate('MerchantCatalog')}
        />
      )}
    </MerchantTab.Screen>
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
