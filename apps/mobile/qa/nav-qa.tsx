/**
 * QA-only web export entry (W30 micro-effects pixel QA). NEVER SHIPPED —
 * stacked real PremiumTabBar + OrderPlacedCelebration + EmptyCartPremium.
 */
import React from 'react';
import { View, Text } from 'react-native';

import { PremiumTabBar } from '../src/components/PremiumTabBar';
import { OrderPlacedCelebration } from '../src/components/Celebration';
import { EmptyCartPremium } from '../src/components/EdgeStates';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

const fakeProps = {
  state: {
    index: 0,
    key: 'stack',
    routeNames: ['HomeTab', 'ExploreTab', 'TrackingTab', 'CartTab', 'AccountTab'],
    routes: [
      { key: 'k-home', name: 'HomeTab' },
      { key: 'k-explore', name: 'ExploreTab' },
      { key: 'k-account', name: 'AccountTab' },
      { key: 'k-cart', name: 'CartTab', params: undefined },
      { key: 'k-tracking', name: 'TrackingTab' },
    ],
    staged: [],
    history: [],
    type: 'tab',
  } as unknown as BottomTabBarProps['state'],
  descriptors: {
    'k-home': { key: 'k-home', options: { title: 'Home' }, navigation: null as never, route: { key: 'k-home', name: 'HomeTab' } },
    'k-explore': { key: 'k-explore', options: { title: 'Explore' }, navigation: null as never, route: { key: 'k-explore', name: 'ExploreTab' } },
    'k-tracking': { key: 'k-tracking', options: { title: 'Orders' }, navigation: null as never, route: { key: 'k-tracking', name: 'TrackingTab' } },
    'k-cart': { key: 'k-cart', options: { title: 'Basket', tabBarBadge: 3 }, navigation: null as never, route: { key: 'k-cart', name: 'CartTab' } },
    'k-account': { key: 'k-account', options: { title: 'ZAFF' }, navigation: null as never, route: { key: 'k-account', name: 'AccountTab' } },
  } as unknown as BottomTabBarProps['descriptors'],
  navigation: {
    emit: () => ({ defaultPrevented: false }),
    navigate: () => undefined,
  } as unknown as BottomTabBarProps['navigation'],
  insets: { top: 0, left: 0, right: 0, bottom: 8 },
} as unknown as BottomTabBarProps;

export default function NavQa() {
  return (
    <View style={{ flex: 1, paddingTop: 40, backgroundColor: '#FBF8F1' }}>
      <Text style={{ paddingHorizontal: 16, paddingBottom: 8, fontWeight: '700' }}>
        W30 NAV MICRO-EFFECTS
      </Text>
      <PremiumTabBar {...fakeProps} />
      <View style={{ height: 420, alignItems: 'center', justifyContent: 'center' }}>
        <OrderPlacedCelebration orderNumber="ZAF-MK-1001" onDone={() => undefined} />
      </View>
      <View style={{ paddingHorizontal: 16 }}>
        <EmptyCartPremium onBrowse={() => undefined} onExplore={() => undefined} />
      </View>
    </View>
  );
}
