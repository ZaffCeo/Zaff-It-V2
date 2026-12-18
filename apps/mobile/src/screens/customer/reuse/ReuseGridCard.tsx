/**
 * One listing in the hub's two-column grid, with the heart on it.
 *
 * ## Why this moved out of the screen
 *
 * The card was inline in `ReUseScreen`'s map. The wishlist needed the same card in a
 * second list, and the heart needed a press target inside a press target — two reasons
 * to have one component instead of two copies of the markup that would drift.
 *
 * ## The heart, and why it is not a tab
 *
 * It is the only control on a card besides the card itself, so it has to be small enough
 * not to compete with the photograph and big enough to hit: a 32dp disc with 8dp of
 * `hitSlop` on every side is 48dp of touch, which clears the 44dp rule without a 44dp
 * hole in the picture. It sits *inside* the card's Pressable so a tap on it does not
 * open the item sheet — the nested Pressable captures the touch on both platforms.
 *
 * The count is the founder's signal: a heart is a wishlist entry, and a wishlist is how
 * the hub learns what Makrana actually wants.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { RADII } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { ReuseGlyphTile } from '@/features/reuse/components/ReuseGlyphTile';
import { hubStyles } from './reuseStyles';
import type { PriceLine, ReuseBadge, ReuseListing } from '@/core/reuse/reuseModel';

type Props = {
  listing: ReuseListing & { km?: number | null };
  /** The price to lead with: the day rate on the Rent tab, the sale price elsewhere. */
  price: PriceLine | null;
  /** The trust pill, or a condition fallback. */
  badge: ReuseBadge;
  badgeLabel: string;
  photo: string | null;
  kmLabel: string | null;
  saved: boolean;
  onToggleSave: () => void;
  onOpen: () => void;
  saveLabels: { save: string; saved: string };
};

/** Trust badges only: "fairly used" is a condition, not a promise. */
const TRUST_BADGES: ReuseBadge[] = ['verified', 'doorstep', 'rent'];

export const ReuseGridCard: React.FC<Props> = ({
  listing,
  price,
  badge,
  badgeLabel,
  photo,
  kmLabel,
  saved,
  onToggleSave,
  onOpen,
  saveLabels,
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={listing.title}
    onPress={onOpen}
    style={hubStyles.gridCard}
  >
    <View style={hubStyles.gridPhoto}>
      {photo ? (
        <Image
          source={{ uri: photo }}
          style={hubStyles.gridPhotoImg}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <ReuseGlyphTile categorySlug={listing.category_slug} size={170} />
      )}

      {TRUST_BADGES.includes(badge) ? (
        <View
          style={[hubStyles.gridBadge, badge === 'verified' ? hubStyles.gridBadgeVerified : null]}
        >
          <Ionicons
            name={badge === 'verified' ? 'shield-checkmark' : 'home'}
            size={10}
            color={WARM.surface}
          />
          <Text style={hubStyles.gridBadgeText} numberOfLines={1}>
            {badgeLabel}
          </Text>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: saved }}
        accessibilityLabel={saved ? saveLabels.saved : saveLabels.save}
        onPress={onToggleSave}
        hitSlop={8}
        style={({ pressed }) => [styles.heart, pressed ? styles.heartPressed : null]}
      >
        <Ionicons
          name={saved ? 'heart' : 'heart-outline'}
          size={17}
          color={saved ? WARM.cta : WARM.ink}
        />
      </Pressable>
    </View>

    <Text style={hubStyles.gridPrice} numberOfLines={1}>
      {price ? price.primary : '—'}
    </Text>
    <Text style={hubStyles.gridTitle} numberOfLines={2}>
      {listing.title}
    </Text>
    <View style={hubStyles.gridMetaRow}>
      <Text style={hubStyles.gridMeta} numberOfLines={1}>
        {kmLabel ?? listing.area ?? badgeLabel}
      </Text>
      {price?.secondary ? (
        <Text style={hubStyles.gridMeta} numberOfLines={1}>
          {price.secondary}
        </Text>
      ) : null}
    </View>
  </Pressable>
);

const styles = StyleSheet.create({
  heart: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 32,
    height: 32,
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: WARM.ink,
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  heartPressed: { transform: [{ scale: 0.94 }] },
});
