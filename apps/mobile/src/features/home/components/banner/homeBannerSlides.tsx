/**
 * What the hero carousel says.
 *
 * Three claims, and every one of them is a claim the app already makes somewhere
 * the customer can check: the header prints the delivery window, the checkout
 * offers cash at the door, and the sign-in screen is the one that is secure. A
 * banner that invents a fourth claim ("50% off!") is an ad; this row is the
 * shop's own three-line promise, and the copy comes from the dictionary rather
 * than from a new string per slide.
 *
 * ## Why the copy is reused instead of newly written
 *
 * `trustDelivery` / `trustCod` / `trustSecure` already exist in all four
 * languages — they are the onboarding strip's lines, and the strip was removed
 * from onboarding while the strings stayed. Reusing them keeps the carousel at
 * zero new translation debt, and keeps the wording the founder already approved.
 *
 * ## What is NOT in here
 *
 * No prices, no percentages, no product claims. The only datum is `city`, which
 * is a proper noun from the zone the customer is already shopping in.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RADII } from '@zaff-it/shared/tokens';
import type { TranslationDictionary } from '@/i18n';
import type { BannerSlide } from './PeekingBannerCarousel';

export interface HomeBannerInput {
  t: TranslationDictionary;
  city: string;
  /** Soft fill behind the glyph. */
  accentSoft: string;
  /** Ink for the glyph inside the art disc. */
  artInk: string;
}

/** The glyph on its soft disc. The disc is the art, so no bitmap is shipped. */
function disc(accent: string, bg: string, name: React.ComponentProps<typeof Ionicons>['name']) {
  return (
    <View style={[styles.disc, { backgroundColor: bg }]}>
      <Ionicons name={name} size={34} color={accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  disc: {
    width: 68,
    height: 68,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/** Build the three slides. Pure: same input, same slides, no hooks, no data access. */
export function homeBannerSlides({
  t,
  city,
  accentSoft,
  artInk,
}: HomeBannerInput): readonly BannerSlide[] {
  return [
    {
      key: 'delivery',
      title: t.trustDelivery,
      subtitle: city,
      art: disc(artInk, accentSoft, 'bicycle-outline'),
      accessibilityLabel: `${t.trustDelivery}, ${city}`,
    },
    {
      key: 'cod',
      title: t.trustCod,
      subtitle: t.codSubtitle,
      art: disc(artInk, accentSoft, 'cash-outline'),
      accessibilityLabel: `${t.trustCod}. ${t.codSubtitle}`,
    },
    {
      key: 'secure',
      title: t.trustSecure,
      subtitle: t.loginSignInMakrana,
      art: disc(artInk, accentSoft, 'shield-checkmark-outline'),
      accessibilityLabel: `${t.trustSecure}. ${t.loginSignInMakrana}`,
    },
  ];
}
