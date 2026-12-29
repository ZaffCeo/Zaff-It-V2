/**
 * Rider app.
 *
 * Four tabs — Duty, Handover, Earnings, KYC. This is the smallest of the three
 * apps on purpose: a rider making a 25-minute delivery on a 4G phone should not be
 * downloading twenty thousand lines of customer UI to do it.
 *
 * The Earnings tab used to render the handover screen and the KYC tab carried the
 * profile route — the dock has drawn a cash icon labelled "Earnings" all along, so
 * the route existed and pointed at the wrong thing. A rider could not see a payout
 * or the COD cash in their pocket.
 *
 * Every rider screen is imported here and nowhere else, so the customer and
 * seller trees are not in this bundle.
 */
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAppStore } from '@/store/useAppStore';
import { RiderApplicationScreen } from '@/screens/rider/RiderApplicationScreen';
import { StaffDock } from '@/core/navigation/docks/StaffDock';

import { LoginOtpScreen } from '@/screens/customer/auth/LoginOtpScreen';
import { RiderTasksScreen } from '@/screens/rider/RiderTasksScreen';
import { RiderDeliveryOtpScreen } from '@/screens/rider/RiderDeliveryOtpScreen';
import { RiderShiftKycScreen } from '@/screens/rider/RiderShiftKycScreen';
import { RiderEarningsScreen } from '@/screens/rider/RiderEarningsScreen';
import { RiderZaffyScreen } from '@/screens/rider/RiderZaffyScreen';
import { RiderLaundryScreen } from '@/screens/rider/RiderLaundryScreen';

import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RiderStackParamList, RiderTabParamList } from './types';

const RiderTab = createBottomTabNavigator<RiderTabParamList>();
const RiderStackNav = createNativeStackNavigator<RiderStackParamList>();

type RiderTabsProps = NativeStackScreenProps<RiderStackParamList, 'RiderTabs'>;

export const RiderTabs: React.FC<RiderTabsProps> = ({ navigation: stackNavigation }) => (
  <RiderTab.Navigator
    tabBar={(props) => <StaffDock {...props} />}
    screenOptions={{ headerShown: false }}
  >
    <RiderTab.Screen name="RiderDuty" options={{ title: 'Duty' }}>
      {({ navigation }) => (
        <RiderTasksScreen
          onProceedToOtp={() => navigation.navigate('RiderHandover')}
          onOpenZaffy={() => stackNavigation.navigate('RiderZaffy')}
          onOpenLaundry={() => stackNavigation.navigate('RiderLaundry')}
        />
      )}
    </RiderTab.Screen>
    <RiderTab.Screen name="RiderHandover" options={{ title: 'Handover' }}>
      {({ navigation }) => (
        <RiderDeliveryOtpScreen onFinishHandover={() => navigation.navigate('RiderDuty')} />
      )}
    </RiderTab.Screen>
    <RiderTab.Screen
      name="RiderEarnings"
      options={{ title: 'Earnings' }}
      component={RiderEarningsScreen}
    />
    <RiderTab.Screen name="RiderProfile" options={{ title: 'KYC' }}>
      {() => <RiderShiftKycScreen />}
    </RiderTab.Screen>
  </RiderTab.Navigator>
);

export const RiderApp: React.FC = () => {
  const userId = useAppStore((s) => s.userId);
  const roles = useAppStore((s) => s.roles);
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);

  /*
   * `roles`, not `role`.
   *
   * `role` is the value carried in the JWT at sign-in, and a granted role never
   * enters the JWT — an admin approving a rider writes `user_roles`, not the
   * token. So `role === 'rider'` was false for every actual rider, and the app
   * sent them to the login screen they had already passed. `roles` comes from
   * `my_roles()` via `useHeldRoles()` in the app shell, which is the same source
   * `CustomerApp` uses to show the Business tab.
   */
  const isRider = userId !== null && roles.includes('rider');

  return (
    <RiderStackNav.Navigator screenOptions={{ headerShown: false }}>
      {!hasCompletedOnboarding || userId === null ? (
        <RiderStackNav.Screen name="LoginOtp" component={LoginOtpScreen} />
      ) : isRider ? (
        <>
          <RiderStackNav.Screen name="RiderTabs" component={RiderTabs} />
          <RiderStackNav.Screen name="RiderZaffy" component={RiderZaffyScreen} />
          <RiderStackNav.Screen name="RiderLaundry" component={RiderLaundryScreen} />
        </>
      ) : (
        /* Signed in without the role: apply, check status, or sign out. */
        <RiderStackNav.Screen name="RiderApplication" component={RiderApplicationScreen} />
      )}
    </RiderStackNav.Navigator>
  );
};

export default RiderApp;
