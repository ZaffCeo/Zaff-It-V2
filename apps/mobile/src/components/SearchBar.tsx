/**
 * The smart search system — container.
 *
 * ```text
 *  ╭────────────────────────────────────────────────────────────╮
 *  │ ⌕  Search anything, anywhere…      ⌾  ⧉   ( zaffy )        │  AuroraSearchField
 *  ╰────────────────────────────────────────────────────────────╯
 *   ( zaffy ) All    🛍 Products 2.4k    🏪 Shops 480    🔧 Services 120   SmartFilterPills
 *   ┌ suggestions / recent / popular ───────────────────────────┐   SearchSuggestionsPanel
 * ```
 *
 * ## What this file is now
 *
 * It is **state and wiring**, and nothing else: the query, the active filter, the
 * open/closed suggestion panel, and the four callbacks the home header already
 * passes. It owns no markup beyond stacking three components, and no style beyond
 * that stack.
 *
 * It used to be 659 lines: a synonym table, a scorer, an AsyncStorage history, the
 * filter definitions, an inline suggestion list and 330 lines of `StyleSheet`. The
 * brief's ask — "break the components apart, every feature its own system" — is
 * answered by the four files that replaced it:
 *
 *   `features/search/searchBarLogic.ts`      what matches, what the filters are,
 *                                            how many records each holds
 *   `features/search/useSearchHistory.ts`    the device-side recent list
 *   `features/search/components/*`           the capsule, the pills, the panel
 *   `features/search/searchTheme.ts`         the glass/aurora visual language
 *
 * A change to the aurora rim no longer risks the synonym table. A change to how
 * counts are abbreviated no longer risks a layout.
 *
 * ## Behaviour that did *not* change
 *
 * Same props, so `HomeHeader` (and the product/category/shop routing it does on a
 * selection) is untouched: typing still filters live, a tap still routes, submit
 * still opens `UniversalSearch`, and the filter is still passed through to it — now
 * alongside a real count in the pill.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import {
  POPULAR_SEARCHES,
  SEARCH_FILTERS,
  countSearchItems,
  formatCountLabel,
  normalizeQuery,
  searchItems,
  type SearchFilterId,
  type SearchItem,
} from '@/features/search/searchBarLogic';
import { useSearchHistory } from '@/features/search/useSearchHistory';
import { AuroraSearchField } from '@/features/search/components/AuroraSearchField';
import { useRotatingPlaceholder } from '@/features/search/useRotatingPlaceholder';
import { SmartFilterPills } from '@/features/search/components/SmartFilterPills';
import { SearchSuggestionsPanel } from '@/features/search/components/SearchSuggestionsPanel';

export type { SearchItem } from '@/features/search/searchBarLogic';

/** The filter id the rest of the app has always used for "no filter". */
export type SearchFilter = SearchFilterId;

type Props = {
  searchItems: SearchItem[];
  onSearch: (query: string, filter: SearchFilter) => void;
  onSelectItem?: (item: SearchItem) => void;
  onVoicePress: () => void;
  onParchiPress: () => void;
  /**
   * Opens the Ask Zaffy assistant.
   *
   * Kept as a prop (rather than reaching for navigation here) because the home
   * header already knows how to open the chat with a prompt. Omit it on screens
   * with no assistant and the mascot button disappears.
   */
  onZaffyPress?: () => void;
  loading?: boolean;
  /** Overrides the localised placeholder when a screen needs its own. */
  placeholder?: string;
};

export default function SearchBar({
  searchItems: items,
  onSearch,
  onSelectItem,
  onVoicePress,
  onParchiPress,
  onZaffyPress,
  loading = false,
  placeholder,
}: Props): React.ReactElement {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilterId>('all');
  const [showSuggestions, setShowSuggestions] = useState(false);

  /* Filter labels and a11y copy are customer copy: "सेवाएँ", not "Services". */
  const language = useAppStore((state) => state.language);
  const t = getTranslation(language);
  const history = useSearchHistory();

  /*
   * The rotating suggestion: the language's own curated lines, one every 2.8 s,
   * paused the moment the field is focused or holds a query. `useRotatingPlaceholder`
   * owns the timer and the language reset; this screen only says whether the
   * field is empty and unfocused.
   */
  const [fieldFocused, setFieldFocused] = useState(false);
  const rotating = useRotatingPlaceholder({
    language,
    dictionary: t,
    value: query,
    focused: fieldFocused,
  });

  const suggestions = useMemo(() => searchItems(items, query, filter), [items, query, filter]);

  /* Counts come from the same array the bar searches, so a pill can never
     advertise a number the search would not return. */
  const counts = useMemo(() => countSearchItems(items), [items]);

  const submit = useCallback(
    (value = query) => {
      const clean = normalizeQuery(value);
      if (!clean) return;
      setQuery(value);
      history.remember(clean);
      setShowSuggestions(false);
      Keyboard.dismiss();
      onSearch(clean, filter);
    },
    [filter, history, onSearch, query],
  );

  const selectSuggestion = useCallback(
    (item: SearchItem) => {
      setQuery(item.title);
      history.remember(item.title);
      setShowSuggestions(false);
      Keyboard.dismiss();
      if (onSelectItem) onSelectItem(item);
      else onSearch(item.title, filter);
    },
    [filter, history, onSearch, onSelectItem],
  );

  const selectTerm = useCallback(
    (term: string) => {
      setQuery(term);
      submit(term);
    },
    [submit],
  );

  const labels = useMemo(
    () => ({
      suggestions: t.searchSectionSuggestions,
      searching: t.searchLoading,
      recent: t.searchSectionRecent,
      clearHistory: t.searchClearHistory,
      popular: t.searchSectionPopular,
      noMatches: t.searchNoMatches,
      seeAll: t.searchSeeAll.replace('{q}', query.trim()),
      unavailable: t.searchUnavailable,
    }),
    [t, query],
  );

  return (
    <View style={styles.wrapper}>
      <AuroraSearchField
        value={query}
        onChangeText={(value) => {
          setQuery(value);
          setShowSuggestions(true);
        }}
        onSubmit={() => submit()}
        onFocus={() => {
          setFieldFocused(true);
          setShowSuggestions(true);
        }}
        onBlur={() => setFieldFocused(false)}
        onClear={() => {
          setQuery('');
          setShowSuggestions(true);
        }}
        placeholder={placeholder ?? rotating.text}
        onVoicePress={onVoicePress}
        onScanPress={onParchiPress}
        onZaffyPress={onZaffyPress}
        loading={loading}
        labels={{
          field: t.searchA11yField,
          clear: t.searchA11yClear,
          voice: t.searchA11yVoice,
          scan: t.searchA11yScan,
          zaffy: t.searchA11yZaffy,
        }}
      />

      <SmartFilterPills
        filters={SEARCH_FILTERS}
        counts={counts}
        activeId={filter}
        labelFor={(definition) => t[definition.labelKey]}
        resultsFor={(count) => t.searchResultsCount.replace('{n}', formatCountLabel(count))}
        onSelect={(id) => {
          setFilter(id);
          /* Choosing a filter while a query is typed should re-open the panel: the
             results underneath just changed. */
          if (query.trim().length > 0) setShowSuggestions(true);
        }}
      />

      {showSuggestions ? (
        <SearchSuggestionsPanel
          query={query}
          suggestions={suggestions}
          recent={history.recent}
          popular={POPULAR_SEARCHES}
          loading={loading}
          labels={labels}
          onSelectSuggestion={selectSuggestion}
          onSelectTerm={selectTerm}
          onSubmit={() => submit()}
          onClearHistory={history.clear}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
});
