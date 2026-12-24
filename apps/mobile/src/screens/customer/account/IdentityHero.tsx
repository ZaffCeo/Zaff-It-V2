import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Image, Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  BRAND_FAMILY,
  RADII,
  SURFACE_CREAM,
  SURFACE_DARK,
} from '@zaff-it/shared/tokens';
import { styles } from './styles';
import { initialsFor } from './accountUtils';
import { getTranslation } from '@/i18n';

type ProcT = ReturnType<typeof getTranslation>;

/**
 * The single identity card at the top of the Account tab.
 *
 * ── WHY THIS EXISTS: TWO CARDS BECAME ONE ───────────────────────────────────
 * The screen used to open with a black "Sign in or create account" banner and
 * then, directly beneath it, an avatar card whose name slot read "Sign in" and
 * whose chips read "COMING SOON". Three visible sign-in affordances, two of them
 * greyed out, above any content. A guest's first screen and last screen on this
 * tab were both the same instruction, and neither looked like the front door.
 *
 * One card now. Same DOM order, same job, one CTA.
 *
 * ── GUEST VS SIGNED-IN IS A DIFFERENT CARD, NOT A DISABLED ONE ──────────────
 * A signed-in customer has nothing to do here except rename themselves. Showing
 * them a card with an edit pencil and their masked number is the whole job. A
 * guest has one action available and it is the reason they are on this tab, so
 * it gets the primary button weight.
 *
 * ── THE PHONE IS MASKED, AND THAT IS NOT COSMETIC ───────────────────────────
 * `maskPhone` renders `+91 ••••••1234`. A profile screen is the most
 * shoulder-surfable screen in a shop in Makrana; the last four digits are what
 * the owner needs to recognise their own number, and the rest is what a stranger
 * standing behind them does not.
 */
export const maskPhone = (raw: string | null): string | null => {
  if (raw === null || raw.trim() === '') return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return null;
  const last4 = digits.slice(-4);
  /* Indian numbers: keep the country code when it is there, so the mask reads
   * like a phone number rather than a random run of dots. */
  const cc = digits.length > 10 ? `+${digits.slice(0, digits.length - 10)} ` : '+91 ';
  const mask = '•'.repeat(Math.max(4, Math.min(6, digits.length - 10)));
  return `${cc}${mask}${last4}`;
};

export interface IdentityHeroProps {
  isGuest: boolean;
  fullName: string | null;
  avatarUrl: string | null;
  phone: string | null;
  /** Server-side public ZaffID, or null. Shown as a chip only when issued. */
  zaffPublicId: string | null;
  proActive: boolean;
  t: ProcT;
  onSignIn: () => void;
  onEditName: () => void;
}

export const IdentityHero: React.FC<IdentityHeroProps> = ({
  isGuest,
  fullName,
  avatarUrl,
  phone,
  zaffPublicId,
  proActive,
  t,
  onSignIn,
  onEditName,
}) => {
  const language = useAppStore((s) => s.language);
  const surface = SURFACE_CREAM;

  if (isGuest) {
    return (
      <Pressable
        onPress={onSignIn}
        accessibilityRole="button"
        accessibilityLabel={translateTemplate('{x0}. {x1}', language, {
          x0: t.guestSignInTitle,
          x1: t.guestSignInSubtitle,
        })}
        style={({ pressed }) => [
          styles.identityHero,
          styles.guestHero,
          {
            backgroundColor: SURFACE_DARK.surface1,
            borderColor: SURFACE_DARK.borderStrong,
            opacity: pressed ? 0.94 : 1,
          },
        ]}
      >
        <View style={[styles.heroMonogram, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
          <Text style={[styles.heroMonogramText, { color: BRAND_FAMILY.onBrand }]}>Z</Text>
        </View>
        <View style={styles.heroTextWrap}>
          <Text style={[styles.heroGuestTitle, { color: BRAND_COLORS.softWhite }]}>
            {t.guestSignInTitle}
          </Text>
          <Text style={[styles.heroGuestSub, { color: BRAND_COLORS.slateMuted }]}>
            {t.guestSignInSubtitle}
          </Text>
          <View style={[styles.heroCta, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
            <Text style={[styles.heroCtaText, { color: BRAND_FAMILY.onBrand }]}>
              {t.guestSignInCta}
            </Text>
            <Ionicons name="arrow-forward" size={14} color={BRAND_FAMILY.onBrand} />
          </View>
        </View>
      </Pressable>
    );
  }

  const masked = maskPhone(phone);
  const initials = initialsFor(fullName, phone);

  return (
    <View
      style={[
        styles.identityHero,
        { backgroundColor: surface.surface1, borderColor: surface.border },
      ]}
    >
      {avatarUrl !== null && avatarUrl !== '' ? (
        <View style={[styles.heroAvatar, { backgroundColor: surface.surface2 }]}>
          {/* Image is imported here rather than the card, so a broken URL falls
           * back to initials instead of a grey box. */}
          <HeroAvatarImage uri={avatarUrl} initials={initials} />
        </View>
      ) : (
        <View style={[styles.heroMonogram, { backgroundColor: BRAND_COLORS.charcoalBlack }]}>
          <Text style={[styles.heroMonogramText, { color: SURFACE_DARK.brandOnDark }]}>
            {initials}
          </Text>
        </View>
      )}
      <View style={styles.heroTextWrap}>
        <View style={styles.heroNameRow}>
          <Text numberOfLines={1} style={[styles.heroName, { color: surface.textPrimary }]}>
            {fullName ?? t.guestProfileTileLabel}
          </Text>
          {/*
            `.padEnd` note: this is a 44x44 hit area rendered at 28x28 visually.
            The touch target is the padding, not the icon — the founder's
            guideline is 44 and this is the smallest control on the screen.
          */}
          <Pressable
            onPress={onEditName}
            accessibilityRole="button"
            accessibilityLabel={t.accEditName}
            hitSlop={8}
            style={[
              styles.nameEditBtn,
              { backgroundColor: surface.surface2, borderColor: surface.border },
            ]}
          >
            <Ionicons name="pencil" size={13} color={surface.textSecondary} />
          </Pressable>
        </View>
        <Text style={[styles.heroPhone, { color: surface.textMuted }]}>
          {masked ?? t.accPhoneHidden}
        </Text>
        {zaffPublicId !== null || proActive ? (
          <View style={styles.heroChips}>
            {zaffPublicId !== null ? (
              <View style={[styles.heroChip, { backgroundColor: BRAND_COLORS.goldSoft }]}>
                <Ionicons name="id-card" size={10} color={BRAND_COLORS.goldInkDeep} />
                <Text style={[styles.heroChipText, { color: BRAND_COLORS.goldPressedText }]}>
                  {zaffPublicId}
                </Text>
              </View>
            ) : null}
            {proActive ? (
              <View
                style={[styles.heroChip, { backgroundColor: BRAND_COLORS.electricGreenSurface }]}
              >
                <Ionicons name="shield-checkmark" size={10} color={BRAND_COLORS.electricGreen} />
                <Text style={[styles.heroChipText, { color: BRAND_COLORS.electricGreen }]}>
                  PRO
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
};

/**
 * The avatar image, split out only so `onError` can fall back to initials.
 * A remote avatar URL that 404s otherwise leaves an empty circle, which reads
 * as "your photo is broken" rather than "your photo did not load".
 */
const HeroAvatarImage: React.FC<{ uri: string; initials: string }> = ({ uri, initials }) => {
  const [failed, setFailed] = React.useState(false);
  if (failed) {
    return (
      <View style={[styles.heroMonogram, { backgroundColor: BRAND_COLORS.charcoalBlack }]}>
        <Text style={[styles.heroMonogramText, { color: SURFACE_DARK.brandOnDark }]}>
          {initials}
        </Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={[styles.heroAvatar, { borderRadius: RADII.full }]}
      onError={() => setFailed(true)}
      accessibilityIgnoresInvertColors
    />
  );
};
