/**
 * "This basket can't be delivered right now" — the one card that ever spoke
 * about a shop.
 *
 * It used to name the shop ("Sharma Kirana is not accepting orders"), which the
 * customer never chose to care about: the basket is theirs, the shop is ours. The
 * two actions are the same ones the customer needs — retry, or go browse — and
 * they are drawn here so the screen does not carry a card it only shows on a bad
 * day.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { styles } from './styles';

export interface StorePausedCardProps {
  code: string;
  title: string;
  closedNote: string;
  zoneNote: string;
  retryLabel: string;
  browseLabel: string;
  onRetry: () => void;
  onBrowse: () => void;
  surface: typeof SURFACE_CREAM;
}

export const StorePausedCard: React.FC<StorePausedCardProps> = ({
  code,
  title,
  closedNote,
  zoneNote,
  retryLabel,
  browseLabel,
  onRetry,
  onBrowse,
  surface,
}) => (
  <View
    style={[
      styles.addressCard,
      { backgroundColor: STATUS_COLORS.warningBgLight, borderColor: BRAND_COLORS.goldenYellow },
    ]}
  >
    <View style={styles.addressIconCircle}>
      <Ionicons name="storefront-outline" size={20} color={BRAND_COLORS.charcoalBlack} />
    </View>
    <View style={styles.addressTextWrap}>
      <Text style={[styles.addressLabelTitle, { color: surface.textPrimary }]} numberOfLines={2}>
        {title}
      </Text>
      <Text style={[styles.addressSubText, { color: surface.textMuted }]} numberOfLines={3}>
        {code === 'STORE_CLOSED' ? closedNote : zoneNote}
      </Text>
    </View>
    <View style={styles.storeIssueActions}>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={retryLabel}
        style={styles.storeIssueBrowseBtn}
      >
        <Text style={styles.storeIssueBrowseText}>{retryLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onBrowse}
        accessibilityRole="button"
        accessibilityLabel={browseLabel}
        style={styles.storeIssueBrowseBtn}
      >
        <Text style={styles.storeIssueBrowseText}>{browseLabel}</Text>
      </Pressable>
    </View>
  </View>
);
