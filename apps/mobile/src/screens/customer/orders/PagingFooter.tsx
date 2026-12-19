/**
 * The last thing under the order list.
 *
 * ## Four states, and the one everybody forgets
 *
 * A list that pages has four endings, not one:
 *
 *  - **idle with more to come** — render nothing. A footer that is always present
 *    is a footer nobody reads.
 *  - **fetching** — a small spinner and "Loading older orders…".
 *  - **failed** — say so and offer a retry, because a silent stop is
 *    indistinguishable from the end of the list, and the customer pulls down to
 *    check a second time.
 *  - **genuinely finished** — "That's every order in your history."
 *
 * That last line is the one that gets skipped and it is the most valuable. Without
 * it, a history that simply stops looks like a bug; with it, the list looks
 * finished, and it answers the question ("is that all?") that made the customer
 * scroll this far in the first place.
 *
 * ## Why not `ActivityIndicator` everywhere
 *
 * A spinner implies "something is happening". When the answer is "nothing left",
 * showing a spinner is a small lie that costs the customer a wait. The state, not
 * the animation, decides what this renders.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { BRAND_COLORS, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export interface PagingFooterProps {
  loading: boolean;
  failed: boolean;
  exhausted: boolean;
  /** False when the list is empty — the empty state already says everything. */
  hasRows: boolean;
  onRetry: () => void;
}

export const PagingFooter: React.FC<PagingFooterProps> = ({
  loading,
  failed,
  exhausted,
  hasRows,
  onRetry,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  if (!hasRows) return null;

  if (loading) {
    return (
      <View style={styles.footer} accessibilityLabel={t.pgLoadingA11y}>
        <ActivityIndicator size="small" color={BRAND_COLORS.goldenYellowPressed} />
        <Text style={[styles.text, { color: SURFACE_CREAM.textMuted }]}>{t.pgLoading}</Text>
      </View>
    );
  }

  if (failed) {
    return (
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t.pgRetryA11y}
        style={styles.footer}
        hitSlop={8}
      >
        <Text style={[styles.text, { color: BRAND_COLORS.goldInkDeep }]}>
          Could not load older orders · Tap to retry
        </Text>
      </Pressable>
    );
  }

  if (exhausted) {
    return (
      <View style={styles.footer}>
        <Text style={[styles.text, { color: SURFACE_CREAM.textMuted }]}>
          That&apos;s every order in your history.
        </Text>
      </View>
    );
  }

  /* More to come, nothing happening: the list should end on its own content. */
  return null;
};

const styles = StyleSheet.create({
  /*
   * Centred and quiet. This is a status line at the end of a list — anything loud
   * here reads as an error, and anything tall delays the moment the customer sees
   * the content stop.
   */
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 20,
  },
  text: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
});
