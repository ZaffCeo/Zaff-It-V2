/**
 * The loading shape of the back-office screens.
 *
 * The seven screens drew this too, and every skeleton was a flat grey `View` —
 * six different greys, no motion. A loading screen that does not move reads as a
 * crashed screen that has not finished painting; the shimmer is what says "this
 * is coming".
 *
 * Kept apart from `ScreenState` on purpose: the shimmer needs Reanimated, and a
 * screen that only has to draw a failure should not pay for an animation
 * runtime (nor does its render test have to mock one).
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackChip } from '@/components/Chrome';
import { useAppStore } from '@/store/useAppStore';
import { RADII, SPACING, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { ShimmerBox } from './PremiumKit';

const backToCustomer = () => useAppStore.getState().setRole('customer');

export interface ScreenSkeletonProps {
  /** Card blocks below the title bar. Defaults to 3. */
  rows?: number;
  /** Height of each card block in dp. Defaults to 140. */
  rowHeight?: number;
  /** The title bar above the cards. Off only where the screen has no title. */
  header?: boolean;
  /** `dashboard` draws the merchant home's real rhythm instead of plain cards. */
  variant?: 'cards' | 'dashboard';
  back?: boolean;
}

export const ScreenSkeleton: React.FC<ScreenSkeletonProps> = ({
  rows = 3,
  rowHeight = 140,
  header = true,
  variant = 'cards',
  back = true,
}) => (
  <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    {back ? <ScreenBackChip fallback={backToCustomer} /> : null}
    <View style={styles.wrap}>
      {header ? <ShimmerBox width="55%" height={22} radius={RADII.sm} /> : null}
      {variant === 'dashboard' ? (
        <>
          <ShimmerBox width="100%" height={150} radius={RADII.lg} />
          <View style={styles.row}>
            <ShimmerBox width="100%" height={96} radius={RADII.lg} style={styles.half} />
            <ShimmerBox width="100%" height={96} radius={RADII.lg} style={styles.half} />
          </View>
          <ShimmerBox width="100%" height={120} radius={RADII.lg} />
        </>
      ) : (
        Array.from({ length: rows }, (_, i) => (
          <ShimmerBox key={i} width="100%" height={rowHeight} radius={RADII.lg} />
        ))
      )}
    </View>
  </SafeAreaView>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SURFACE_DARK.background },
  wrap: { padding: SPACING.screenPadding, gap: SPACING.md },
  row: { flexDirection: 'row', gap: SPACING.md },
  half: { flex: 1 },
});
