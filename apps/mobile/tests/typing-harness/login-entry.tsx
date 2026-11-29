import React from 'react';
import { Text, View } from 'react-native';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from './stubs/safe-area';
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

const root = createRoot(document.getElementById('root')!);
root.render(
  <SafeAreaProvider>
    <LoginOtpScreen />
    <SessionProbe />
  </SafeAreaProvider>,
);
