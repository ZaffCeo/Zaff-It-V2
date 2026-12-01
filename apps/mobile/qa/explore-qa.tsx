/**
 * QA-only web export entry (Wave 29 P3 visual QA). NEVER SHIPPED — renders
 * CategoryDeepDiveScreen (cream left-rail layout) with live prod data.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { CategoryDeepDiveScreen } from '../src/screens/customer/CategoryDeepDiveScreen';

const Stack = createNativeStackNavigator();

export default function ExploreQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="CategoryDeepDive" component={CategoryDeepDiveScreen} initialParams={{}} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
