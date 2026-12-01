/**
 * QA-only web export entry (W29 P7 final visual sweep). NEVER SHIPPED —
 * mounts the REAL Pro / VipConcierge / Services screens stacked (auth bypass)
 * so one export verifies the last cream surfaces side by side.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { ProScreen } from '../src/screens/customer/ProScreen';
import { VipConciergeScreen } from '../src/screens/customer/VipConciergeScreen';
import { ServicesScreen } from '../src/screens/customer/ServicesScreen';

const Stack = createNativeStackNavigator();
const H = 915;

function Frame({ children }: { children: React.ReactNode }) {
  return <View style={{ height: H, width: '100%' }}>{children}</View>;
}

export default function P7FinalQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        {/* NavigationContainer only supplies hook context for the nested
            screens; rendering itself is a plain stacked ScrollView. */}
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Holder">{() => (
            <ScrollView>
              <Frame><ProScreen /></Frame>
              <Frame><VipConciergeScreen /></Frame>
              <Frame><ServicesScreen /></Frame>
            </ScrollView>
          )}</Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
