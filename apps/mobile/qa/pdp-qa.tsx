/**
 * QA-only web export entry (Wave 29 visual QA). NEVER SHIPPED — the app's
 * real entry (index.ts → expo-router) is untouched; this file is only used
 * with `expo export --platform web --entry-file qa/pdp-qa.tsx` to render the
 * REAL ProductDetailScreen standalone for pixel-screenshot review.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { ProductDetailScreen } from '../src/screens/customer/ProductDetailScreen';

const Stack = createNativeStackNavigator();

export default function PdpQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

