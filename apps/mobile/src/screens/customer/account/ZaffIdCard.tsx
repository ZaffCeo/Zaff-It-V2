/**
 * The ZaffID card on the account screen.
 *
 * ── WHY THIS IS ITS OWN FILE ───────────────────────────────────────────────
 * It is the densest piece of conditional copy in the account screen: three states
 * (guest / not-created / active-or-deactivated), each with its own title,
 * explainer and badge, plus a `deactivated` branch that overrides the status pill.
 * Inline it was ~70 lines in the middle of a 1200-line screen, which is exactly the
 * kind of block that gets skipped when someone edits the file.
 *
 * It also has no local state and reads nothing but its props, so it was pure
 * extraction: same pixels, same behaviour, one screen 70 lines lighter.
 *
 * ── THE COPY IS DOING WORK ────────────────────────────────────────────────
 * "A public ID is never used to sign in" is not decoration. A ZaffID looks like a
 * handle, so a customer who has one reasonably wonders whether it is a credential
 * — saying plainly that it is a label, not a password, prevents a real
 * misunderstanding. Keep that sentence if you refactor the copy.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  STATUS_COLORS,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { styles } from './styles';
import { getTranslation } from '@/i18n/translations';

type ProcT = ReturnType<typeof getTranslation>;

export interface ZaffIdCardProps {
  /** The customer's public ZaffID, or null if they have not claimed one. */
  zaffPublicId: string | null;
  /** Server-side status; only `deactivated` changes the rendering. */
  zaffStatus: string | null;
  /** Guests get a signup-shaped CTA instead of an identity card. */
  isGuest: boolean;
  t: ProcT;
  /** Guest → signup; otherwise the ZaffID screen. */
  onPress: () => void;
}

/**
 * Status pill. Order matters: a deactivated ID is deactivated even if it has a
 * public value, because that is the thing the customer has to act on.
 */
const statusOf = (
  zaffPublicId: string | null,
  zaffStatus: string | null,
  isGuest: boolean,
  t: ProcT,
): { label: string; fg: string; bg: string } => {
  const surface = SURFACE_CREAM;
  if (zaffStatus === 'deactivated') {
    return {
      label: 'DEACTIVATED',
      fg: STATUS_COLORS.errorBright,
      bg: STATUS_COLORS.errorBgDark,
    };
  }
  if (zaffPublicId === null) {
    return {
      label: isGuest ? t.guestZaffIdBadge.toUpperCase() : 'NOT CREATED',
      fg: surface.textMuted,
      bg: surface.surface2,
    };
  }
  return {
    label: 'ACTIVE',
    fg: BRAND_COLORS.electricGreen,
    bg: BRAND_COLORS.electricGreenSurface,
  };
};

const titleOf = (zaffPublicId: string | null, isGuest: boolean, t: ProcT): string => {
  if (zaffPublicId !== null) return zaffPublicId;
  return isGuest ? t.guestZaffIdTitle : 'Create your ZaffID — free';
};

const explainerOf = (zaffPublicId: string | null, isGuest: boolean, t: ProcT): string => {
  if (zaffPublicId !== null) {
    return 'One ID for the whole Zaff ecosystem — ZaffMail and ZaffMaps will use it too. A public ID is never used to sign in; it is your permanent identity label.';
  }
  if (isGuest) return t.guestZaffIdSubtitle;
  return 'ZaffID is your permanent identity across the Zaff ecosystem. Setup takes 30 seconds, it is free, and your phone number is never exposed.';
};

export const ZaffIdCard: React.FC<ZaffIdCardProps> = ({
  zaffPublicId,
  zaffStatus,
  isGuest,
  t,
  onPress,
}) => {
  const surface = SURFACE_CREAM;
  const status = statusOf(zaffPublicId, zaffStatus, isGuest, t);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={isGuest ? t.guestZaffIdCta : 'Open ZaffID'}
      style={[
        styles.zaffIdCard,
        { backgroundColor: surface.surface2, borderColor: BRAND_COLORS.goldBorder },
      ]}
    >
      <View style={[styles.zaffIdBadge, { backgroundColor: BRAND_COLORS.charcoalBlack }]}>
        <Ionicons name="id-card" size={15} color={BRAND_COLORS.goldenYellow} />
        <Text style={styles.zaffIdBadgeText}>ZAFF-ID</Text>
      </View>

      <Text style={[styles.zaffIdValue, { color: surface.textPrimary }]}>
        {titleOf(zaffPublicId, isGuest, t)}
      </Text>

      <Text style={[styles.zaffIdExplainer, { color: surface.textSecondary }]}>
        {explainerOf(zaffPublicId, isGuest, t)}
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
