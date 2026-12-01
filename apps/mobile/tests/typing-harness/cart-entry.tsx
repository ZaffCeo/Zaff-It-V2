/**
 * Harness-only Basket smoke (CART_TEST=1): seeds the REAL store with 2 cart
 * items and renders the REAL CartCheckoutScreen (basket + checkout). In the
 * DOM harness supabase is unconfigured so server validation degrades to the
 * honest local-total path. Never ships.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAppStore } from '../../src/store/useAppStore';
import { CartCheckoutScreen } from '../../src/screens/customer/CartCheckoutScreen';

useAppStore.setState({
  cartStoreId: 'str-harness-01',
  cartStoreName: 'Sharma General Store',
  cartItems: [
    {
      productId: 'prod-harness-rice',
      storeId: 'str-harness-01',
      storeName: 'Sharma General Store',
      name: 'India Gate Basmati Rice',
      unitLabel: '5 kg',
      unitPricePaise: 45900,
      mrpPaise: 49900,
      quantity: 1,
    },
    {
      productId: 'prod-harness-butter',
      storeId: 'str-harness-01',
      storeName: 'Sharma General Store',
      name: 'Amul Butter',
      unitLabel: '500 g',
      unitPricePaise: 27500,
      mrpPaise: 30000,
      quantity: 2,
    },
  ],
});

const Stack = createNativeStackNavigator();

const root = createRoot(document.getElementById('root')!);
root.render(
  <SafeAreaProvider>
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="Basket" component={CartCheckoutScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  </SafeAreaProvider>,
);
