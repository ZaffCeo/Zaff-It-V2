/**
 * The bubble that says Zaffy is thinking.
 *
 * ## Why this exists
 *
 * Zaffy answers most questions from `faq.ts` in a few milliseconds, but the ones
 * that need the model take one to three seconds — and until now the screen said
 * nothing at all during that wait. The only feedback was a spinner *inside the
 * send button*, which is where the eye is not: it is on the transcript, waiting
 * for a reply. A customer who sees no bubble for two seconds taps send again.
 *
 * ## Why Lottie and not three dots
 *
 * The repo already ships four Lottie files and a native/web renderer
 * (`LocalLottie`); `zaff-indicator.json` was sitting unused. It is 2.6 KB, 36
 * frames at 60fps (0.6s), three layers — cheaper to draw than the shadow stack on
 * a product card, and it is the only *designed* asset in the app that reads as
 * "working".
 *
 * ## Degrading
 *
 * Every Lottie in this app is decorative, and on a 2G/3G connection or a
 * two-core device the web renderer is skipped entirely (`lottieAffordability`).
 * So the bubble never depends on the animation: the label carries the meaning,
 * the ring is a 28dp placeholder if the renderer does not arrive, and
 * reduce-motion freezes the loop instead of removing it.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { LocalLottie } from '@/components/LocalLottie';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { Text } from '@/components/LocalizedText';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { RADII, SPACING } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';

/** The ring is drawn at the same size as the bubble's text block, not scaled to fill it. */
const RING_SIZE = 28;

export function ZaffyThinkingBubble(): React.ReactElement {
  const reduced = usePrefersReducedMotion();
  const tr = getTranslation(useAppStore((st) => st.language));
  const label = tr.zaffyThinking;

  return (
    <View style={styles.row}>
      <View
        style={styles.bubble}
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityLiveRegion="polite"
      >
        <ZaffyMark size={16} color={WARM.ink} />
        <LocalLottie
          source={require('../assets/lottie/zaff-indicator.json')}
          autoPlay={!reduced}
          loop={!reduced}
          style={styles.ring}
        />
        <Text style={styles.label}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginBottom: SPACING.sm,
  },
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    backgroundColor: WARM.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
  },
  label: {
    color: WARM.muted,
    fontSize: 12,
    fontWeight: '600',
  },
});

export default ZaffyThinkingBubble;
