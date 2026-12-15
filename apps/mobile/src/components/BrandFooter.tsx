/**
 * The bottom of the Account screen: "Share Zaff-It" + the maker line.
 *
 * ## Why a footer at all, and why not just another LinkRow
 *
 * Everything above this point in Account is *settings* — a list of things that
 * change the account. This is the only block that is not about the customer at
 * all; it is about the product. Separating it visually (centred, quiet, no card
 * border) is what makes that distinction legible. A "Share Zaff-It" row sitting
 * between "Data Safety" and "Delete Account" would look like a setting.
 *
 * ## Why Share lives HERE and not with the social icons
 *
 * They do different jobs and send people different places:
 *
 *   Follow  → sends the customer to a profile, to build an audience
 *   Share   → sends their *friend* to the app, to build a customer
 *
 * A happy customer sharing the app is worth more than the same customer
 * following an account, so Share gets its own primary-styled button rather than
 * becoming a sixth social icon where it would read as "follow us somewhere".
 *
 * ## The honest-empty rule applies again
 *
 * If `APP_SHARE_URL` is null the share button does not render — `Share.share()`
 * with a message pointing at a Store listing that does not exist yet would send
 * a friend to a 404. The maker line still renders, because that is a fact about
 * this build, not a link.
 */
import React, { useCallback } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  brandAlpha,
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { APP_SHARE_MESSAGE, APP_SHARE_URL } from '@/core/config/social';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export interface BrandFooterProps {
  /** Surface mode — Account is cream today, but the component is reusable. */
  mode?: 'light' | 'dark';
  /** Shown under the maker line. Defaults to the pilot line used on splash. */
  buildLabel?: string;
}

export const BrandFooter: React.FC<BrandFooterProps> = ({
  mode = 'light',
  buildLabel = 'Makrana Pilot · ZaffmIND Technology',
}) => {
  const dark = mode === 'dark';
  const t = getTranslation(useAppStore((st) => st.language));

  const onShare = useCallback(async () => {
    if (APP_SHARE_URL === null) return;
    try {
      await Share.share({
        message: `${APP_SHARE_MESSAGE}\n${APP_SHARE_URL}`,
      });
    } catch {
      // Dismissed or unavailable. Nothing to report for a share sheet.
    }
  }, []);

  return (
    <View style={styles.wrap}>
      {APP_SHARE_URL !== null ? (
        <Pressable
          onPress={() => void onShare()}
          accessibilityRole="button"
          accessibilityLabel={t.shareAppA11y}
          style={({ pressed }) => [
            styles.shareBtn,
            {
              backgroundColor: dark ? brandAlpha(0.12) : BRAND_COLORS.goldSoft,
              borderColor: BRAND_COLORS.goldBorder,
              opacity: pressed ? 0.6 : 1,
            },
          ]}
        >
          <Ionicons name="share-social-outline" size={16} color={BRAND_COLORS.goldInkDeep} />
          <Text style={styles.shareText}>{t.shareAppLabel}</Text>
        </Pressable>
      ) : null}

      {/*
        Two lines, not one.

        The old single line read "Makrana Pilot · ZaffmIND Technology" — the
        build label and the company name welded together, so neither read as a
        thing. The build label is a fact about *this install*; ZaffmIND is who
        built it. Separated, the maker line is a signature and the pilot line is
        a footnote, which is the hierarchy the footer was already implying with
        its type scale.
      */}
      <Text
        style={[styles.maker, { color: dark ? BRAND_COLORS.slateMuted : SURFACE_CREAM.textMuted }]}
      >
        {t.brandFooterMaker}
      </Text>
      <Text
        style={[styles.pilot, { color: dark ? BRAND_COLORS.slateMuted : SURFACE_CREAM.textMuted }]}
      >
        {buildLabel}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: 12,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.lg,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44, // audit finding #4: never below 44
    paddingHorizontal: 18,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  shareText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.goldInkDeep,
  },
  pilot: {
    fontSize: 10,
    letterSpacing: 0.2,
    textAlign: 'center',
    opacity: 0.75,
  },
  maker: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
