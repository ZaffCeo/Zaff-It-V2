/**
 * Business — the merchant console, as one tab inside the customer app.
 *
 * ## Why it is a tab and not an app
 *
 * A shop owner is a customer who also runs a shop. In Makrana that is not an
 * edge case, it is most of the merchant base: the same person buys groceries for
 * his family and manages his own store's orders. Shipping the console as a
 * separate APK meant asking him to install two apps, keep two lists, review two
 * Play listings — and it meant that when he opened the seller app he *could not
 * shop*, which is what he spends most of the day doing.
 *
 * So the console is one tab. The five shopping tabs are unchanged and always
 * present; Business is appended. Same cart, same orders, same ZAFF account.
 *
 * ## The one structural difference from the old seller app
 *
 * It is nested: `MerchantTab.Navigator` inside a `CustomerTab.Screen`. That is
 * deliberate — the six console tabs are a coherent unit with their own dock
 * semantics, and flattening them into the customer's five would produce an
 * eleven-tab bar on a phone. Nested tabs are how the reference apps do it (a
 * Page inside Facebook keeps its own tabs).
 *
 * The dock needs no tone here: `StaffDock` no longer infers a surface from the
 * route name, it renders one cream ground everywhere (see the note in that
 * file). That change was required by this tab — a dock that went dark when the
 * Business tab was selected would read as a different app.
 */
import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import { StaffDock } from '@/core/navigation/docks/StaffDock';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';

import { MerchantDashboardScreen } from '@/screens/merchant/MerchantDashboardScreen';
import { MerchantOrdersScreen } from '@/screens/merchant/MerchantOrdersScreen';
import { MerchantInventoryScreen } from '@/screens/merchant/MerchantInventoryScreen';
import { MerchantKhataScreen } from '@/screens/merchant/MerchantKhataScreen';
import { MerchantAdsScreen } from '@/screens/merchant/MerchantAdsScreen';
import { MerchantStoreScreen } from '@/screens/merchant/MerchantStoreScreen';

import type { MerchantTabParamList } from './types';

const MerchantTab = createBottomTabNavigator<MerchantTabParamList>();

/**
 * "Today" is the merchant's first screen. A shopkeeper opening the app in the
 * morning wants one question answered — what is today doing, and is anything
 * late? — before a list of individual orders.
 */
export const BusinessTabs: React.FC = () => {
  /*
   * The outer CustomerDock is absolutely positioned over this tab. Reserve its
   * footprint here so StaffDock sits above it; without the reservation the two
   * docks occupy the same strip and the outer dock steals the console taps.
   */
  const customerDockClearance = useBottomBarHeight();

  return (
    <View style={{ flex: 1, paddingBottom: customerDockClearance + 8 }}>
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
    </View>
  );
};

export default BusinessTabs;
