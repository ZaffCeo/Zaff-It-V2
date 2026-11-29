/**
 * SearchBar — founder's own design (Wave 16, re-adds the home searchbar
 * removed in Wave 15c). White pill bar + yellow Parchi scan button + mic,
 * filter chips, Hinglish/Hindi/English synonym-aware live suggestions and
 * AsyncStorage-backed recent searches.
 */
import React, { useEffect, useMemo, useState } from 'react';

import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Keyboard,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  Search,
  Mic,
  ScanText,
  X,
  Clock3,
  ArrowUpLeft,
  ShoppingBag,
  Store,
  Wrench,
  Sparkles,
} from 'lucide-react-native';

const YELLOW = '#FFC703';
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
        <Search size={23} color="#F8F9FA" strokeWidth={2.2} />

        <TextInput
          value={query}
          onChangeText={(value) => {
            setQuery(value);
            setShowSuggestions(true);
          }}
          placeholder={placeholder || PLACEHOLDERS[placeholderIndex]}
          placeholderTextColor="#92959B"
          style={styles.input}
          returnKeyType="search"
          onSubmitEditing={() => submitSearch()}
          onFocus={() => setShowSuggestions(true)}
          autoCorrect={false}
          accessibilityLabel="Search Zaff-It"
        />

        {loading ? (
          <ActivityIndicator color="#F8F9FA" size="small" />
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
          <Mic size={24} color="#F8F9FA" strokeWidth={2} />
        </Pressable>

        {/* PARCHI SCAN */}
        <Pressable
          style={styles.parchiButton}
          onPress={onParchiPress}
          accessibilityRole="button"
          accessibilityLabel="Scan shopping list"
          hitSlop={5}
        >
          <ScanText size={27} color={BLACK} strokeWidth={2.1} />
        </Pressable>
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
            recent.length > 0 && (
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
            )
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
    // Founder rule (CODERABBIT_AUDIT_REQUEST.md): Blinkit-style tall
    // dark-carbon design (#121417, h64).
    height: 64,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121417',
    borderWidth: 1,
    borderColor: '#2A2B30',
    borderRadius: 22,
    paddingLeft: 16,
    paddingRight: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 9,
    elevation: 4,
  },

  input: {
    flex: 1,
    minWidth: 0,
    height: 56,
    paddingHorizontal: 11,
    fontSize: 15,
    fontWeight: '500',
    color: '#F8F9FA',
  },

  clearButton: {
    padding: 5,
  },

  micButton: {
    width: 47,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: '#2E3035',
    marginLeft: 4,
  },

  parchiButton: {
    width: 56,
    height: 56,
    borderRadius: 17,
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
    backgroundColor: '#FFF7D9',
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
