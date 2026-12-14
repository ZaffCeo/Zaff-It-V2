/**
 * "120 Z-Coins expire soon" - the warning the wallet never had.
 *
 * ── WHY A CARD AND NOT A LINE ───────────────────────────────────────────────
 * A coin that disappears is indistinguishable from a coin that was stolen. The
 * wallet prints coins next to rupees all day; the expiry policy (`025`, R3) is
 * correct and completely invisible, so the only moment a customer learns it exists
 * is when the nightly sweep zeroes their balance. This card is that rule, said out
 * loud, while there is still time to spend the coins.
 *
 * ── WHY IT IS NOT TAPPABLE ─────────────────────────────────────────────────
 * There is nothing to navigate to that would change the date. A pressable that jumps
 * to the perks list would be a promise the platform cannot keep (most perks are not
 * redeemable yet - see `walletRewards.ts`), so this is information, not a button:
 * no pressable, no accessibility role to invent.
 *
 * ── WHY THE NUMBER IS NEVER COMPUTED HERE ──────────────────────────────────
 * `expiryNotice()` (features/customer/walletExpiry.ts) owns which window wins and
 * which numbers are trustworthy; the SQL owns the numbers themselves. This file only
 * decides where to put them.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  RADII,
  SEMANTIC_RAMPS,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import type { ChromeMode } from '@/components/Chrome';
import type { TranslationDictionary } from '@/i18n/types';

import type { ExpiryNotice } from '../walletExpiry';

export const CoinsExpiryCard: React.FC<{
  mode: ChromeMode;
  notice: ExpiryNotice;
  t: TranslationDictionary;
}> = ({ mode, notice, t }) => {
  const surface = mode === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
  /* A week is a deadline; a month is a nudge. Same card, different weight - the
   * wording carries it, and the border only reinforces what the sentence says. */
  const urgent = notice.window === 'week';
  const accent = urgent ? SEMANTIC_RAMPS.warning.textOnSurface : surface.textMuted;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: surface.surface1,
          borderColor: urgent ? BRAND_COLORS.goldenYellow : surface.border,
        },
      ]}
    >
      <Ionicons name={urgent ? 'hourglass' : 'time-outline'} size={18} color={accent} />
      <View style={styles.body}>
        <Text style={[styles.title, { color: surface.textPrimary }]}>
          {t.walletExpiryNotice.replace('{coins}', String(notice.coins))}
        </Text>
        <Text style={[styles.hint, { color: surface.textMuted }]}>{t.walletExpiryHint}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...TYPOGRAPHY.bodySm,
    fontWeight: '800',
  },
  hint: {
    ...TYPOGRAPHY.captionMin,
  },
});
