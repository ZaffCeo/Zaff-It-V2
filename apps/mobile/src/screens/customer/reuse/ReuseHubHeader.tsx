/**
 * The top of Zaff ReUse: back, the founder's banner, and how far you will travel.
 *
 * ## Why the banner got thin
 *
 * The banner used to sit full-bleed above everything at its own 1080×334 ratio — about
 * 120 dp on a 390 dp phone — with a second row underneath carrying the lockup again.
 * Two brand elements and 170 dp of vertical space before a customer saw a single
 * listing, on a screen whose whole job is listings. The founder asked for the banner
 * "patla sa" in the header; this is it, at 44 dp, sharing one row with the two controls
 * that belong on a header: the way back and the distance you are searching.
 *
 * ## Why contain, not cover
 *
 * A cover crop into a 44 dp strip cuts the "BUY · SELL · RENT" line off the founder's
 * artwork, and a banner with its own tagline beheaded is worse than a small banner. The
 * image is drawn whole, at its own ratio, and the space either side of it is the page's
 * cream — which is the banner's own ground, so there is no seam to see.
 *
 * ## Why the distance is here and not in a filter sheet
 *
 * It is the control a local marketplace uses most. Two taps to widen from 3 km, always
 * visible, and it says what it is doing: "Within 3 km", or "Anywhere in Makrana" when
 * the customer has stopped limiting.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { hubStyles } from './reuseStyles';

/** The founder's wide banner, at its own ratio. */
const REUSE_BANNER = require('../../../../assets/reuse/reuse-banner.webp');

type Props = {
  /** Back to wherever this hub was opened from. */
  onBack: () => void;
  backLabel: string;
  /** The banner is a picture of words, so it needs a name for a screen reader. */
  brandLabel: string;
  /** "Within 3 km" / "Anywhere in Makrana". */
  radiusLabel: string;
  radiusAccessibilityLabel: string;
  onOpenRadius: () => void;
};

export const ReuseHubHeader: React.FC<Props> = ({
  onBack,
  backLabel,
  brandLabel,
  radiusLabel,
  radiusAccessibilityLabel,
  onOpenRadius,
}) => (
  <View style={hubStyles.headRow}>
    {/* 44 × 44, the smallest target that is comfortable with a thumb — and the reason
     * this screen can be left at all: it is pushed on a stack with no header of its
     * own, so without this chip the only way out was the Android back gesture. */}
    <Pressable
      onPress={onBack}
      accessibilityRole="button"
      accessibilityLabel={backLabel}
      style={({ pressed }) => [hubStyles.headBack, pressed ? hubStyles.headBackPressed : null]}
    >
      <Ionicons name="chevron-back" size={22} color={WARM.ink} />
    </Pressable>

    <View
      style={hubStyles.headBanner}
      accessible
      accessibilityRole="image"
      accessibilityLabel={brandLabel}
    >
      <Image source={REUSE_BANNER} style={hubStyles.headBannerImage} contentFit="contain" />
    </View>

    <Pressable
      onPress={onOpenRadius}
      accessibilityRole="button"
      accessibilityLabel={radiusAccessibilityLabel}
      accessibilityValue={{ text: radiusLabel }}
      hitSlop={4}
      style={({ pressed }) => [hubStyles.radiusPill, pressed ? hubStyles.radiusPillPressed : null]}
    >
      <Ionicons name="navigate" size={13} color={WARM.cta} />
      <Text style={hubStyles.radiusText} numberOfLines={1}>
        {radiusLabel}
      </Text>
      <Ionicons name="chevron-down" size={12} color={WARM.muted} />
    </Pressable>
  </View>
);
