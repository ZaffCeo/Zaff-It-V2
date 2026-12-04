/**
 * QA-only web export entry (W29 P5 payment-screen pixel QA). NEVER SHIPPED —
 * renders the REAL RazorpayCheckoutScreen with route params (auth bypass).
 * In the sandbox the Razorpay CDN is egress-blocked, so the webview shows the
 * honest loading state on the new cream bg; header + state surfaces verify.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { RazorpayCheckoutScreen } from '../src/screens/customer/cart/RazorpayCheckoutScreen';

const Stack = createNativeStackNavigator();

export default function RazorpayQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen
            name="RazorpayCheckout"
            component={RazorpayCheckoutScreen}
            initialParams={{
              razorpayOrderId: 'order_QA123',
              amountPaise: 101900,
              currency: 'INR',
              orderNumber: 'ZF-QA-1001',
              orderId: 'qa-order-1',
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
