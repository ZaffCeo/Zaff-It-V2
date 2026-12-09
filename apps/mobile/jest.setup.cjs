/**
 * Jest setup for component tests.
 *
 * Deliberately small. Every mock added here is a mock that hides the real module
 * from every component test in the app, so the rule is: mock only what cannot run
 * outside a device, and mock it narrowly.
 */
/*
 * RNTL v14 builds its matchers into the main entry point, so there is no
 * `extend-expect` to require — the jest-native package that used to provide them
 * has been folded in. `toBeOnTheScreen` and friends are available directly.
 */

/*
 * Reanimated's Jest support replaces the worklet runtime with a JS one and makes
 * `withTiming`/`withSpring` settle immediately. Without this, every component
 * that imports Reanimated fails at import time — and the cart layer, which is now
 * on Reanimated, does.
 */
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

/*
 * Haptics is a native module. `tapHaptic` is called from press handlers all over
 * the app, and a component test that presses a button should not fail because
 * there is no vibrator in CI.
 */
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

/*
 * AsyncStorage has a real in-memory mock shipped by the package; using it means a
 * test can assert on what was persisted instead of on a call count.
 */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
