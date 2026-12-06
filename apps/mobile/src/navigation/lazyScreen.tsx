/**
 * Route-level code splitting helper.
 *
 * RootNavigator used to eagerly import all 41 screens, so every cold start
 * parsed a ~6.9 MB single bundle before the first tab could paint. Screens are
 * now loaded through `React.lazy` + dynamic `import()`, which lets Metro emit
 * them as separate chunks on web and keeps native module evaluation deferred
 * until a route actually mounts.
 *
 * Each screen carries its own `Suspense` boundary instead of one boundary above
 * the navigator: a boundary above the navigator would unmount the whole
 * navigator (and lose route state) every time a chunk was still loading.
 *
 * Usage (module scope, so the lazy component identity stays stable):
 *   const HomeScreen = lazyScreen(() => import('@/screens/.../Home'), 'HomeScreen');
 */
import React, { Suspense } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { BRAND_COLORS, SPACING } from '@zaff-it/shared/tokens';
import { trackScreenSlow } from '@/services/telemetry';

/**
 * Shown for the few frames while a lazily imported route resolves. Deliberately
 * minimal: a spinner on the app canvas colour, so the hand-off to the real
 * screen does not flash white or jump the layout.
 */
export const ScreenLoadingFallback: React.FC = () => (
  <View style={styles.fallback} accessibilityLabel="Loading screen">
    <ActivityIndicator size="small" color={BRAND_COLORS.goldenYellow} />
  </View>
);

export function lazyScreen(
  loader: () => Promise<any>,
  exportName: string,
): React.ComponentType<any> {
  const LazyScreen = React.lazy(async () => {
    // screen_slow is measured HERE, not between navigation state changes: the
    // gap between two state changes is mostly the user's dwell time on the
    // previous screen, so a fast route reached after 2 idle minutes used to
    // report as slow. The route's real transition cost is this chunk's
    // download + evaluation, measured once per screen (React.lazy caches).
    const startedAt = Date.now();
    const module = await loader();
    trackScreenSlow(exportName, Date.now() - startedAt);
    const Screen = module?.[exportName];
    if (typeof Screen !== 'function') {
      throw new Error(
        `lazyScreen("${exportName}"): the module did not export a component`,
      );
    }
    return { default: Screen as React.ComponentType<any> };
  });

  const SplitScreen: React.FC<any> = (props) => (
    <Suspense fallback={<ScreenLoadingFallback />}>
      <LazyScreen {...props} />
    </Suspense>
  );
  SplitScreen.displayName = `LazyScreen(${exportName})`;
  return SplitScreen;
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    backgroundColor: BRAND_COLORS.cream,
  },
});
