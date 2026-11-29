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

// PRODUCTION-MIRROR: RootNavigator renders Splash and LoginOtp in MUTUALLY
// EXCLUSIVE branches (auth-flow branch swap — never stacked). Splash stub
// mimics the user tapping "Get Started" once by flipping the store flag.
let splashVisited = false;
const SplashStub: React.FC = () => {
  React.useEffect(() => {
    if (!splashVisited) {
      splashVisited = true;
      useAppStore.getState().completeOnboarding();
    }
  }, []);
  return <Text testID="splash-stub">SPLASH STUB</Text>;
};

const Stack = createNativeStackNavigator<any>();

// Branches on the same flag as RootNavigator — login is ALWAYS single-route.
const HarnessRoot: React.FC = () => {
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  return (
    <NavigationContainer>
      {!hasCompletedOnboarding ? (
        <Stack.Navigator initialRouteName="SplashAndOnboarding">
          <Stack.Screen name="SplashAndOnboarding" component={SplashStub} />
        </Stack.Navigator>
      ) : (
        <Stack.Navigator initialRouteName="LoginOtp">
          <Stack.Screen name="LoginOtp" component={LoginOtpScreen} />
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
};

const root = createRoot(document.getElementById('root')!);
root.render(
  <SafeAreaProvider>
    <HarnessRoot />
    <SessionProbe />
  </SafeAreaProvider>,
);
