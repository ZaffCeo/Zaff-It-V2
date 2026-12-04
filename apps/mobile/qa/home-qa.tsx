/**
 * QA-only web export entry (W29 P4 pixel QA). NEVER SHIPPED — renders the
 * REAL CustomerHomeScreen directly (auth bypass) for cream-migration review.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { CustomerHomeScreen } from '../src/screens/customer/home/CustomerHomeScreen';

const Stack = createNativeStackNavigator();

export default function HomeQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="CustomerHome" component={CustomerHomeScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
