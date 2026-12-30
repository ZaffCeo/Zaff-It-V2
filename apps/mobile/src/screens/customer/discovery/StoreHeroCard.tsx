import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, SURFACE_CREAM as D } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { formatPaise } from '@zaff-it/shared/money';
import { styles } from './storeDetailStyles';

export interface StoreHeroCardProps {
  displayName: string;
  city: string | null | undefined;
  hasStore: boolean;
  isOpen: boolean;
  minOrderPaise: number | null | undefined;
  isOwnStore: boolean;
}

export const StoreHeroCard: React.FC<StoreHeroCardProps> = ({
  displayName,
  city,
  hasStore,
  isOpen,
  minOrderPaise,
  isOwnStore,
}) => (
  <>
    <View style={[styles.heroCard, { backgroundColor: D.surface1, borderColor: D.border }]}>
      <View style={styles.heroIcon}>
        <Ionicons name="storefront" size={22} color={D.onPrimary} />
      </View>
      <View style={styles.heroInfo}>
        <Text style={[styles.heroName, { color: D.textPrimary }]} numberOfLines={1}>
          {displayName}
        </Text>
        <View style={styles.heroMeta}>
          <Ionicons name="location-outline" size={12} color={D.faint} />
          <Text style={[styles.heroMetaText, { color: D.textMuted }]}>{city ?? 'Makrana'}</Text>
          <View
            style={[
              styles.openChip,
              {
                backgroundColor: isOpen ? D.greenChipBg : D.surface2,
              },
            ]}
          >
            <Text
              style={[styles.openChipText, { color: isOpen ? D.greenChipText : D.stockGreyText }]}
            >
              {hasStore ? (isOpen ? 'Open' : 'Closed') : '—'}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.heroChips}>
        <View style={[styles.etaChip, { backgroundColor: D.creamDeep }]}>
          <Ionicons name="time-outline" size={12} color={BRAND_COLORS.electricGreen} />
          <Text style={[styles.etaText, { color: D.textPrimary }]}>25–30 min</Text>
        </View>
        {minOrderPaise && minOrderPaise > 0 ? (
          <View style={[styles.etaChip, { backgroundColor: D.creamDeep }]}>
            <Ionicons name="bag-outline" size={12} color={D.selectText} />
            <Text style={[styles.etaText, { color: D.textPrimary }]}>
              Min {formatPaise(minOrderPaise)}
            </Text>
          </View>
        ) : null}
      </View>
    </View>

    {isOwnStore ? (
      <View style={[styles.ownStoreNote, { backgroundColor: D.creamDeep, borderColor: D.border }]}>
        <Ionicons name="storefront" size={14} color={BRAND_COLORS.electricGreen} />
        <Text style={[styles.ownStoreNoteText, { color: D.textPrimary }]}>
          This is your store. Order from another shop — manage this one from the Business tab.
        </Text>
      </View>
    ) : null}
  </>
);
