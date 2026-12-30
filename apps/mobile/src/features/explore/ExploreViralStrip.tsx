/**
 * ExploreViralStrip — Native share referral growth card + Zaff Pro VIP strip.
 *
 * Built for Tier-2/3 organic K-factor: lets neighbours share Zaff-It across
 * Makrana in one tap with clear ₹50-per-order value (via formatINR), or jump
 * straight into Invite rewards and Zaff Pro benefits.
 */

import React from 'react';
import { Image, Share, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatINR } from '@zaff-it/shared/money';
import { Text } from '@/components/LocalizedText';
import { PressableScale } from '@/shared/ui';
import { BRAND_COLORS, BRAND_FAMILY, SURFACE_DARK } from '@zaff-it/shared/tokens';

import { buildExploreShareMessage, EXPLORE_INVITE_REWARD_PAISE } from './exploreDiscovery';
import type { ExploreCopy } from './exploreSeed';
import { exploreV3Styles as s } from './exploreDiscoveryStyles';

const ZAFF_COIN_IMG = require('../../../assets/zaffcoin-v2.webp');

export interface ExploreViralStripProps {
  t: ExploreCopy;
  onOpenInvite: () => void;
  onOpenPro: () => void;
}

export const ExploreViralStrip: React.FC<ExploreViralStripProps> = ({
  t,
  onOpenInvite,
  onOpenPro,
}) => {
  const amount = formatINR(EXPLORE_INVITE_REWARD_PAISE, { trimZeros: true });
  const title = t.explore3ViralTitle.replace(/\{amount\}/g, amount);

  const handleShare = () => {
    const message = buildExploreShareMessage(t);
    void Share.share({ message, title }).catch(() => {
      onOpenInvite();
    });
  };

  return (
    <View style={s.sectionWrap}>
      {/* Obsidian + Gold Viral Share & Earn Card */}
      <View style={s.viralCard}>
        <View style={s.viralTopRow}>
          <View style={s.viralCoinBox}>
            <Image
              source={ZAFF_COIN_IMG}
              style={s.viralCoinImg}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          </View>
          <View style={s.viralCopy}>
            <Text style={s.viralEyebrow}>{t.explore3ViralBadge}</Text>
            <Text style={s.viralTitle} numberOfLines={2}>
              {title}
            </Text>
            <Text style={s.viralSub} numberOfLines={2}>
              {t.explore3ViralSub}
            </Text>
          </View>
        </View>

        <View style={s.viralBtnRow}>
          <PressableScale
            testID="explore-viral-share"
            onPress={handleShare}
            style={s.viralShareFlex}
            containerStyle={s.viralShareBtn}
            accessibilityRole="button"
            accessibilityLabel={`${t.explore3ViralShareCta}. ${title}`}
          >
            <Ionicons name="share-social-outline" size={16} color={BRAND_FAMILY.onBrand} />
            <Text style={s.viralShareBtnText} numberOfLines={1}>
              {t.explore3ViralShareCta}
            </Text>
          </PressableScale>

          <PressableScale
            testID="explore-viral-rewards"
            onPress={onOpenInvite}
            containerStyle={s.viralRewardsBtn}
            accessibilityRole="button"
            accessibilityLabel={t.explore3ViralRewardsCta}
          >
            <Text style={s.viralRewardsBtnText} numberOfLines={1}>
              {t.explore3ViralRewardsCta}
            </Text>
            <Ionicons name="arrow-forward" size={14} color={SURFACE_DARK.textPrimary} />
          </PressableScale>
        </View>
      </View>

      {/* Champagne Zaff Pro Club Card */}
      <PressableScale
        testID="explore-pro-card"
        onPress={onOpenPro}
        containerStyle={s.proCard}
        accessibilityRole="button"
        accessibilityLabel={`${t.explore3ProBadge}. ${t.explore3ProSub}`}
      >
        <View style={s.proIconBox}>
          <Ionicons name="shield-checkmark" size={20} color={BRAND_COLORS.goldInkDeep} />
        </View>
        <View style={s.proCopy}>
          <Text style={s.proBadge}>{t.explore3ProBadge}</Text>
          <Text style={s.proSub} numberOfLines={2}>
            {t.explore3ProSub}
          </Text>
        </View>
        <View style={s.proPill}>
          <Text style={s.proPillText} numberOfLines={1}>
            {t.explore3ProCta}
          </Text>
        </View>
      </PressableScale>
    </View>
  );
};
