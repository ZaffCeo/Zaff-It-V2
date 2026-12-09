/**
 * Jest runs *component* tests only.
 *
 * The app already has 66 `node:test` files that cover the parts that are data
 * rather than pixels: the feed planner, the cart thumbnail track, the flight
 * arithmetic, the copy dictionary. They are fast, they need no renderer, and
 * `npm test` at the repo root keeps running them exactly as before. This config
 * deliberately does not look at them — the testMatch below only picks up
 * `*.rntl.test.tsx`, so adding a component test can never accidentally move the
 * node suite onto a slower runner.
 *
 * Why a second runner at all: a component test has to mount React, which means a
 * renderer, a JSX transform and native module mocks. `node --test` cannot do
 * that, and the alternative — asserting on source text — is how this repo ended
 * up with tests that check a regex instead of a behaviour.
 */
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/src/**/*.rntl.test.tsx', '<rootDir>/__tests__/**/*.rntl.test.tsx'],
  /*
   * `jest-expo` ships a setup file that mocks the native modules Expo and RN use.
   * RNTL's own setup adds the matchers (`toBeOnTheScreen`, `toHaveTextContent`)
   * and configures the act environment.
   */
  setupFilesAfterEnv: ['<rootDir>/jest.setup.cjs'],
  /*
   * `@/` is the app's alias (tsconfig `paths`). Jest does not read tsconfig, so
   * it has to be repeated here — the same thing Metro already does at build time.
   */
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  /*
   * This is a monorepo, and npm hoists most packages to the repo root — but
   * `react` itself lives in `apps/mobile/node_modules` (Metro resolves it there,
   * see `disableHierarchicalLookup` in metro.config.js). A package that got
   * hoisted to the root therefore cannot see React unless the app's own
   * node_modules is searched too. Keeping it first is the whole point: it makes
   * Jest resolve React the same way Metro does.
   */
  moduleDirectories: ['<rootDir>/node_modules', 'node_modules'],
  transformIgnorePatterns: [
    // Everything in React Native's ecosystem ships untranspiled ESM.
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|react-native-reanimated|react-native-worklets))',
  ],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  clearMocks: true,
};
