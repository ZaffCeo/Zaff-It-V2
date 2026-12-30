/**
 * The checkout footer: the price-movement notice and the fixed primary pay button.
 *
 * Replaces the swipe slider with a responsive, accessible Obsidian & Gold button
 * pinned to the bottom of checkout so one clean tap proceeds directly to Cash order
 * placement or ZAFF-IT's Payment Page without accidental drag failures.
 */
import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/LocalizedText';
import { FrostedSurface } from '@/shared/ui';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  RADII,
  SPACING,
  TOUCH_TARGETS,
  type SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { GLASS_SURFACE, PILL_RADIUS, PILL_SHADOW, TABULAR, WARM } from '@zaff-it/shared/warm';

import { PriceDriftBanner } from './PriceDriftBanner';
import { styles } from './styles';

export interface CheckoutFooterProps {
  /** The amount, already formatted by the screen's formatter. */
  amountLabel: string;
  /** Primary action verb, e.g. "Proceed to Pay" / "Place Cash Order". */
  ctaLabel: string;
  /** Optional micro-context below the primary verb, e.g. "UPI (Fastest)". */
  subLabel?: string;
  /** Label shown while an order/payment request is in flight. */
  waitingLabel?: string;
  /** Payment context badge icon. */
  mode?: 'online' | 'cod' | 'guest';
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
  /** Why the button is dimmed, shown cleanly above the CTA. */
  blockedReason?: string | null;
  /** Reports the footer's height so the list can pad for it. */
  onHeight?: (height: number) => void;
  surface: typeof SURFACE_CREAM;
}

export function CheckoutFooter({
  amountLabel,
  ctaLabel,
  subLabel,
  waitingLabel = ctaLabel,
  mode = 'online',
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
  surface: _surface,
}: CheckoutFooterProps): React.ReactElement {
  const insets = useSafeAreaInsets();
  const isDisabled = blocked || submitting || paid;
  const badgeIcon = mode === 'cod' ? 'cash-outline' : mode === 'guest' ? 'person-outline' : 'flash';

  return (
    <>
      <PriceDriftBanner drift={drift} formatPaise={formatPaise} />

      <View
        onLayout={(event) => onHeight?.(event.nativeEvent.layout.height)}
        style={[
          styles.bottomBar,
          localStyles.footerShell,
          {
            backgroundColor: GLASS_SURFACE.light.fillStrong,
            borderTopColor: GLASS_SURFACE.light.border,
            marginBottom: bottomInset,
            paddingBottom: Math.max(SPACING.md, insets.bottom),
          },
        ]}
      >
        {blocked && blockedReason ? (
          <FrostedSurface tone="warm" style={localStyles.reasonPill} showSpecularTop={false}>
            <Ionicons
              name="information-circle-outline"
              size={15}
              color={BRAND_COLORS.goldPressedText}
            />
            <Text style={localStyles.reasonText} numberOfLines={2}>
              {blockedReason}
            </Text>
          </FrostedSurface>
        ) : null}

        <View style={styles.bottomCtaWrap}>
          {paid ? (
            <View
              testID="checkout-cta-confirmed"
              accessibilityRole="button"
              accessibilityState={{ disabled: true }}
              accessibilityLiveRegion="polite"
              accessibilityLabel={`${confirmedLabel} ${amountLabel}`}
              style={[localStyles.ctaBase, localStyles.ctaPaid]}
            >
              <View style={localStyles.paidIconWrap} accessibilityElementsHidden>
                <Ionicons name="checkmark" size={18} color={WARM.mintInk} />
              </View>
              <Text style={localStyles.paidText} numberOfLines={1}>
                {confirmedLabel} • {amountLabel}
              </Text>
            </View>
          ) : (
            <Pressable
              testID="checkout-pay-button"
              onPress={onSubmit}
              disabled={isDisabled}
              accessibilityRole="button"
              accessibilityState={{ disabled: blocked, busy: submitting }}
              accessibilityLabel={`${ctaLabel} ${amountLabel}`}
              style={({ pressed }) => [
                localStyles.ctaBase,
                localStyles.ctaObsidian,
                blocked ? localStyles.ctaBlocked : null,
                pressed && !isDisabled ? localStyles.ctaPressed : null,
              ]}
            >
              <LinearGradient
                colors={[...BRAND_GRADIENTS.goldWarm]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={localStyles.leadBadge}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color={WARM.ink} />
                ) : (
                  <Ionicons name={badgeIcon} size={18} color={WARM.ink} />
                )}
              </LinearGradient>

              <View style={localStyles.labelCol}>
                <Text style={localStyles.ctaTitle} numberOfLines={1}>
                  {submitting ? waitingLabel : ctaLabel}
                </Text>
                {!submitting && subLabel ? (
                  <Text style={localStyles.ctaSub} numberOfLines={1}>
                    {subLabel}
                  </Text>
                ) : null}
              </View>

              <LinearGradient
                colors={[...BRAND_GRADIENTS.goldWarm]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={localStyles.amountPill}
              >
                <Text style={localStyles.amountText} numberOfLines={1}>
                  {amountLabel}
                </Text>
                <Ionicons name="arrow-forward" size={15} color={WARM.ink} />
              </LinearGradient>
            </Pressable>
          )}
        </View>
      </View>
    </>
  );
}

const localStyles = StyleSheet.create({
  footerShell: {
    shadowColor: WARM.shadow,
    shadowOpacity: 0.085,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -5 },
    elevation: 8,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blur,
          WebkitBackdropFilter: GLASS_SURFACE.light.blur,
          boxShadow: '0 -8px 26px rgba(24, 26, 32, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
        } as unknown as ViewStyle)
      : null),
  },
  reasonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    marginBottom: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: WARM.sandTint,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
  },
  reasonText: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: BRAND_COLORS.goldPressedText,
    textAlign: 'center',
  },
  ctaBase: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGETS.primaryCtaHeight + 4,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 10,
    borderRadius: PILL_RADIUS,
    gap: SPACING.sm,
    ...PILL_SHADOW,
  },
  ctaObsidian: {
    backgroundColor: WARM.ink,
    borderWidth: 1.5,
    borderColor: WARM.gold,
  },
  ctaPaid: {
    justifyContent: 'center',
    backgroundColor: WARM.mintInk,
    borderWidth: 1.5,
    borderColor: WARM.mintDot,
  },
  ctaBlocked: {
    opacity: 0.52,
  },
  ctaPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  leadBadge: {
    width: 38,
    height: 38,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  labelCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  ctaTitle: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800',
    color: WARM.surface,
  },
  ctaSub: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    color: BRAND_COLORS.goldenYellowLight,
    marginTop: 1,
  },
  amountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: PILL_RADIUS,
    flexShrink: 0,
  },
  amountText: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '900',
    color: WARM.ink,
    ...TABULAR,
  },
  paidIconWrap: {
    width: 28,
    height: 28,
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paidText: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800',
    color: WARM.surface,
    ...TABULAR,
  },
});

export default CheckoutFooter;
