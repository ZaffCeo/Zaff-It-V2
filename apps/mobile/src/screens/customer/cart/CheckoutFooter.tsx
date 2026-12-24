/**
 * The checkout footer: the price-movement notice and the swipe that pays.
 *
 * Extracted from `CartCheckoutScreen` for two reasons. The screen had reached its
 * line budget (950, see `docs/CODE_STRUCTURE.md`), and this block is the one part
 * of it that is pure presentation: it decides nothing about the order, it only
 * carries what the screen already decided — whether the quote drifted, whether the
 * payment is in flight, and what the swipe should say.
 *
 * The amount arrives formatted rather than as paise: the app has exactly one money
 * formatter and a footer that formatted its own number would be the second.
 */
import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import type { SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { InfinitySplitLoopSlider } from '@/features/checkout/components/InfinitySplitLoopSlider';
import { PriceDriftBanner } from './PriceDriftBanner';
import { styles } from './styles';

export interface CheckoutFooterProps {
  /** The amount, already formatted by the screen's formatter. */
  amountLabel: string;
  /** Accessibility verb, e.g. "Slide to Pay". */
  ctaLabel: string;
  /** Retained for caller compatibility; slider shows spinner automatically while submitting. */
  waitingLabel?: string;
  /** Prompt left of infinity glyph, e.g. "Slide ∞". */
  promptLabel?: string;
  /** Prompt suffix right of infinity glyph, e.g. "to Pay". */
  promptSuffix?: string;
  /** Confirmed state, e.g. "Order Confirmed". */
  confirmedLabel: string;
  onSubmit: () => void;
  submitting: boolean;
  paid: boolean;
  blocked: boolean;
  /** Price movement since the basket was priced, if any. */
  drift: React.ComponentProps<typeof PriceDriftBanner>['drift'];
  formatPaise: (paise: number) => string;
  /** Optional bottom margin inset when tabs are shown. */
  bottomInset?: number;
  /**
   * Why the slider is dimmed, shown in the footer itself.
   */
  blockedReason?: string | null;
  /** Reports the footer's height so the list can pad for it. */
  onHeight?: (height: number) => void;
  surface: typeof SURFACE_CREAM;
}

export function CheckoutFooter({
  amountLabel,
  ctaLabel,
  promptLabel = 'Slide ∞',
  promptSuffix = 'to Pay',
  confirmedLabel,
  onSubmit,
  submitting,
  paid,
  blocked,
  drift,
  formatPaise,
  bottomInset = 0,
  blockedReason = null,
  onHeight,
  surface,
}: CheckoutFooterProps): React.ReactElement {
  return (
    <>
      <PriceDriftBanner drift={drift} formatPaise={formatPaise} />

      <View
        onLayout={(event) => onHeight?.(event.nativeEvent.layout.height)}
        style={[
          styles.bottomBar,
          {
            backgroundColor: surface.surface1,
            borderTopColor: surface.border,
            marginBottom: bottomInset,
          },
        ]}
      >
        {blocked && blockedReason ? (
          <Text style={[styles.blockedReason, { color: surface.textMuted }]}>{blockedReason}</Text>
        ) : null}
        <View style={styles.bottomCtaWrap}>
          <InfinitySplitLoopSlider
            amountLabel={amountLabel}
            promptLabel={promptLabel}
            promptSuffix={promptSuffix}
            confirmedLabel={confirmedLabel}
            accessibilityLabel={`${ctaLabel} ${amountLabel}`}
            onComplete={onSubmit}
            disabled={blocked}
            isLoading={submitting}
            paid={paid}
            testID="checkout-pay-button"
          />
        </View>
      </View>
    </>
  );
}

export default CheckoutFooter;
