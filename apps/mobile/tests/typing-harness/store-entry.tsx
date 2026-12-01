/**
 * Harness-only Store Detail smoke (STORE_TEST=1): renders the REAL
 * StoreDetailScreen with route params; in the DOM harness supabase is
 * unconfigured so the honest error state renders. Never ships.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { StoreDetailScreen } from '../../src/screens/customer/StoreDetailScreen';

const Stack = createNativeStackNavigator();

const root = createRoot(document.getElementById('root')!);
root.render(
  <SafeAreaProvider>
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen
          name="StoreDetail"
          component={StoreDetailScreen}
          initialParams={{ storeId: 'str-harness-01', storeName: 'Sharma General Store' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  </SafeAreaProvider>,
);
