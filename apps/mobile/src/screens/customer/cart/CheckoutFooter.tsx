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
import type { SURFACE_CREAM } from '@zaff-it/shared/tokens';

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
        style={[
          styles.bottomBar,
          { backgroundColor: surface.surface1, borderTopColor: surface.border },
        ]}
      >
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
