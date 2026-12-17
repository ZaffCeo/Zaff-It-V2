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
import { SPACING, type SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { InfinitySplitLoopSlider } from '@/features/checkout/components/InfinitySplitLoopSlider';
import { PriceDriftBanner } from './PriceDriftBanner';
import { styles } from './styles';

export interface CheckoutFooterProps {
  /** The amount, already formatted by the screen's formatter. */
  amountLabel: string;
  /** Text before the ∞, e.g. "Complete ∞". */
  promptLabel: string;
  /** Text after the ∞, e.g. "to Pay". */
  promptSuffix: string;
  /** Confirmed row's lead, e.g. "Order Confirmed". */
  confirmedLabel: string;
  /** Screen-reader label for the slider. */
  a11yLabel: string;
  onSubmit: () => void;
  submitting: boolean;
  paid: boolean;
  blocked: boolean;
  /** Price movement since the basket was priced, if any. */
  drift: React.ComponentProps<typeof PriceDriftBanner>['drift'];
  formatPaise: (paise: number) => string;
  /**
   * Height of the floating tab dock. The pay slider is the last thing on the
   * screen, and the dock is drawn over the screen — without this the slider
   * renders underneath it, visible only as the sliver between the dock and the
   * bottom edge, and the customer cannot start the gesture.
   */
  bottomInset?: number;
  /**
   * Why the slider is dimmed, shown in the footer itself. A dimmed control with
   * no sentence next to it reads as "the button is broken", which is exactly the
   * report this answers.
   */
  blockedReason?: string | null;
  /** Reports the footer's height so the list can pad for it. */
  onHeight?: (height: number) => void;
  surface: typeof SURFACE_CREAM;
}

export function CheckoutFooter({
  amountLabel,
  promptLabel,
  promptSuffix,
  confirmedLabel,
  a11yLabel,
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
      {/*
        Price movement, directly above the control the customer is about to use.
        Somewhere at the top of a long scroll would be missed; this is the one
        place the eye already is.
      */}
      <PriceDriftBanner drift={drift} formatPaise={formatPaise} />

      <View
        onLayout={(event) => onHeight?.(event.nativeEvent.layout.height)}
        style={[
          styles.bottomBar,
          {
            backgroundColor: surface.surface1,
            borderTopColor: surface.border,
            /*
             * The dock floats *over* the screen, so the slider must clear it — but
             * `marginBottom` cleared it with bare background underneath, and on a
             * phone that read as the pay bar floating in the middle of the screen
             * with a strip of nothing below it.
             *
             * The bar's own surface now continues *behind* the dock and only the
             * content is pushed up by the inset. One continuous ivory edge from the
             * slider to the bottom of the screen, which is what makes it look
             * attached to the phone rather than dropped on it.
             */
            marginBottom: 0,
            paddingBottom: SPACING.md + bottomInset,
          },
        ]}
      >
        {blocked && blockedReason ? (
          <Text style={[styles.blockedReason, { color: surface.textMuted }]}>{blockedReason}</Text>
        ) : null}
        <View style={styles.bottomCtaWrap}>
          {/*
            The last action before money leaves is the Infinity-Z drag, to the
            founder's design: two halves of one emblem that only meet at 88 % of
            the travel. Motion, geometry and palette live in
            `features/checkout/components/InfinitySplitLoopSlider`.
          */}
          <InfinitySplitLoopSlider
            amountLabel={amountLabel}
            promptLabel={promptLabel}
            promptSuffix={promptSuffix}
            confirmedLabel={confirmedLabel}
            accessibilityLabel={`${a11yLabel} ${amountLabel}`}
            onComplete={onSubmit}
            isLoading={submitting}
            paid={paid}
            disabled={blocked}
            testID="checkout-infinity-slider"
          />
        </View>
      </View>
    </>
  );
}

export default CheckoutFooter;
