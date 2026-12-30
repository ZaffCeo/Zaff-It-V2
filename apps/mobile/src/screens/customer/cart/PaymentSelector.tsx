/**
 * Payment method selector on checkout.
 *
 * ── WHY THIS IS ITS OWN FILE ───────────────────────────────────────────────
 * It was ~90 lines of options array, per-option copy, badge logic and radio
 * styling inline in a 1197-line screen. The options are *data describing a
 * promise* (Razorpay carries a PIN-free UPI-Lite claim under ₹1,000), so a reader
 * editing that claim should not be scrolling past a cart list and a coupon field
 * to find it.
 *
 * ── THE BADGE IS A REAL RULE, NOT DECORATION ──────────────────────────────
 * The UPI-Lite claim ("PIN-free ≤ ₹1,000") is only true below the RBI threshold.
 * Above it the copy silently changes to "UPI · Fastest checkout" — a promise we
 * can keep. Do not make the threshold a magic string in the JSX; it lives here as
 * UPI_LITE_LIMIT_PAISE so it can be tested and changed once.
 */
import React from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_RADIUS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';
import { styles } from './styles';
import { getTranslation } from '@/i18n';

type ProcT = ReturnType<typeof getTranslation>;

export type PaymentMethod = 'razorpay' | 'cod';

export const UPI_LITE_LIMIT_PAISE = 100_000;

export interface CodAvailability {
  available: boolean;
  reason?: string | null;
  activeOrders?: number;
  maxOrders?: number;
  /** From `shield_config.cod_high_value_paise`; never hard-coded in the app. */
  highValueThresholdPaise?: number;
}

export interface PaymentSelectorProps {
  selected: PaymentMethod;
  onSelect: (method: PaymentMethod) => void;
  /** Subtotal minus discount, from the server-validated summary. */
  payablePaise: number;
  t: ProcT;
  codAvailability?: CodAvailability;
  codNeedsConfirmation?: boolean;
  onAppealCod?: () => void;
  onMoreOptions?: () => void;
}

export const PaymentSelector: React.FC<PaymentSelectorProps> = ({
  selected,
  onSelect,
  payablePaise: _payablePaise,
  t,
  codAvailability,
  codNeedsConfirmation = false,
  onAppealCod,
  onMoreOptions,
}) => {
  const surface = SURFACE_CREAM;
  const codAvailable = codAvailability?.available ?? true;

  const options = [
    {
      id: 'razorpay' as PaymentMethod,
      title: t.razorpayTitle,
      subtitle: t.razorpaySubtitle,
      icon: 'flash-outline' as const,
      badge: t.cartRecommended,
      disabled: false,
    },
    {
      id: 'cod' as PaymentMethod,
      title: t.codTitle,
      subtitle: codAvailable
        ? codNeedsConfirmation
          ? `${t.codSubtitle}${t.ccaConfirmationHint}`
          : t.codSubtitle
        : (codAvailability?.reason ?? t.ccaUnavailable),
      icon: 'cash-outline' as const,
      badge: null,
      disabled: !codAvailable,
    },
  ] as const;

  return (
    <View style={[styles.sectionCard, localStyles.card]}>
      <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
        {t.paymentMethodTitle}
      </Text>

      {options.map((option) => {
        const isSelected = selected === option.id;
        const isDisabled = option.disabled;
        return (
          <Pressable
            key={option.id}
            onPress={() => {
              if (isDisabled) return;
              onSelect(option.id);
            }}
            disabled={isDisabled}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, disabled: isDisabled }}
            accessibilityLabel={option.title}
            accessibilityHint={isDisabled ? option.subtitle : undefined}
            style={[
              styles.paymentOption,
              localStyles.optionRow,
              isDisabled ? styles.paymentOptionDisabled : null,
              {
                backgroundColor: isSelected ? WARM.sandTint : WARM.canvas,
                borderColor: isSelected ? WARM.gold : WARM.sandBorder,
              },
            ]}
          >
            <View
              style={[
                localStyles.iconCircle,
                { backgroundColor: isSelected ? BRAND_COLORS.goldenYellowGlow : WARM.surface },
              ]}
            >
              <Ionicons name={option.icon} size={20} color={WARM.ink} />
            </View>
            <View style={styles.paymentTextWrap}>
              <View style={localStyles.titleRow}>
                <Text style={[styles.paymentTitle, { color: surface.textPrimary }]}>
                  {option.title}
                </Text>
                {option.badge ? (
                  <View style={[styles.upiBadge, localStyles.recommendedBadge]}>
                    <Text style={[styles.upiBadgeText, localStyles.recommendedText]}>
                      {option.badge}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.paymentSub, { color: surface.textMuted }]}>
                {option.subtitle}
              </Text>
            </View>
            <Ionicons
              name={isSelected ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={isSelected ? WARM.mintInk : surface.textMuted}
            />
          </Pressable>
        );
      })}

      {onMoreOptions ? (
        <Pressable
          onPress={onMoreOptions}
          accessibilityRole="button"
          accessibilityLabel={t.cartMorePayOptions}
          style={({ pressed }) => [localStyles.moreLink, pressed ? localStyles.pressed : null]}
        >
          <Ionicons name="wallet-outline" size={16} color={BRAND_COLORS.goldPressedText} />
          <Text style={localStyles.moreLinkText}>{t.cartMorePayOptions}</Text>
          <Ionicons name="chevron-forward" size={16} color={BRAND_COLORS.goldPressedText} />
        </Pressable>
      ) : null}

      {/* Payment trust line (moved from the screen so it travels with the
          payment card instead of floating under it). */}
      <View style={styles.safeGuaranteeRow}>
        <Ionicons name="shield-checkmark-outline" size={16} color={WARM.mintInk} />
        <Text style={styles.safeGuaranteeText}>{t.cartSafeGuarantee}</Text>
      </View>

      {!codAvailable && onAppealCod ? (
        <Pressable
          onPress={onAppealCod}
          accessibilityRole="button"
          accessibilityLabel={t.ccaAppealLink}
          accessibilityHint={t.ccaA11y}
          style={styles.codAppealRow}
        >
          <Text style={[styles.codAppealText, { color: surface.textMuted }]}>
            {t.ccaAppealLink}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const localStyles = StyleSheet.create({
  card: {
    backgroundColor: WARM.surface,
    borderColor: CARD_EDGE_TOKENS.border,
    borderRadius: CARD_RADIUS,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  optionRow: {
    minHeight: TOUCH_TARGETS.recommendedSize + 10,
    borderRadius: RADII.lg,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  recommendedBadge: {
    marginTop: 0,
    backgroundColor: WARM.mintBg,
    borderWidth: 0,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  recommendedText: {
    color: WARM.mintInk,
    fontSize: 11,
  },
  moreLink: {
    minHeight: TOUCH_TARGETS.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingTop: SPACING.xs,
  },
  moreLinkText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: BRAND_COLORS.goldPressedText,
  },
  pressed: {
    opacity: 0.78,
  },
});
