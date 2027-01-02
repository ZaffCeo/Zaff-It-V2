/**
 * ExploreBentoGrid — Illustrated multi-vertical town showcase.
 *
 * Replaces plain text doors with tactile 3D/studio art cards for every real
 * vertical in Zaff-It: Move, Food, Pros, Meds, ReUse, Property, Laundry & Services.
 */

import React from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { PressableScale } from '@/shared/ui';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';

import type {
  ExploreVerticalCard,
  ExploreVerticalRoute,
  ExploreVerticalTone,
} from './exploreDiscovery';
import { exploreV3Styles as s } from './exploreDiscoveryStyles';

const VERTICAL_ART: Record<ExploreVerticalRoute, ImageSourcePropType> = {
  ZaffMove: require('../../../assets/explore/zaff-move.webp'),
  Food: require('../../../assets/explore/zaff-food.webp'),
  ZaffPros: require('../../../assets/explore/zaff-services.webp'),
  ZaffMeds: require('../../../assets/explore/zaff-meds.webp'),
  ReUse: require('../../../assets/explore/zaff-reuse.webp'),
  Property: require('../../../assets/explore/zaff-property.webp'),
  Laundry: require('../../../assets/explore/zaff-laundry.webp'),
  Services: require('../../../assets/explore/zaff-services-jobs.webp'),
};

function badgeStyle(tone: ExploreVerticalTone) {
  if (tone === 'mint') return [s.bentoTagPill, s.bentoTagMint];
  if (tone === 'gold') return [s.bentoTagPill, s.bentoTagGold];
  return s.bentoTagPill;
}

export interface ExploreBentoGridProps {
  cards: readonly ExploreVerticalCard[];
  onSelect: (route: ExploreVerticalRoute) => void;
}

function renderWideCard(
  card: ExploreVerticalCard,
  onSelect: (route: ExploreVerticalRoute) => void,
) {
  return (
    <PressableScale
      key={card.id}
      testID={`explore-vertical-${card.id}`}
      onPress={() => onSelect(card.route)}
      style={s.bentoFeaturedWrap}
      containerStyle={s.bentoFeaturedCard}
      accessibilityRole="button"
      accessibilityLabel={`${card.title}. ${card.subtitle}. ${card.badgeText}`}
    >
      <View style={s.bentoFeaturedBody}>
        <View style={badgeStyle(card.tone)}>
          <Text
            style={[s.bentoTagText, card.tone === 'mint' && s.bentoTagTextMint]}
            numberOfLines={1}
          >
            {card.badgeText}
          </Text>
        </View>
        <View style={s.bentoTitleRow}>
          <Text style={s.bentoTitle} numberOfLines={1}>
            {card.title}
          </Text>
          <Ionicons name="arrow-forward-circle" size={18} color={SURFACE_CREAM.textPrimary} />
        </View>
        <Text style={s.bentoSub} numberOfLines={2}>
          {card.subtitle}
        </Text>
      </View>
      <View style={s.bentoFeaturedMedia}>
        <Image
          source={VERTICAL_ART[card.route]}
          style={s.bentoImgInset}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      </View>
    </PressableScale>
  );
}

export const ExploreBentoGrid: React.FC<ExploreBentoGridProps> = ({ cards, onSelect }) => {
  if (cards.length === 0) return null;

  const featured = cards.find((c) => c.featured);
  const restCards = featured ? cards.filter((c) => c.id !== featured.id) : cards;
  // Pair cards symmetrically in 2 columns; promote any trailing odd card to a full-width Bento banner.
  const hasTrailingWide = restCards.length % 2 === 1;
  const pairedCards = hasTrailingWide ? restCards.slice(0, -1) : restCards;
  const trailingWide = hasTrailingWide ? restCards[restCards.length - 1] : undefined;

  return (
    <View style={{ gap: 10 }}>
      {featured ? renderWideCard(featured, onSelect) : null}

      {pairedCards.length > 0 ? (
        <View style={s.bentoGrid}>
          {pairedCards.map((card) => {
            const art = VERTICAL_ART[card.route];
            const isMint = card.tone === 'mint';
            return (
              <PressableScale
                key={card.id}
                testID={`explore-vertical-${card.id}`}
                onPress={() => onSelect(card.route)}
                style={s.bentoHalfWrap}
                containerStyle={s.bentoCard}
                accessibilityRole="button"
                accessibilityLabel={`${card.title}. ${card.subtitle}. ${card.badgeText}`}
              >
                <View style={s.bentoCardMedia}>
                  <Image
                    source={art}
                    style={s.bentoImgFull}
                    resizeMode="cover"
                    accessibilityIgnoresInvertColors
                  />
                </View>
                <View style={s.bentoCardContent}>
                  <View style={badgeStyle(card.tone)}>
                    <Text style={[s.bentoTagText, isMint && s.bentoTagTextMint]} numberOfLines={1}>
                      {card.badgeText}
                    </Text>
                  </View>
                  <View style={s.bentoTitleRow}>
                    <Text style={s.bentoTitle} numberOfLines={1}>
                      {card.title}
                    </Text>
                    <Ionicons name="chevron-forward" size={14} color={SURFACE_CREAM.textMuted} />
                  </View>
                  <Text style={s.bentoSub} numberOfLines={2}>
                    {card.subtitle}
                  </Text>
                </View>
              </PressableScale>
            );
          })}
        </View>
      ) : null}

      {trailingWide ? renderWideCard(trailingWide, onSelect) : null}
    </View>
  );
};
