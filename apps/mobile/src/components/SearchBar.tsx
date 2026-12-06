/**
 * SearchBar — founder's own design (Wave 16, re-adds the home searchbar
 * removed in Wave 15c). White pill bar + yellow Parchi scan button + mic,
 * filter chips, Hinglish/Hindi/English synonym-aware live suggestions and
 * AsyncStorage-backed recent searches.
 */
import React, { useEffect, useMemo, useState } from 'react';

import {
  View,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { BRAND_COLORS, SURFACE_LIGHT } from '@zaff-it/shared/tokens';

// Deep icon imports, not the barrel: `from 'lucide-react-native'` pulls every
// icon in the set (~2.1k modules / ~2.5 MB) into whichever chunk uses it.
import Search from 'lucide-react-native/icons/search';
import Mic from 'lucide-react-native/icons/mic';
import ScanText from 'lucide-react-native/icons/scan-text';
import X from 'lucide-react-native/icons/x';
import Clock3 from 'lucide-react-native/icons/clock-3';
import ArrowUpLeft from 'lucide-react-native/icons/arrow-up-left';
import ShoppingBag from 'lucide-react-native/icons/shopping-bag';
import Store from 'lucide-react-native/icons/store';
import Wrench from 'lucide-react-native/icons/wrench';
import Sparkles from 'lucide-react-native/icons/sparkles';

const YELLOW = BRAND_COLORS.goldenYellow;
const BLACK = '#121416';
const GREY = '#777777';

const HISTORY_KEY = '@zaff_search_history';
const MAX_HISTORY = 8;

export type SearchItem = {
  id: string;
  title: string;
  subtitle?: string;
  type: 'product' | 'shop' | 'category' | 'service';
  keywords?: string[];
  isAvailable?: boolean;
  distanceKm?: number;
};

type Filter = 'all' | 'product' | 'shop' | 'service';

type Props = {
  searchItems: SearchItem[];
  onSearch: (query: string, filter: Filter) => void;
  onSelectItem?: (item: SearchItem) => void;
  onVoicePress: () => void;
  onParchiPress: () => void;
  /**
   * Opens the Ask Zaffy assistant.
   *
   * This exists because the assistant used to have a large banner on the home
   * screen. Removing that banner reclaimed most of a fold, but it also removed
   * the only thing that told a customer the assistant existed — the remaining
   * paths were two promo slides that only appear on a timer. One 40dp button on
   * the control rail keeps it discoverable without the vertical cost.
   */
  onZaffyPress?: () => void;
  loading?: boolean;
  placeholder?: string;
};

const PLACEHOLDERS = [
  'Search fruits, vegetables...',
  'Find nearby shops...',
  'Search grocery & essentials...',
  'Find services near you...',
];

const SYNONYMS: Record<string, string[]> = {
  aloo: ['आलू', 'potato'],
  आलू: ['aloo', 'potato'],
  potato: ['aloo', 'आलू'],
  pyaaz: ['pyaz', 'प्याज', 'onion'],
  pyaz: ['pyaaz', 'प्याज', 'onion'],
  प्याज: ['pyaaz', 'pyaz', 'onion'],
  onion: ['pyaaz', 'pyaz', 'प्याज'],
  tamatar: ['टमाटर', 'tomato'],
  टमाटर: ['tamatar', 'tomato'],
  tomato: ['tamatar', 'टमाटर'],
  doodh: ['दूध', 'milk'],
  दूध: ['doodh', 'milk'],
  milk: ['doodh', 'दूध'],
  atta: ['आटा', 'flour'],
  आटा: ['atta', 'flour'],
  chawal: ['चावल', 'rice'],
  चावल: ['chawal', 'rice'],
  rice: ['chawal', 'चावल'],
  kela: ['केला', 'banana'],
  केला: ['kela', 'banana'],
  banana: ['kela', 'केला'],
};

function normalize(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[.,!?]/g, '')
    .replace(/\s+/g, ' ');
}

function expandQuery(query: string) {
  const words = normalize(query).split(' ');
  const expanded = new Set(words);

  words.forEach((word) => {
    (SYNONYMS[word] || []).forEach((synonym) => {
      expanded.add(normalize(synonym));
    });
  });

  return Array.from(expanded);
}

// Popular searches — always visible on focus so fresh users (empty history)
// still get instant suggestions (founder fix, Wave 23).
const POPULAR_SEARCHES = [
  'Aloo',
  'Pyaaz',
  'Tamatar',
  'Doodh',
  'Atta',
  'Chawal',
];

const FILTERS: { label: string; value: Filter }[] = [
  { label: 'All', value: 'all' },
  { label: 'Products', value: 'product' },
  { label: 'Shops', value: 'shop' },
  { label: 'Services', value: 'service' },
];

function TypeIcon({ type }: { type: SearchItem['type'] }) {
  if (type === 'shop') return <Store size={19} color={BLACK} />;
  if (type === 'service') return <Wrench size={19} color={BLACK} />;
  if (type === 'category') return <Sparkles size={19} color={BLACK} />;
  return <ShoppingBag size={19} color={BLACK} />;
}

export default function SearchBar({
  searchItems,
  onSearch,
  onSelectItem,
  onVoicePress,
  onParchiPress,
  onZaffyPress,
  loading = false,
  placeholder,
}: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [recent, setRecent] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);

  // Load recent searches
  useEffect(() => {
    AsyncStorage.getItem(HISTORY_KEY)
      .then((value) => {
        if (value) setRecent(JSON.parse(value));
      })
      .catch(() => {});
  }, []);

  // Rotate placeholder
  useEffect(() => {
    if (placeholder) return;

    const timer = setInterval(() => {
      setPlaceholderIndex((current) => (current + 1) % PLACEHOLDERS.length);
    }, 3000);

    return () => clearInterval(timer);
  }, [placeholder]);

  // Local live suggestions.
  // Pass a location-filtered catalogue from the parent.
  const suggestions = useMemo(() => {
    const q = normalize(query);
    if (!q) return [];

    const expanded = expandQuery(q);

    return searchItems
      .filter((item) => {
        if (
          filter !== 'all' &&
          item.type !== filter &&
          !(filter === 'product' && item.type === 'category')
        ) {
          return false;
        }

        const searchable = normalize(
          [item.title, item.subtitle || '', ...(item.keywords || [])].join(' '),
        );

        return expanded.some((word) => searchable.includes(word));
      })
      .sort((a, b) => {
        // Available products first, then nearby results.
        const availability =
          Number(b.isAvailable !== false) - Number(a.isAvailable !== false);

        if (availability !== 0) return availability;

        return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
      })
      .slice(0, 7);
  }, [query, filter, searchItems]);

  async function saveRecent(value: string) {
    const clean = normalize(value);
    if (!clean) return;

    const updated = [clean, ...recent.filter((item) => item !== clean)].slice(
      0,
      MAX_HISTORY,
    );

    setRecent(updated);

    try {
      await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    } catch {}
  }

  function submitSearch(value = query) {
    const clean = normalize(value);
    if (!clean) return;

    setQuery(value);
    saveRecent(value);
    setShowSuggestions(false);
    Keyboard.dismiss();
    onSearch(clean, filter);
  }

  function selectSuggestion(item: SearchItem) {
    setQuery(item.title);
    saveRecent(item.title);
    setShowSuggestions(false);
    Keyboard.dismiss();

    if (onSelectItem) {
      onSelectItem(item);
    } else {
      onSearch(item.title, filter);
    }
  }

  function selectRecent(value: string) {
    setQuery(value);
    submitSearch(value);
  }

  function clearSearch() {
    setQuery('');
    setShowSuggestions(true);
  }

  return (
    <View style={styles.wrapper}>
      {/* MAIN SEARCH BAR */}
      <View style={styles.searchBar}>
        <Search size={20} color={SURFACE_LIGHT.textPrimary} strokeWidth={2.2} />

        <TextInput
          value={query}
          onChangeText={(value) => {
            setQuery(value);
            setShowSuggestions(true);
          }}
          placeholder={placeholder || PLACEHOLDERS[placeholderIndex]}
          placeholderTextColor={SURFACE_LIGHT.textMuted}
          style={styles.input}
          returnKeyType="search"
          onSubmitEditing={() => submitSearch()}
          onFocus={() => setShowSuggestions(true)}
          autoCorrect={false}
          // Wave-23: native/browser autofill dropdown box while typing — off.
          autoComplete="off"
          spellCheck={false}
          importantForAutofill="no"
          underlineColorAndroid="transparent"
          disableFullscreenUI
          accessibilityLabel="Search Zaff-It"
        />

        {loading ? (
          <ActivityIndicator color={SURFACE_LIGHT.textSecondary} size="small" />
        ) : query.length > 0 ? (
          <Pressable
            onPress={clearSearch}
            hitSlop={10}
            accessibilityLabel="Clear search"
            style={styles.clearButton}
          >
            <X size={19} color="#9CA3AF" />
          </Pressable>
        ) : null}

        {/* VOICE */}
        <Pressable
          style={styles.micButton}
          onPress={onVoicePress}
          accessibilityRole="button"
          accessibilityLabel="Voice search"
          hitSlop={5}
        >
          <Mic size={20} color={SURFACE_LIGHT.textPrimary} strokeWidth={2} />
        </Pressable>

        {/* PARCHI SCAN */}
        <Pressable
          style={styles.parchiButton}
          onPress={onParchiPress}
          accessibilityRole="button"
          accessibilityLabel="Scan shopping list"
          hitSlop={5}
        >
          <ScanText size={22} color={BLACK} strokeWidth={2.1} />
        </Pressable>

        {/* ASK ZAFFY — the banner's replacement, at 1/40th the height. */}
        {onZaffyPress ? (
          <Pressable
            style={styles.zaffyButton}
            onPress={onZaffyPress}
            accessibilityRole="button"
            accessibilityLabel="Ask Zaffy"
            hitSlop={5}
          >
            <Sparkles size={19} color={BLACK} strokeWidth={2.1} />
          </Pressable>
        ) : null}
      </View>

      {/* FILTER CHIPS */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filters}
      >
        {FILTERS.map((item) => {
          const active = filter === item.value;

          return (
            <Pressable
              key={item.value}
              onPress={() => setFilter(item.value)}
              style={[styles.filterChip, active && styles.activeFilter]}
            >
              <Text style={[styles.filterText, active && styles.activeFilterText]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* LIVE SUGGESTIONS / RECENT SEARCHES */}
      {showSuggestions && (
        <View style={styles.suggestionsBox}>
          {query.trim().length > 0 ? (
            <>
              <Text style={styles.sectionTitle}>
                {loading ? 'Searching...' : 'Suggestions'}
              </Text>

              {suggestions.map((item) => (
                <Pressable
                  key={item.id}
                  style={styles.suggestionRow}
                  onPress={() => selectSuggestion(item)}
                >
                  <View style={styles.suggestionIcon}>
                    <TypeIcon type={item.type} />
                  </View>

                  <View style={styles.suggestionContent}>
                    <Text style={styles.suggestionTitle}>{item.title}</Text>

                    <Text style={styles.suggestionSubtitle}>
                      {item.subtitle ||
                        item.type.charAt(0).toUpperCase() + item.type.slice(1)}
                      {item.distanceKm != null
                        ? ` · ${item.distanceKm.toFixed(1)} km`
                        : ''}
                    </Text>
                  </View>

                  {item.isAvailable === false ? (
                    <Text style={styles.unavailable}>Unavailable</Text>
                  ) : (
                    <ArrowUpLeft size={18} color="#999999" />
                  )}
                </Pressable>
              ))}

              {suggestions.length === 0 && !loading && (
                <Text style={styles.emptyText}>
                  No matching results. Try another spelling.
                </Text>
              )}

              <Pressable style={styles.viewAll} onPress={() => submitSearch()}>
                <Search size={17} color={BLACK} />
                <Text style={styles.viewAllText}>See all results for "{query}"</Text>
              </Pressable>
            </>
          ) : (
            <>
              {recent.length > 0 && (
                <>
                  <View style={styles.recentHeader}>
                    <Text style={styles.sectionTitle}>Recent searches</Text>

                    <Pressable
                      onPress={async () => {
                        setRecent([]);
                        await AsyncStorage.removeItem(HISTORY_KEY);
                      }}
                    >
                      <Text style={styles.clearHistory}>Clear</Text>
                    </Pressable>
                  </View>

                  {recent.map((item) => (
                    <Pressable
                      key={item}
                      style={styles.suggestionRow}
                      onPress={() => selectRecent(item)}
                    >
                      <Clock3 size={18} color={GREY} />
                      <Text style={styles.recentText}>{item}</Text>
                      <ArrowUpLeft size={18} color="#999999" />
                    </Pressable>
                  ))}
                </>
              )}

              {/* Wave-23: popular searches — fresh users see suggestions too */}
              <Text
                style={[
                  styles.sectionTitle,
                  recent.length > 0 && { marginTop: 7 },
                ]}
              >
                Popular searches
              </Text>
              {POPULAR_SEARCHES.map((item) => (
                <Pressable
                  key={item}
                  style={styles.suggestionRow}
                  onPress={() => selectRecent(item)}
                >
                  <Sparkles size={18} color={BRAND_COLORS.goldenYellow} />
                  <Text style={styles.recentText}>{item}</Text>
                  <ArrowUpLeft size={18} color="#999999" />
                </Pressable>
              ))}
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },

  searchBar: {
    // Founder rule (updated 2026-11-30, Wave 23b): PREMIUM LIGHT design —
    // white surface, theme border, golden glow, compact h56. Dark retired.
    height: 56,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE_LIGHT.surface1,
    borderWidth: 1,
    borderColor: SURFACE_LIGHT.border,
    borderRadius: 18,
    paddingLeft: 14,
    paddingRight: 4,
    shadowColor: BRAND_COLORS.goldenYellow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: BRAND_COLORS.goldenYellowGlow ? 0.32 : 0.28,
    shadowRadius: 10,
    elevation: 3,
  },

  input: {
    flex: 1,
    minWidth: 0,
    height: 48,
    paddingHorizontal: 10,
    fontSize: 15,
    fontWeight: '500',
    color: SURFACE_LIGHT.textPrimary,
  },

  clearButton: {
    padding: 5,
  },

  micButton: {
    width: 40,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: SURFACE_LIGHT.border,
    marginLeft: 4,
  },

  /**
   * Same footprint and touch area as the scan button it sits next to, so the
   * control rail stays a row of equals rather than one emphasised action.
   */
  zaffyButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parchiButton: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: YELLOW,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },

  filters: {
    flexDirection: 'row',
    gap: 9,
    paddingTop: 13,
    paddingBottom: 7,
  },

  filterChip: {
    borderRadius: 30,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 9,
  },

  activeFilter: {
    backgroundColor: YELLOW,
    borderColor: YELLOW,
  },

  filterText: {
    fontSize: 13,
    fontWeight: '500',
    color: BLACK,
  },

  activeFilterText: {
    fontWeight: '700',
  },

  suggestionsBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#ECECEC',
    marginTop: 7,
    paddingHorizontal: 14,
    paddingVertical: 13,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },

  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: BLACK,
    marginBottom: 9,
  },

  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#F2F2F2',
  },

  suggestionIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'SURFACE_CREAM.cream',
    alignItems: 'center',
    justifyContent: 'center',
  },

  suggestionContent: {
    flex: 1,
  },

  suggestionTitle: {
    color: BLACK,
    fontSize: 14,
    fontWeight: '600',
  },

  suggestionSubtitle: {
    color: GREY,
    fontSize: 11,
    marginTop: 3,
  },

  unavailable: {
    color: '#B45309',
    fontSize: 10,
  },

  emptyText: {
    color: GREY,
    fontSize: 13,
    paddingVertical: 13,
  },

  viewAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingTop: 14,
  },

  viewAllText: {
    color: BLACK,
    fontSize: 13,
    fontWeight: '600',
  },

  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  clearHistory: {
    fontSize: 12,
    color: '#B45309',
    fontWeight: '600',
  },

  recentText: {
    flex: 1,
    fontSize: 13,
    color: BLACK,
  },
});
