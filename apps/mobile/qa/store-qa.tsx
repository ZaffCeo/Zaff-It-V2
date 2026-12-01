/**
 * QA-only web export entry (Wave 29 P3 visual QA). NEVER SHIPPED — renders
 * StoreDetailScreen against a REAL prod store so pixel screenshots show the
 * true layout with live catalog data.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { StoreDetailScreen } from '../src/screens/customer/StoreDetailScreen';

const Stack = createNativeStackNavigator();

export default function StoreQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen
            name="StoreDetail"
            component={StoreDetailScreen}
            initialParams={{
              storeId: '33333333-3333-4333-8333-333333333301',
              storeName: 'Makrana Super Kirana - Station Road',
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
