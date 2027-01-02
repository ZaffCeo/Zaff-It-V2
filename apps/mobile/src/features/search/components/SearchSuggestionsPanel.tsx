/**
 * What the search field shows underneath itself: live matches, or history and
 * popular staples when there is nothing typed yet.
 *
 * ## Why it is a separate panel and not a dropdown inside the capsule
 *
 * The capsule is 56dp of glass with a rim; suggestions are a list that grows with
 * content, needs its own scroll, and must sit *below* the pill row rather than over
 * it. Putting them in the same component is how the old bar ended up with a 659-line
 * file whose style block had to serve two unrelated layouts. The panel owns rows
 * and sections; the capsule owns the field; the pill row owns the filters.
 *
 * ## All copy is injected
 *
 * Every string here is a prop, because every string here is customer copy in four
 * languages and the audit ratchets hardcoded English per file. A panel that reads
 * `getTranslation` itself would also need the language passed down through five
 * layers — the container already has `t`, so it hands over finished words.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ArrowUpLeft from 'lucide-react-native/icons/arrow-up-left';
import Clock3 from 'lucide-react-native/icons/clock-3';
import LayoutGrid from 'lucide-react-native/icons/layout-grid';
import Search from 'lucide-react-native/icons/search';
import ShoppingBag from 'lucide-react-native/icons/shopping-bag';
import Store from 'lucide-react-native/icons/store';
import TrendingUp from 'lucide-react-native/icons/trending-up';
import Wrench from 'lucide-react-native/icons/wrench';
import { Text } from '@/components/LocalizedText';
import type { SearchItem } from '../searchBarLogic';
import {
  BADGE_INK,
  GLASS_EDGE,
  GLASS_FILL,
  INK,
  INK_FAINT,
  INK_MUTED,
  SEARCH_TYPE,
} from '../searchTheme';

import { RADII } from '@zaff-it/shared/tokens';
export interface SearchSuggestionsPanelLabels {
  suggestions: string;
  searching: string;
  recent: string;
  clearHistory: string;
  popular: string;
  noMatches: string;
  /** "See all results for “atta”" — already interpolated by the container. */
  seeAll: string;
  unavailable: string;
}

export interface SearchSuggestionsPanelProps {
  query: string;
  suggestions: readonly SearchItem[];
  recent: readonly string[];
  popular: readonly string[];
  loading: boolean;
  labels: SearchSuggestionsPanelLabels;
  onSelectSuggestion: (item: SearchItem) => void;
  onSelectTerm: (term: string) => void;
  onSubmit: () => void;
  onClearHistory: () => void;
}

export function SearchSuggestionsPanel({
  query,
  suggestions,
  recent,
  popular,
  loading,
  labels,
  onSelectSuggestion,
  onSelectTerm,
  onSubmit,
  onClearHistory,
}: SearchSuggestionsPanelProps): React.ReactElement {
  const typing = query.trim().length > 0;

  return (
    <View style={styles.panel}>
      {typing ? (
        <>
          <Text style={styles.section}>{loading ? labels.searching : labels.suggestions}</Text>

          {suggestions.map((item) => (
            <Pressable
              key={item.id}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => onSelectSuggestion(item)}
              accessibilityRole="button"
              /* Row identity, not "button": a screen reader that says "button,
                 button, button" down a list is a list you cannot use. */
              accessibilityLabel={`${item.title}. ${item.subtitle || item.type}`}
            >
              <View style={styles.rowIcon}>
                <TypeGlyph type={item.type} />
              </View>
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {item.subtitle || item.type}
                  {item.distanceKm != null ? ` · ${item.distanceKm.toFixed(1)} km` : ''}
                </Text>
              </View>
              {item.isAvailable === false ? (
                <Text style={styles.unavailable}>{labels.unavailable}</Text>
              ) : (
                <ArrowUpLeft size={17} color={INK_FAINT} />
              )}
            </Pressable>
          ))}

          {suggestions.length === 0 && !loading ? (
            <Text style={styles.empty}>{labels.noMatches}</Text>
          ) : null}

          <Pressable
            style={styles.seeAll}
            onPress={onSubmit}
            accessibilityRole="button"
            accessibilityLabel={labels.seeAll}
          >
            <Search size={16} color={INK} strokeWidth={2.2} />
            <Text style={styles.seeAllText} numberOfLines={1}>
              {labels.seeAll}
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          {recent.length > 0 ? (
            <>
              <View style={styles.recentHeader}>
                <Text style={styles.section}>{labels.recent}</Text>
                <Pressable
                  onPress={onClearHistory}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={labels.clearHistory}
                >
                  <Text style={styles.clearHistory}>{labels.clearHistory}</Text>
                </Pressable>
              </View>
              {recent.map((term) => (
                <Pressable
                  key={term}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                  onPress={() => onSelectTerm(term)}
                  accessibilityRole="button"
                  accessibilityLabel={term}
                >
                  <Clock3 size={17} color={INK_FAINT} />
                  <Text style={[styles.recentText]} numberOfLines={1}>
                    {term}
                  </Text>
                  <ArrowUpLeft size={17} color={INK_FAINT} />
                </Pressable>
              ))}
            </>
          ) : null}

          <Text style={[styles.section, recent.length > 0 && styles.sectionSpaced]}>
            {labels.popular}
          </Text>
          {popular.map((term) => (
            <Pressable
              key={term}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => onSelectTerm(term)}
              accessibilityRole="button"
              accessibilityLabel={term}
            >
              <TrendingUp size={16} color={BADGE_INK} />
              <Text style={styles.recentText} numberOfLines={1}>
                {term}
              </Text>
              <ArrowUpLeft size={17} color={INK_FAINT} />
            </Pressable>
          ))}
        </>
      )}
    </View>
  );
}

function TypeGlyph({ type }: { type: SearchItem['type'] }): React.ReactElement {
  if (type === 'shop') return <Store size={17} color={INK} strokeWidth={2.1} />;
  if (type === 'service') return <Wrench size={17} color={INK} strokeWidth={2.1} />;
  if (type === 'category') return <LayoutGrid size={17} color={INK} strokeWidth={2.1} />;
  return <ShoppingBag size={17} color={INK} strokeWidth={2.1} />;
}

const styles = StyleSheet.create({
  /**
   * The panel is the same glass as the capsule, one step denser: it overlaps the
   * page, so it has to be readable over whatever is behind it.
   */
  panel: {
    marginTop: 10,
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 6,
    backgroundColor: GLASS_FILL,
    borderWidth: 1,
    borderColor: GLASS_EDGE,
    shadowColor: INK,
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  section: {
    ...SEARCH_TYPE.sectionLabel,
    color: INK_MUTED,
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  sectionSpaced: {
    marginTop: 6,
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 10,
  },
  clearHistory: {
    ...SEARCH_TYPE.count,
    color: INK_MUTED,
    fontSize: 11.5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    minHeight: 44,
  },
  rowPressed: {
    backgroundColor: 'rgba(15,23,42,0.04)',
  },
  rowIcon: {
    width: 30,
    height: 30,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.04)',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    ...SEARCH_TYPE.rowTitle,
    color: INK,
  },
  rowSubtitle: {
    ...SEARCH_TYPE.rowSubtitle,
    color: INK_MUTED,
    textTransform: 'capitalize',
  },
  recentText: {
    flex: 1,
    ...SEARCH_TYPE.rowTitle,
    color: INK,
  },
  unavailable: {
    ...SEARCH_TYPE.count,
    color: INK_MUTED,
  },
  empty: {
    ...SEARCH_TYPE.rowSubtitle,
    color: INK_MUTED,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    marginHorizontal: 4,
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(15,23,42,0.05)',
  },
  seeAllText: {
    flex: 1,
    ...SEARCH_TYPE.rowTitle,
    color: INK,
  },
});

export default SearchSuggestionsPanel;
