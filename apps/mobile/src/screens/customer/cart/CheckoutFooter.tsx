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

import { SwipeToPay } from '@/features/checkout/swipeToPay/SwipeToPay';
import { PriceDriftBanner } from './PriceDriftBanner';
import { styles } from './styles';

export interface CheckoutFooterProps {
  /** The amount, already formatted by the screen's formatter. */
  amountLabel: string;
  label: string;
  releaseLabel: string;
  payingLabel: string;
  paidLabel: string;
  blockedLabel: string;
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
  label,
  releaseLabel,
  payingLabel,
  paidLabel,
  blockedLabel,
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
            The last action before money leaves is a swipe, not a tap: a drag
            across the width of the phone is hard to do by accident, and the amount
            rides on the same control so the number and the action stay one thing.
            Threshold, spring-back and screen-reader operation live in
            `features/checkout/swipeToPay`; the scene's look will come from the
            founder's design through `swipeToPaySkin.ts`.
          */}
          <SwipeToPay
            label={label}
            amountLabel={amountLabel}
            releaseLabel={releaseLabel}
            payingLabel={payingLabel}
            paidLabel={paidLabel}
            blockedLabel={blockedLabel}
            accessibilityLabel={`${label} ${amountLabel}`}
            onSubmit={onSubmit}
            submitting={submitting}
            paid={paid}
            blocked={blocked}
            testID="checkout-swipe-to-pay"
          />
        </View>
      </View>
    </>
  );
}

export default CheckoutFooter;
