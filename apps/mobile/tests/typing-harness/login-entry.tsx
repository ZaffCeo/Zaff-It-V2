import React from 'react';
import { Text, View } from 'react-native';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from './stubs/safe-area';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LoginOtpScreen } from '../../src/screens/customer/LoginOtpScreen';
import { useAppStore } from '../../src/store/useAppStore';

// Harness-only probe: surfaces the auth store state as DOM text so the driver
// can assert auto-submit actually created a session. Never ships in the app.
const SessionProbe: React.FC = () => {
  const userId = useAppStore((s) => s.userId);
  const role = useAppStore((s) => s.role);
  return (
    <View testID="session-probe">
      <Text testID="probe-user">{userId ?? 'anon'}</Text>
      <Text testID="probe-role">{role}</Text>
    </View>
  );
};

// Mirrors the real unauthenticated flow: Splash -> (auto, once) -> LoginOtp,
// so the screen-level back control has a real route beneath it. The module
// flag keeps Splash put when back returns to it (phase 4 of the driver).
let navigatedToLogin = false;
const SplashStub: React.FC = () => {
  const nav = useNavigation();
  React.useEffect(() => {
    if (!navigatedToLogin) {
      navigatedToLogin = true;
      nav.navigate('LoginOtp' as never);
    }
  }, [nav]);
  return <Text testID="splash-stub">SPLASH STUB</Text>;
};

const Stack = createNativeStackNavigator<any>();
const root = createRoot(document.getElementById('root')!);
root.render(
  <SafeAreaProvider>
    <NavigationContainer>
      <Stack.Navigator initialRouteName="SplashAndOnboarding">
        <Stack.Screen name="SplashAndOnboarding" component={SplashStub} />
        <Stack.Screen name="LoginOtp" component={LoginOtpScreen} />
      </Stack.Navigator>
    </NavigationContainer>
    <SessionProbe />
  </SafeAreaProvider>,
);
