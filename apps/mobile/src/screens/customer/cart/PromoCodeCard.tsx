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
import React from 'react';
import { Text, TextInput } from '@/components/LocalizedText';
import { Pressable, View } from 'react-native';
import { BRAND_COLORS, STATUS_COLORS } from '@zaff-it/shared/tokens';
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
  /*
   * The card reads the language itself rather than taking it as a prop: the checkout
   * screen only hands it `surface` for theme, and threading a dictionary through every
   * leaf would put the same line in five parents. It is the same store read the sheet
   * and the account screen use.
   */
  const t = getTranslation(useAppStore((s) => s.language));
  return (
    <View
      style={[
        styles.sectionCard,
        { backgroundColor: surface.surface1, borderColor: surface.border },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>{t.promoCardTitle}</Text>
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
          style={[styles.promoLaunch, { borderColor: BRAND_COLORS.electricGreen }]}
        >
          <Text style={[styles.promoLaunchText, { color: BRAND_COLORS.electricGreen }]}>
            {t.promoLaunchOffer.replace('{code}', launchCoupon)}
          </Text>
        </Pressable>
      ) : null}
      {feedback !== null ? (
        <Text
          style={[
            styles.promoFeedback,
            { color: discountApplied ? BRAND_COLORS.electricGreen : surface.textMuted },
          ]}
        >
          {feedback}
        </Text>
      ) : null}
    </View>
  );
};
