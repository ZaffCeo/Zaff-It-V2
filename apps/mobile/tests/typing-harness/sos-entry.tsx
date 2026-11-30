/**
 * Harness-only Rider SOS smoke (SOS_TEST=1): renders the real RiderTasksScreen
 * with the default offer assignment and lets the driver assert the SOS fab,
 * duty header and assignment card. Never ships.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { NavigationContainer } from '@react-navigation/native';
import { RiderTasksScreen } from '../../src/screens/rider/RiderTasksScreen';

const root = createRoot(document.getElementById('root')!);
root.render(
  <NavigationContainer>
    <RiderTasksScreen />
  </NavigationContainer>,
);
