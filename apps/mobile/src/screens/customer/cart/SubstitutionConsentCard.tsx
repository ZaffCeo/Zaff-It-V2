/**
 * Out-of-stock instruction picker on checkout (258).
 *
 * Three answers to one question — "something in my basket is sold out by the
 * time the shop packs it, now what?" — and the default is the safe one:
 * 'ask' means the shop calls before replacing anything. 'allow' pre-approves
 * a similar substitute; 'never' skips the line and delivers the rest.
 *
 * The choice rides to checkout-create-order as `substitution_consent`, is
 * written onto the order, and is printed on the merchant's order card. What
 * it must never be is a silent default: until this card shipped, no order
 * carried the answer at all, and a shop that substituted was guessing.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BRAND_COLORS, RADII, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import type { SubstitutionConsent } from '@/features/checkout/quote';
import { styles as cartStyles } from './styles';

type ProcT = ReturnType<typeof getTranslation>;

export interface SubstitutionConsentCardProps {
  value: SubstitutionConsent;
  onChange: (value: SubstitutionConsent) => void;
  t: ProcT;
}

const OPTIONS: Array<{
  id: SubstitutionConsent;
  label: (t: ProcT) => string;
  hint: (t: ProcT) => string;
}> = [
  { id: 'ask', label: (t) => t.subOptionAsk, hint: (t) => t.subOptionAskHint },
  { id: 'allow', label: (t) => t.subOptionAllow, hint: (t) => t.subOptionAllowHint },
  { id: 'never', label: (t) => t.subOptionNever, hint: (t) => t.subOptionNeverHint },
];

export const SubstitutionConsentCard = ({ value, onChange, t }: SubstitutionConsentCardProps) => (
  <View style={[cartStyles.sectionCard, localStyles.card]}>
    <Text style={[cartStyles.sectionTitle, localStyles.title]}>{t.subConsentTitle}</Text>
    {OPTIONS.map((option) => {
      const selected = value === option.id;
      return (
        <Pressable
          key={option.id}
          onPress={() => onChange(option.id)}
          accessibilityRole="radio"
          accessibilityState={{ selected }}
          accessibilityLabel={option.label(t)}
          style={({ pressed }) => [
            localStyles.optionRow,
            selected ? localStyles.optionRowSelected : null,
            pressed ? localStyles.pressed : null,
          ]}
        >
          <View style={[localStyles.radio, selected ? localStyles.radioSelected : null]}>
            {selected ? <View style={localStyles.radioDot} /> : null}
          </View>
          <View style={localStyles.optionTextWrap}>
            <Text style={localStyles.optionLabel}>{option.label(t)}</Text>
            <Text style={localStyles.optionHint}>{option.hint(t)}</Text>
          </View>
        </Pressable>
      );
    })}
  </View>
);

const localStyles = StyleSheet.create({
  card: {
    backgroundColor: WARM.surface,
    borderColor: WARM.sandBorder,
    borderRadius: CARD_RADIUS,
    ...CARD_SHADOW,
  },
  title: {
    color: WARM.ink,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: TOUCH_TARGETS.recommendedSize + 6,
    borderRadius: RADII.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  optionRowSelected: {
    backgroundColor: WARM.sandTint,
  },
  pressed: {
    opacity: 0.75,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: RADII.full,
    borderWidth: 2,
    borderColor: WARM.sandBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    borderColor: BRAND_COLORS.goldenYellow,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  optionTextWrap: {
    flex: 1,
    gap: 1,
  },
  optionLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: WARM.ink,
  },
  optionHint: {
    fontSize: 12,
    lineHeight: 16,
    color: WARM.muted,
  },
});
