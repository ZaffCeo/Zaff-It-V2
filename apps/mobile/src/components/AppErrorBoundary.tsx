/**
 * App-level error boundary (P0 fix).
 *
 * Before this, ANY render-time throw (a null field on a live payload, a bad
 * token in a chart, a third-party component) unmounted the whole React tree and
 * left the user on a blank screen with no way back — the exact failure the
 * founder kept seeing on the deployed web build.
 *
 * Renders a branded, actionable fallback and lets the user retry the tree
 * without restarting the app. Uses plain RN Text so a crash inside the i18n
 * provider cannot break the fallback itself.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { captureError } from '@/services/telemetry';

type Props = { children: React.ReactNode };
type State = { error: Error | null };

export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    captureError(error, 'AppErrorBoundary', { component_stack: info.componentStack ?? '' });
    if (__DEV__) console.error('[AppErrorBoundary]', error);
  }

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;

    return (
      <View style={styles.container} accessibilityRole="alert">
        <View style={styles.badge}>
          <Ionicons name="construct-outline" size={30} color={BRAND_COLORS.charcoalBlack} />
        </View>
        <Text style={styles.title}>Kuch galat ho gaya</Text>
        <Text style={styles.message}>
          Screen load nahi ho payi. Aapka data safe hai — neeche “Try again” dabaiye.
        </Text>
        {__DEV__ ? (
          <Text style={styles.detail} numberOfLines={4}>
            {error.message}
          </Text>
        ) : null}
        <Pressable
          onPress={this.handleRetry}
          accessibilityRole="button"
          accessibilityLabel="Try again"
          style={({ pressed }) => [styles.button, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Ionicons name="refresh" size={18} color={BRAND_COLORS.charcoalBlack} />
          <Text style={styles.buttonLabel}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    backgroundColor: SURFACE_LIGHT.background,
    gap: SPACING.sm,
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  title: {
    color: SURFACE_LIGHT.textPrimary,
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: SURFACE_LIGHT.textSecondary,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: TYPOGRAPHY.bodyMd.lineHeight,
    textAlign: 'center',
    maxWidth: 320,
  },
  detail: {
    color: SURFACE_LIGHT.textMuted,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    textAlign: 'center',
    maxWidth: 320,
  },
  button: {
    marginTop: SPACING.md,
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    minWidth: 180,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  buttonLabel: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
});
