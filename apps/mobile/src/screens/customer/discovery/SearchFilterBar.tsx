import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { styles } from './searchStyles';
import type { SearchDietFilter, SearchSortMode } from './searchData';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';

type SurfaceTokens = typeof SURFACE_CREAM;

/**
 * The two filter strips above search results: sort chips, then store chips.
 *
 * Extracted from `UniversalSearchScreen` (which was at its line budget with zero
 * slack) rather than inlined. The strips are pure presentation — the screen owns
 * `sortMode` and `storeScope`, this file only draws them and calls back.
 *
 * ── THE SORT CHIPS CHANGED MEANING IN A2 ────────────────────────────────────
 * They used to re-order the page the client held. They now set `p_sort`, which
 * orders the whole match set server-side before the LIMIT (migration 088), so the
 * label finally describes the result. Nothing in this file sorts anything.
 */
export const SearchFilterBar: React.FC<{
  surface: SurfaceTokens;
  sortMode: SearchSortMode;
  onSortChange: (mode: SearchSortMode) => void;
  /** Store facets built from the rows currently held. */
  storeChips: Array<{ id: string; name: string; count: number }>;
  /** null = all stores. */
  storeScope: string | null;
  onStoreScopeChange: (storeId: string | null) => void;
  /** Veg / non-veg, applied by the server over the whole match set. */
  dietFilter: SearchDietFilter;
  onDietFilterChange: (filter: SearchDietFilter) => void;
}> = ({
  surface,
  sortMode,
  onSortChange,
  storeChips,
  storeScope,
  onStoreScopeChange,
  dietFilter,
  onDietFilterChange,
}) => {
  const t = getTranslation(useAppStore((st) => st.language));
  const chipStyle = (active: boolean) => [
    styles.filterChip,
    {
      backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface1,
      borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
    },
  ];
  const chipTextStyle = (active: boolean) => [
    styles.filterChipText,
    { color: active ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
  ];

  return (
    <>
      {/*
       * Veg / non-veg sits above the sort chips because it is not a preference
       * about order, it is a decision about the food. The mark is drawn beside the
       * label so the two squares a customer knows from the pack are the same two
       * squares in the filter.
       *
       * "All" is not a filter and neither is it a mark: it sends null to the RPC,
       * which is what an absent filter means there.
       */}
      <View style={styles.filterRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          <Pressable
            onPress={() => onDietFilterChange('all')}
            accessibilityRole="button"
            accessibilityLabel={t.dietFilterAll}
            accessibilityState={{ selected: dietFilter === 'all' }}
            style={chipStyle(dietFilter === 'all')}
          >
            <Text style={chipTextStyle(dietFilter === 'all')}>{t.dietFilterAll}</Text>
          </Pressable>
          {(
            [
              { id: 'veg' as const, label: t.dietFilterVeg, mark: 'veg' as const },
              { id: 'non_veg' as const, label: t.dietFilterNonVeg, mark: 'non_veg' as const },
            ] as const
          ).map((chip) => {
            const active = dietFilter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => onDietFilterChange(active ? 'all' : chip.id)}
                accessibilityRole="button"
                accessibilityLabel={chip.label}
                accessibilityState={{ selected: active }}
                style={[chipStyle(active), { flexDirection: 'row', alignItems: 'center', gap: 6 }]}
              >
                <DietMark dietary={chip.mark} size={12} />
                <Text style={chipTextStyle(active)}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <View style={styles.filterRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          {(
            [
              { id: 'relevance', label: t.searchSortBestMatch },
              { id: 'price_up', label: '₹ Price ↑' },
              { id: 'price_down', label: '₹ Price ↓' },
              { id: 'discount', label: '🏷️ Best OFF' },
            ] as Array<{ id: SearchSortMode; label: string }>
          ).map((chip) => {
            const active = sortMode === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => onSortChange(chip.id)}
                accessibilityRole="button"
                accessibilityLabel={`Sort ${chip.label}`}
                style={[chipStyle(active), { flexDirection: 'row', alignItems: 'center', gap: 5 }]}
              >
                {chip.id === 'relevance' ? (
                  <ZaffyMark
                    size={13}
                    color={active ? BRAND_COLORS.charcoalBlack : surface.textPrimary}
                  />
                ) : null}
                <Text style={chipTextStyle(active)}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {storeChips.length > 1 || storeScope !== null ? (
        <View style={styles.filterRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterScroll}
          >
            <Pressable
              onPress={() => onStoreScopeChange(null)}
              accessibilityRole="button"
              accessibilityLabel={t.searchAllStores}
              style={chipStyle(storeScope === null)}
            >
              <Text style={chipTextStyle(storeScope === null)}>{`🏪 ${t.searchAllStores}`}</Text>
            </Pressable>
            {storeChips.map((st) => {
              const active = storeScope === st.id;
              return (
                <Pressable
                  key={st.id}
                  onPress={() => onStoreScopeChange(st.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter store ${st.name}`}
                  style={chipStyle(active)}
                >
                  <Text style={chipTextStyle(active)}>
                    {st.name} ({st.count})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </>
  );
};
