/**
 * QA-only web export entry (W29 P5 profile de-clutter pixel QA). NEVER
 * SHIPPED — renders the REAL AccountComplianceScreen directly (auth bypass)
 * for review of the smart-arrangement + cream migration.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { AccountComplianceScreen } from '../src/screens/customer/AccountComplianceScreen';

const Stack = createNativeStackNavigator();

export default function ProfileQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="AccountTab" component={AccountComplianceScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
