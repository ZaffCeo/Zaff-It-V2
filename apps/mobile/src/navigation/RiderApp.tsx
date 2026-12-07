/**
 * Rider app.
 *
 * Three tabs — Duty, Handover, KYC. This is the smallest of the three apps on
 * purpose: a rider making a 25-minute delivery on a 4G phone should not be
 * downloading twenty thousand lines of customer UI to do it.
 *
 * Every rider screen is imported here and nowhere else, so the customer and
 * seller trees are not in this bundle.
 */
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAppStore } from '@/store/useAppStore';
import { StaffDock } from '@/core/navigation/docks/StaffDock';

import { LoginOtpScreen } from '@/screens/customer/auth/LoginOtpScreen';
import { RiderTasksScreen } from '@/screens/rider/RiderTasksScreen';
import { RiderDeliveryOtpScreen } from '@/screens/rider/RiderDeliveryOtpScreen';
import { RiderShiftKycScreen } from '@/screens/rider/RiderShiftKycScreen';

import type { RiderStackParamList, RiderTabParamList } from './types';

const RiderTab = createBottomTabNavigator<RiderTabParamList>();
const RiderStackNav = createNativeStackNavigator<RiderStackParamList>();

export const RiderTabs: React.FC = () => (
  <RiderTab.Navigator
    tabBar={(props) => <StaffDock {...props} />}
    screenOptions={{ headerShown: false }}
  >
    <RiderTab.Screen name="RiderDuty" options={{ title: 'Duty' }}>
      {({ navigation }) => (
        <RiderTasksScreen onProceedToOtp={() => navigation.navigate('RiderEarnings')} />
      )}
    </RiderTab.Screen>
    <RiderTab.Screen name="RiderEarnings" options={{ title: 'Handover' }}>
      {({ navigation }) => (
        <RiderDeliveryOtpScreen onFinishHandover={() => navigation.navigate('RiderDuty')} />
      )}
    </RiderTab.Screen>
    <RiderTab.Screen name="RiderProfile" options={{ title: 'KYC' }}>
      {() => <RiderShiftKycScreen />}
    </RiderTab.Screen>
  </RiderTab.Navigator>
);

export const RiderApp: React.FC = () => {
  const userId = useAppStore((s) => s.userId);
  const role = useAppStore((s) => s.role);
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);

  const isRider = userId !== null && role === 'rider';

  return (
    <RiderStackNav.Navigator screenOptions={{ headerShown: false }}>
      {!hasCompletedOnboarding || !isRider ? (
        <RiderStackNav.Screen name="LoginOtp" component={LoginOtpScreen} />
      ) : (
        <RiderStackNav.Screen name="RiderTabs" component={RiderTabs} />
      )}
    </RiderStackNav.Navigator>
  );
};

export default RiderApp;
