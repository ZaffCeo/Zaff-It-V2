import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, BRAND_FAMILY, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { styles } from './styles';
import { getTranslation } from '@/i18n';

type ProcT = ReturnType<typeof getTranslation>;

/**
 * ZaffID, as one row.
 *
 * ── WHY THE CARD BECAME A ROW ───────────────────────────────────────────────
 * `ZaffIdCard` was a full-width card with a brand chip, a title, a two-line
 * explainer and a status pill — roughly 150px of the screen, fifth from the top,
 * selling a product that cannot be claimed yet. On the tenth visit it is not an
 * introduction, it is an obstruction.
 *
 * ZaffID still deserves a place on this screen: it describes what the account
 * WILL be, and an account screen is where a customer looks for that. But it
 * deserves one row and one sentence.
 *
 * ── THE HONESTY RULES CARRY OVER UNCHANGED ──────────────────────────────────
 * `zaffid-coming-soon.test.ts` pins this surface, and this file must keep
 * passing it:
 *
 *   - an account that already holds a real ID sees the ID, not "Soon"
 *     (migration 029 issued real ones; telling those people their own identity
 *     is coming soon would be a lie about their own account);
 *   - no "Claim", "Create" or "Get ZaffID" affordance — there is nothing to
 *     claim and a control that cannot work is worse than none;
 *   - no hardcoded `ZAFF-XXXX` placeholder.
 *
 * The row still opens the explanation screen. It still never writes.
 */
export interface ZaffIdRowProps {
  zaffPublicId: string | null;
  zaffStatus: string | null;
  t: ProcT;
  onPress: () => void;
}

export const ZaffIdRow: React.FC<ZaffIdRowProps> = ({ zaffPublicId, zaffStatus, t, onPress }) => {
  const surface = SURFACE_CREAM;
  const issued = zaffPublicId !== null;
  const deactivated = zaffStatus === 'deactivated';

  /* Pill: deactivated wins over "active", because it is the state that needs
   * acting on. An ID that exists but is switched off is not "Soon". */
  const pill = deactivated
    ? {
        label: t.zaffidStatusDeactivated,
        fg: STATUS_COLORS.errorBright,
        bg: STATUS_COLORS.errorBgDark,
      }
    : issued
      ? {
          label: t.zaffidStatusActive,
          fg: BRAND_COLORS.electricGreen,
          bg: BRAND_COLORS.electricGreenSurface,
        }
      : {
          label: t.zaffidStatusComingSoon,
          fg: BRAND_FAMILY.onBrand,
          bg: BRAND_COLORS.goldenYellow,
        };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        issued ? `ZaffID ${zaffPublicId}. ${pill.label}` : `ZaffID. ${t.zaffidStatusComingSoon}`
      }
      accessibilityHint="Opens what ZaffID is and when it arrives"
      style={({ pressed }) => [
        styles.zaffIdRow,
        {
          backgroundColor: surface.surface2,
          borderColor: surface.border,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View style={[styles.zaffIdRowIcon, { backgroundColor: BRAND_COLORS.charcoalBlack }]}>
        <Ionicons name="id-card" size={15} color={BRAND_COLORS.goldenYellow} />
      </View>
      <View style={styles.zaffIdRowText}>
        {/* The status pill rides the title line. On the trailing edge it took 112dp
            of a 296dp row, leaving the subtitle 95dp — "Single sign-in…" and then
            "across Zaff …" even after it was allowed a second line. */}
        <View style={styles.zaffIdRowTitleRow}>
          <Text style={[styles.zaffIdRowTitle, { color: surface.textPrimary }]}>
            {issued ? `ZaffID · ${zaffPublicId}` : 'ZaffID'}
          </Text>
          <View style={[styles.zaffIdRowPill, { backgroundColor: pill.bg }]}>
            <Text style={[styles.zaffIdRowPillText, { color: pill.fg }]}>{pill.label}</Text>
          </View>
        </View>
        <Text numberOfLines={1} style={[styles.zaffIdRowSub, { color: surface.textMuted }]}>
          {t.accZaffIdSub}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={15} color={surface.textMuted} />
    </Pressable>
  );
};
