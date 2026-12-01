/**
 * QA-only web export entry (W29 P6 wallet pixel QA). NEVER SHIPPED — renders
 * the REAL WalletScreen directly (auth bypass).
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { WalletScreen } from '../src/screens/customer/WalletScreen';

const Stack = createNativeStackNavigator();

export default function WalletQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Wallet" component={WalletScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
