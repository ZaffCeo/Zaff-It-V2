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
 * Audio playback is native. The pay slider creates a player so it can play one
 * confirmation tone; a component test that renders the checkout must not need a
 * decoder to assert on a sentence. The mock keeps the shape a caller uses —
 * create, set volume, rewind, play, dispose — and nothing else.
 */
jest.mock('expo-audio', () => {
  const player = () => ({
    volume: 1,
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(() => Promise.resolve()),
    remove: jest.fn(),
  });
  return {
    createAudioPlayer: jest.fn(() => player()),
    useAudioPlayer: jest.fn(() => player()),
    setAudioModeAsync: jest.fn(() => Promise.resolve()),
  };
});

/*
 * AsyncStorage has a real in-memory mock shipped by the package; using it means a
 * test can assert on what was persisted instead of on a call count.
 */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/*
 * `expo-linking` reads the Expo manifest (app.json / app.config.js) at import time
 * to learn the URI scheme, and jest-expo does not expose one — so the module
 * throws before a single assertion runs. Any screen that can be shared now imports
 * it, which means one missing manifest took out a component test that has nothing
 * to do with links.
 *
 * The mock keeps the real shape and produces a scheme-prefixed URL, because the
 * thing worth asserting in a test is "a link was produced", not Expo's prefix
 * resolution.
 */
jest.mock('expo-linking', () => ({
  createURL: (path = '') => `zaffit://${String(path).replace(/^\/+/, '')}`,
  parse: () => ({ path: null, queryParams: {} }),
  getInitialURL: async () => null,
  addEventListener: () => ({ remove: () => {} }),
  openURL: async () => true,
  canOpenURL: async () => true,
}));
