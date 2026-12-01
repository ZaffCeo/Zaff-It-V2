/**
 * QA-only web export entry (W29 P6 orders+tracking pixel QA). NEVER SHIPPED —
 * renders the REAL OrdersAndSupportScreen + OrderTrackingScreen (auth bypass).
 * Supabase unconfigured in QA export -> honest error/empty states verify.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { OrdersAndSupportScreen } from '../src/screens/customer/OrdersAndSupportScreen';
import { OrderTrackingScreen } from '../src/screens/customer/OrderTrackingScreen';

const Stack = createNativeStackNavigator();

export default function OrdersQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="OrdersAndSupport" component={OrdersAndSupportScreen} />
          <Stack.Screen name="OrderTracking" component={OrderTrackingScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
