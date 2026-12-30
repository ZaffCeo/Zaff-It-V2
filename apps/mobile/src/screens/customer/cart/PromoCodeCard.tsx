/**
 * PROMO & COUPON CODE — the one place on checkout where a discount is typed in.
 *
 * Extracted from `CartCheckoutScreen` in Pass 17 (the screen sat exactly on its
 * 1,050-line cap). The block was 83 lines of card, row, two mutually exclusive
 * buttons and a conditional feedback line.
 *
 * **The Apply / Remove switch is the whole point of this component.** Both
 * buttons occupy the same slot: you can only be typing a code (Apply) or holding
 * an applied one (Remove), never both. That is why `appliedCode` existing — not
 * the text in the box — drives which button renders. A customer who applies
 * ZAFFMAKRANA and then edits the input still sees "Remove", because what is
 * applied is what the server validated, not what they are currently typing.
 *
 * Validation stays in the screen: `onApply` / `onRemove` hit the coupon endpoint,
 * and the screen owns `promoFeedback` because that message is also read by the
 * summary card above.
 */
import React, { useEffect, useState } from 'react';
import { Text, TextInput } from '@/components/LocalizedText';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, STATUS_COLORS, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_RADIUS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { styles } from './styles';

interface Props {
  value: string;
  onChangeText: (v: string) => void;
  /** The code the server accepted, or null. Drives Apply vs Remove. */
  appliedCode: string | null;
  onApply: () => void;
  onRemove: () => void;
  /** Success line, empty-code line, or "code not valid" — the screen composes it. */
  feedback: string | null;
  /** True when the feedback is a real saving rather than a hint or an error. */
  discountApplied: boolean;
  /**
   * 209: the live launch coupon (LAUNCH15) while `cart-preview` reports its
   * window open. Rendered as a tappable line under the input — filling the
   * box only; Apply still takes the server's verdict.
   */
  launchCoupon: string | null;
  /** Puts the launch code in the input, ready for Apply. */
  onFillPromo: (code: string) => void;
  surface: {
    surface1: string;
    surface2: string;
    border: string;
    textPrimary: string;
    textMuted: string;
  };
}

export const PromoCodeCard: React.FC<Props> = ({
  value,
  onChangeText,
  appliedCode,
  onApply,
  onRemove,
  feedback,
  discountApplied,
  launchCoupon,
  onFillPromo,
  surface,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const [expanded, setExpanded] = useState(appliedCode !== null || feedback !== null);

  useEffect(() => {
    if (appliedCode !== null || feedback !== null) {
      setExpanded(true);
    }
  }, [appliedCode, feedback]);

  if (!expanded) {
    return (
      <Pressable
        onPress={() => setExpanded(true)}
        accessibilityRole="button"
        accessibilityLabel={t.cartHaveCoupon}
        style={({ pressed }) => [localStyles.collapsedCard, pressed ? localStyles.pressed : null]}
      >
        <View style={localStyles.ticketBadge}>
          <Ionicons name="pricetag" size={16} color={BRAND_COLORS.goldInkDeep} />
        </View>
        <Text style={localStyles.collapsedTitle} numberOfLines={1}>
          {t.cartHaveCoupon}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={WARM.muted} />
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.sectionCard,
        localStyles.expandedCard,
        { backgroundColor: surface.surface1, borderColor: WARM.sandBorder },
      ]}
    >
      <Pressable
        onPress={() => {
          if (appliedCode === null && feedback === null) setExpanded(false);
        }}
        accessibilityRole="button"
        accessibilityLabel={t.promoCardTitle}
        style={localStyles.headerRow}
      >
        <View style={localStyles.ticketBadge}>
          <Ionicons name="pricetag" size={15} color={BRAND_COLORS.goldInkDeep} />
        </View>
        <Text
          style={[styles.sectionTitle, localStyles.headerTitle, { color: surface.textPrimary }]}
        >
          {t.promoCardTitle}
        </Text>
        {appliedCode === null && feedback === null ? (
          <Ionicons name="chevron-up" size={18} color={WARM.muted} />
        ) : null}
      </Pressable>
      <View style={styles.promoRow}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={t.promoPlaceholder}
          placeholderTextColor={surface.textMuted}
          autoCapitalize="characters"
          style={[
            styles.promoInput,
            {
              backgroundColor: surface.surface2,
              borderColor: surface.border,
              color: surface.textPrimary,
            },
          ]}
        />
        {appliedCode !== null ? (
          <Pressable
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={t.promoRemoveA11y}
            style={[styles.promoBtn, { backgroundColor: STATUS_COLORS.errorBgLight }]}
          >
            <Text style={[styles.promoBtnText, { color: STATUS_COLORS.errorTextLight }]}>
              Remove
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onApply}
            accessibilityRole="button"
            accessibilityLabel={t.promoApplyA11y}
            style={[styles.promoBtn, { backgroundColor: BRAND_COLORS.goldenYellow }]}
          >
            <Text style={[styles.promoBtnText, { color: BRAND_COLORS.charcoalBlack }]}>Apply</Text>
          </Pressable>
        )}
      </View>
      {launchCoupon !== null && appliedCode === null ? (
        <Pressable
          onPress={() => onFillPromo(launchCoupon)}
          accessibilityRole="button"
          accessibilityLabel={t.promoLaunchOffer.replace('{code}', launchCoupon)}
          style={[styles.promoLaunch, { borderColor: WARM.mintInk, backgroundColor: WARM.mintBg }]}
        >
          <Text style={[styles.promoLaunchText, { color: WARM.mintInk }]}>
            {t.promoLaunchOffer.replace('{code}', launchCoupon)}
          </Text>
        </Pressable>
      ) : null}
      {feedback !== null ? (
        <Text
          style={[
            styles.promoFeedback,
            { color: discountApplied ? WARM.mintInk : surface.textMuted },
          ]}
        >
          {feedback}
        </Text>
      ) : null}
    </View>
  );
};

const localStyles = StyleSheet.create({
  collapsedCard: {
    minHeight: TOUCH_TARGETS.recommendedSize + 4,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: CARD_EDGE_TOKENS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  expandedCard: {
    borderRadius: CARD_RADIUS,
    borderColor: CARD_EDGE_TOKENS.border,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  ticketBadge: {
    width: 32,
    height: 32,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsedTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: WARM.ink,
  },
  headerRow: {
    minHeight: TOUCH_TARGETS.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  headerTitle: {
    flex: 1,
  },
});
