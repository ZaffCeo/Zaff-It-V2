/**
 * Harness-only PDP smoke (PDP_TEST=1): renders the REAL ProductDetailScreen
 * with the fallback product and lets the driver assert the founder-reference
 * structure (hero actions, category pill, pack size, local shops, trust strip,
 * product information, bottom CTA). Never ships.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ProductDetailScreen } from '../../src/screens/customer/ProductDetailScreen';

// PDP uses useRoute()/navigation — it must mount inside a real navigator
// screen. Minimal one-screen native stack (same pattern as entry.tsx).
const Stack = createNativeStackNavigator();

const root = createRoot(document.getElementById('root')!);
root.render(
  <SafeAreaProvider>
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  </SafeAreaProvider>,
);
