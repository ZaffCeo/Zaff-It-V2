/**
 * "You're about 1.2 km from this address."
 *
 * One line under the address card, on the checkout screen, at the only moment it can
 * still help. Presentational only — the distance comes from
 * `features/address/useAddressDrift.ts`, the words from the dictionary.
 *
 * ## What it may never do
 *
 * Block payment, change the address, or appear when we are unsure. It is a nudge: a
 * customer who ignores it pays in one tap, exactly as before. `driftTone` returns
 * "near" for a missing number, so a broken coordinate renders nothing rather than
 * accusing somebody of getting their own address wrong.
 *
 * The two actions are the two ways out, and neither of them is a trap: "Change
 * address" opens the same picker the card above it does, and "It's correct" simply
 * closes the bar (for this checkout — nothing is remembered).
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';

import { Text } from '@/components/LocalizedText';
import { driftTone, formatKm } from '@/features/address/distance';
import { useAddressDrift } from '@/features/address/useAddressDrift';
import type { TranslationDictionary } from '@/i18n/types';

export interface AddressDriftBarProps {
  /** Metres between the device and the chosen address. Null or NaN renders nothing. */
  metres: number | null;
  t: TranslationDictionary;
  /** Opens the address picker — the same handler the address card uses. */
  onChange: () => void;
  /** "It's correct": hides the bar for this checkout. */
  onCorrect: () => void;
}

export const AddressDriftBar: React.FC<AddressDriftBarProps> = ({
  metres,
  t,
  onChange,
  onCorrect,
}) => {
  const tone = driftTone(metres ?? Number.NaN);
  if (tone === 'near' || metres === null) return null;

  const title =
    tone === 'wrong-place'
      ? t.checkoutDriftWrongPlace
      : t.checkoutDriftFar.replace('{km}', formatKm(metres));

  return (
    <View
      style={styles.bar}
      accessibilityLabel={title}
      /* Announced once and politely — never as an alert, which would interrupt a
         screen reader mid-sentence and make a nudge sound like a failure. */
      accessibilityLiveRegion="polite"
    >
      <View style={styles.row}>
        <Ionicons name="navigate-circle" size={22} color={BRAND_COLORS.goldInkDeep} />
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={onChange}
          accessibilityRole="button"
          accessibilityLabel={t.checkoutDriftChange}
          style={styles.changeBtn}
          hitSlop={8}
        >
          <Text style={styles.changeText}>{t.checkoutDriftChange}</Text>
        </Pressable>
        <Pressable
          onPress={onCorrect}
          accessibilityRole="button"
          accessibilityLabel={t.checkoutDriftCorrect}
          hitSlop={8}
        >
          <Text style={styles.correctText}>{t.checkoutDriftCorrect}</Text>
        </Pressable>
      </View>
    </View>
  );
};

/**
 * The container the checkout screen mounts: it owns the question ("is the device
 * near this address?") and the answer ("the customer said it is fine"), so the
 * screen above it stays under its line budget and keeps only one line of markup.
 *
 * A second component rather than props on the first, because the bar must stay
 * renderable from a plain number — that is what makes its three states testable
 * without a GPS, a database or a React Native runtime.
 */
export const CheckoutAddressNudge: React.FC<{
  addressId: string | null;
  t: TranslationDictionary;
  onChange: () => void;
}> = ({ addressId, t, onChange }) => {
  const { metres, dismissed, dismiss } = useAddressDrift(addressId);
  if (dismissed) return null;
  return <AddressDriftBar metres={metres} t={t} onChange={onChange} onCorrect={dismiss} />;
};

const styles = StyleSheet.create({
  /* A 12 % brand wash, from the palette's own tint rather than a new hex. */
  bar: {
    backgroundColor: BRAND_COLORS.goldSoft,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    gap: SPACING.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  title: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    color: SURFACE_CREAM.textPrimary,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginLeft: 30 },
  changeBtn: {
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldInkDeep,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  changeText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    color: BRAND_COLORS.goldInkDeep,
  },
  correctText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '600',
    color: SURFACE_CREAM.textSecondary,
  },
});
