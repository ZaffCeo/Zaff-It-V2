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
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, type SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { PriceDriftBanner } from './PriceDriftBanner';
import { styles } from './styles';

export interface CheckoutFooterProps {
  /** The amount, already formatted by the screen's formatter. */
  amountLabel: string;
  /** The button's own words, e.g. "Proceed to Pay". */
  ctaLabel: string;
  /** What it says while the order is being placed. */
  waitingLabel: string;
  /** Confirmed state, e.g. "Order Confirmed". */
  confirmedLabel: string;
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
  ctaLabel,
  waitingLabel,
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
            /* The dock floats over the screen; the slider must sit above it. */
            marginBottom: bottomInset,
          },
        ]}
      >
        {blocked && blockedReason ? (
          <Text style={[styles.blockedReason, { color: surface.textMuted }]}>{blockedReason}</Text>
        ) : null}
        <View style={styles.bottomCtaWrap}>
          {/*
            A button, not a drag. The swipe was a nice idea that cost a customer a
            gesture before they could even see what they were paying with; the
            button opens the payment page, which is where the choosing happens.
            It still refuses to fire while the quote is unverified or the address
            is missing — a dead-looking button with a sentence beside it beats a
            gesture that silently does nothing.
          */}
          <Pressable
            onPress={onSubmit}
            disabled={blocked || submitting || paid}
            accessibilityRole="button"
            accessibilityLabel={`${paid ? confirmedLabel : ctaLabel} ${amountLabel}`}
            accessibilityState={{ disabled: blocked || submitting || paid, busy: submitting }}
            style={({ pressed }) => [
              styles.payButton,
              (blocked || submitting) && styles.payButtonDim,
              pressed && styles.payButtonPressed,
            ]}
            testID="checkout-pay-button"
          >
            <Text numberOfLines={1} style={styles.payButtonText}>
              {paid ? confirmedLabel : `${submitting ? waitingLabel : ctaLabel} • ${amountLabel}`}
            </Text>
            {paid ? (
              <Ionicons name="checkmark-circle" size={20} color={BRAND_COLORS.goldenYellow} />
            ) : (
              <Ionicons name="chevron-forward" size={20} color={BRAND_COLORS.goldenYellow} />
            )}
          </Pressable>
        </View>
      </View>
    </>
  );
}

export default CheckoutFooter;
