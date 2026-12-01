/**
 * QA-only web export entry (W29 P5 basket/checkout pixel QA). NEVER SHIPPED —
 * seeds the REAL store and renders the REAL CartCheckoutScreen (auth bypass).
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAppStore } from '../src/store/useAppStore';
import { CartCheckoutScreen } from '../src/screens/customer/CartCheckoutScreen';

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

export default function BasketQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Basket" component={CartCheckoutScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
