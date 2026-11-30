/**
 * Harness-only VIP smoke (VIP_TEST=1): renders the real VipConciergeScreen in a
 * minimal navigator (demo supabase → upsell state) and probes the concierge
 * composer interaction flow for the driver to assert. Never ships.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { createRoot } from 'react-dom/client';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { VipConciergeScreen } from '../../src/screens/customer/VipConciergeScreen';
import { RequestItScreen } from '../../src/screens/customer/RequestItScreen';

const Stack = createNativeStackNavigator();

const RequestItProbe: React.FC = () => (
  <View>
    <Text>REQUESTIT_PREFILL_PROBE</Text>
    <RequestItScreen navigation={undefined as never} />
  </View>
);

const root = createRoot(document.getElementById('root')!);
root.render(
  <NavigationContainer>
    <Stack.Navigator initialRouteName="VipConcierge">
      <Stack.Screen name="VipConcierge" component={VipConciergeScreen} />
      <Stack.Screen name="RequestIt" component={RequestItProbe} />
    </Stack.Navigator>
  </NavigationContainer>,
);
