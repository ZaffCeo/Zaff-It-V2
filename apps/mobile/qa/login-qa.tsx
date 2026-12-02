/**
 * QA-only web export entry (W33 device-readiness pixel QA). NEVER SHIPPED —
 * renders the REAL LoginOtpScreen inside a NavigationContainer (it uses
 * useNavigation); brand hero shows the new gold mark.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { LoginOtpScreen } from '../src/screens/customer/LoginOtpScreen';

const Stack = createNativeStackNavigator();

export default function LoginQa() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Login" component={LoginOtpScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
