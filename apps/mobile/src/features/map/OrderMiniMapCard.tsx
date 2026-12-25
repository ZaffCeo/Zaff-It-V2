import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Path, Rect } from 'react-native-svg';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import type { AppLanguage } from '@/i18n/types';
import { BRAND_COLORS, RADII, SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, CARD_SHADOW, TABULAR, WARM } from '@zaff-it/shared/warm';

export interface OrderMiniMapCardProps {
  storeName: string;
  riderName: string;
  distanceKm: number;
  etaMinutes: number;
  language: AppLanguage;
  pillOverride?: string;
}

/**
 * Minimalist Light-Cream Makrana pastel mini-map card.
 * Renders crisp vector streets, curved golden delivery route, store/rider/home
 * pins, and floating distance + ETA pill uniformly across Web, iOS, and Android.
 */
export const OrderMiniMapCard: React.FC<OrderMiniMapCardProps> = ({
  storeName,
  riderName,
  distanceKm,
  etaMinutes,
  language,
  pillOverride,
}) => {
  const t = getTranslation(language);
  const pillLabel =
    pillOverride ??
    translateTemplate(t.otMapEtaPill, language, {
      km: distanceKm.toFixed(1),
      min: String(etaMinutes),
    });

  return (
    <View style={styles.card}>
      <View style={styles.canvas}>
        {/* Soft pastel Makrana blocks & street grid */}
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 360 170"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <Rect x="0" y="0" width="360" height="170" fill={SURFACE_CREAM.cream} />
          {/* Light pastel block fills */}
          <Rect x="16" y="16" width="96" height="48" rx="10" fill={WARM.surface} opacity={0.65} />
          <Rect x="136" y="14" width="110" height="44" rx="10" fill={WARM.surface} opacity={0.55} />
          <Rect x="268" y="20" width="76" height="58" rx="10" fill={WARM.surface} opacity={0.65} />
          <Rect x="20" y="88" width="108" height="62" rx="10" fill={WARM.surface} opacity={0.55} />
          <Rect x="150" y="92" width="92" height="56" rx="10" fill={WARM.surface} opacity={0.65} />
          <Rect x="260" y="102" width="84" height="52" rx="10" fill={WARM.surface} opacity={0.5} />
          {/* Soft pastel roads */}
          <Path d="M0 74 Q 160 66, 360 88" stroke={WARM.surface} strokeWidth={11} fill="none" />
          <Path d="M126 0 Q 134 90, 128 170" stroke={WARM.surface} strokeWidth={9} fill="none" />
          <Path d="M254 0 Q 246 85, 258 170" stroke={WARM.surface} strokeWidth={9} fill="none" />
          {/* Subtle route curve halo */}
          <Path
            d="M 56 122 C 122 124, 152 46, 298 54"
            stroke={BRAND_COLORS.goldenYellowGlow}
            strokeWidth={10}
            strokeLinecap="round"
            fill="none"
          />
          {/* Curved Amber Gold route line */}
          <Path
            d="M 56 122 C 122 124, 152 46, 298 54"
            stroke={WARM.gold}
            strokeWidth={3.5}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>

        {/* Floating ETA & distance pill */}
        <View style={styles.floatingPill}>
          <View style={styles.liveDot} />
          <Text style={styles.floatingText} numberOfLines={1}>
            {pillLabel}
          </Text>
        </View>

        {/* Store Pin (Left-Bottom) */}
        <View style={styles.storePinAnchor}>
          <View style={styles.pinLabelBubble}>
            <Text style={styles.pinLabelText} numberOfLines={1}>
              {storeName}
            </Text>
          </View>
          <View style={styles.storePinCircle}>
            <Ionicons name="storefront" size={14} color={WARM.ink} />
          </View>
        </View>

        {/* Rider Pin (Halfway) */}
        <View style={styles.riderPinAnchor}>
          <View style={styles.riderPinHalo}>
            <View style={styles.riderPinCircle}>
              <Ionicons name="bicycle" size={15} color={WARM.gold} />
            </View>
          </View>
          <View style={styles.riderTag}>
            <Text style={styles.riderTagText} numberOfLines={1}>
              {riderName}
            </Text>
          </View>
        </View>

        {/* Home Destination Pin (Right-Top) */}
        <View style={styles.homePinAnchor}>
          <View style={styles.homePinCircle}>
            <Ionicons name="home" size={14} color={WARM.surface} />
          </View>
          <View style={styles.homePulse} />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: CARD_RADIUS,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    padding: SPACING.xs,
    ...CARD_SHADOW,
  },
  canvas: {
    height: 170,
    borderRadius: CARD_RADIUS - 4,
    overflow: 'hidden',
    position: 'relative',
  },
  floatingPill: {
    position: 'absolute',
    top: SPACING.md,
    left: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: WARM.surface,
    borderRadius: RADII.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    ...CARD_SHADOW,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
    backgroundColor: WARM.mintDot,
  },
  floatingText: {
    fontSize: 12,
    fontWeight: '800',
    color: WARM.ink,
    ...TABULAR,
  },
  storePinAnchor: {
    position: 'absolute',
    bottom: 18,
    left: 16,
    alignItems: 'flex-start',
    gap: 4,
  },
  pinLabelBubble: {
    backgroundColor: WARM.surface,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    maxWidth: 140,
  },
  pinLabelText: {
    fontSize: 11,
    fontWeight: '700',
    color: WARM.ink,
  },
  storePinCircle: {
    width: 30,
    height: 30,
    borderRadius: RADII.full,
    backgroundColor: WARM.gold,
    borderWidth: 2.5,
    borderColor: WARM.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 14,
  },
  riderPinAnchor: {
    position: 'absolute',
    top: 66,
    left: '44%',
    alignItems: 'center',
    gap: 4,
  },
  riderPinHalo: {
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  riderPinCircle: {
    width: 30,
    height: 30,
    borderRadius: RADII.full,
    backgroundColor: WARM.ink,
    borderWidth: 2,
    borderColor: WARM.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  riderTag: {
    backgroundColor: WARM.ink,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  riderTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: WARM.surface,
  },
  homePinAnchor: {
    position: 'absolute',
    top: 32,
    right: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homePinCircle: {
    width: 32,
    height: 32,
    borderRadius: RADII.full,
    backgroundColor: WARM.mintInk,
    borderWidth: 2.5,
    borderColor: WARM.surface,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  homePulse: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: WARM.mintBg,
    zIndex: 1,
  },
});
