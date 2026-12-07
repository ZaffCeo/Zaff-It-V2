/**
 * The ZaffID card on the account screen.
 *
 * ── WHAT THIS CARD SAYS NOW ───────────────────────────────────────────────
 * ZaffID is being built as its own product (`ZaffID`, by ZaffMind Technologies)
 * and will become the single identity across every Zaff app. Until that ships,
 * this card's job is to *introduce* it — not to sell a claim.
 *
 * ── THE ONE THING THIS CARD MUST NOT DO ───────────────────────────────────
 * Lie in either direction.
 *
 * The database has had `zaff_identities`, identity issuance and a public-ID
 * format since migration 029. Some accounts therefore already hold a real
 * ZaffID. A card that said "Coming Soon" to those people would be telling them
 * their own identity does not exist — and the screen behind it would disagree,
 * because it reads the identity back.
 *
 * So the card has two states and both are honest:
 *
 *   no identity yet → the Coming Soon card (the normal case)
 *   identity exists → the ID itself, with its real status
 *
 * ── WHY THE COPY IS SHAPED LIKE THIS ──────────────────────────────────────
 * "One Identity. Every Zaff Product." is the promise. "Coming Soon" is the
 * status. Between them they must not imply you can claim one today, so there is
 * no CTA word anywhere: the card opens an *explanation*, and the explanation
 * says what will happen and what will not.
 *
 * The line "A public ID is never used to sign in" stays wherever a real ID is
 * shown: a ZaffID looks like a handle, so a customer reasonably wonders whether
 * it is a credential. Saying plainly that it is a label, not a password, is the
 * difference between a feature and a phishing lesson.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { styles } from './styles';
import { getTranslation } from '@/i18n';

type ProcT = ReturnType<typeof getTranslation>;

export interface ZaffIdCardProps {
  /** The customer's public ZaffID, or null if they have not been issued one. */
  zaffPublicId: string | null;
  /** Server-side status; only `deactivated` changes the rendering. */
  zaffStatus: string | null;
  /** Guests see the same Coming Soon card; there is nothing to gate. */
  isGuest: boolean;
  t: ProcT;
  /** Opens the ZaffID explanation screen (never a claim flow). */
  onPress: () => void;
}

/**
 * Status pill. Order matters: a deactivated ID is deactivated even if it has a
 * public value, because that is the thing the customer has to act on.
 */
const statusOf = (
  zaffPublicId: string | null,
  zaffStatus: string | null,
  t: ProcT,
): { label: string; fg: string; bg: string } => {
  if (zaffStatus === 'deactivated') {
    return {
      label: t.zaffidStatusDeactivated,
      fg: STATUS_COLORS.errorBright,
      bg: STATUS_COLORS.errorBgDark,
    };
  }
  if (zaffPublicId === null) {
    return {
      label: t.zaffidStatusComingSoon,
      fg: BRAND_COLORS.charcoalBlack,
      bg: BRAND_COLORS.goldenYellow,
    };
  }
  return {
    label: t.zaffidStatusActive,
    fg: BRAND_COLORS.electricGreen,
    bg: BRAND_COLORS.electricGreenSurface,
  };
};

export const ZaffIdCard: React.FC<ZaffIdCardProps> = ({
  zaffPublicId,
  zaffStatus,
  /*
   * `isGuest` stays in the props: the caller branches on it (guest → signup).
   * The card itself renders identically either way, because "coming soon" is
   * true for a guest and a signed-in customer alike — there is nothing to gate.
   */
  isGuest: _isGuest,
  t,
  onPress,
}) => {
  const surface = SURFACE_CREAM;
  const status = statusOf(zaffPublicId, zaffStatus, t);
  const issued = zaffPublicId !== null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      /*
       * The label names the state, so a screen reader user is not told "Coming
       * Soon" about an identity they already hold. `accessibilityHint` carries
       * the destination, which is not the same thing as the state.
       */
      accessibilityLabel={
        issued ? `ZaffID ${zaffPublicId}. ${status.label}` : 'ZaffID. Coming soon.'
      }
      accessibilityHint="Opens what ZaffID is and when it arrives"
      style={[
        styles.zaffIdCard,
        { backgroundColor: surface.surface2, borderColor: BRAND_COLORS.goldBorder },
      ]}
    >
      {/* Brand row — the near-black chip is the ZaffID mark, not a button. */}
      <View style={[styles.zaffIdBadge, { backgroundColor: BRAND_COLORS.charcoalBlack }]}>
        <Ionicons name="id-card" size={15} color={BRAND_COLORS.goldenYellow} />
        <Text style={styles.zaffIdBadgeText}>ZAFFID</Text>
      </View>

      <Text style={[styles.zaffIdValue, { color: surface.textPrimary }]}>
        {issued ? zaffPublicId : t.zaffidCardTitle}
      </Text>

      <Text style={[styles.zaffIdExplainer, { color: surface.textSecondary }]}>
        {issued ? t.zaffidIssuedExplainer : t.zaffidCardExplainer}
      </Text>

      <View style={styles.zaffIdFootRow}>
        <View style={[styles.zaffIdStatus, { backgroundColor: status.bg }]}>
          <Text style={[styles.zaffIdStatusText, { color: status.fg }]}>{status.label}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
      </View>
    </Pressable>
  );
};
