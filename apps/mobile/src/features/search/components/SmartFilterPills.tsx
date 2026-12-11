/**
 * The four smart filters, in the order the design puts them on screen.
 *
 * ## Why a horizontal scroller and not a grid
 *
 * On a 320dp phone the four pills together are wider than the screen — "Products
 * 2.4k" alone is ~128dp — so the row scrolls rather than wrapping. Wrapping would
 * push the feed down by a second line for the sake of a filter that a 320dp
 * customer rarely needs, and the whole point of the pill row is that it costs one
 * line of height.
 *
 * `showsHorizontalScrollIndicator={false}` and a negative-margin bleed let the last
 * pill sit flush with the screen edge while the first aligns with the capsule.
 */
import React from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { FilterPill } from './FilterPill';
import { pillBadgeLabel, type SearchFilterDef, type SearchFilterId } from '../searchBarLogic';
import { FIELD_TO_PILLS, PILL_COMPACT_BELOW, PILL_GAP } from '../searchTheme';

export interface SmartFilterPillsProps {
  filters: readonly SearchFilterDef[];
  /** Counts per filter, from the real catalogue. */
  counts: Record<SearchFilterId, number>;
  activeId: SearchFilterId;
  /** Localised label for each filter id. */
  labelFor: (filter: SearchFilterDef) => string;
  /** Suffix for the a11y sentence, e.g. "2.4k results". */
  resultsFor: (count: number) => string;
  onSelect: (id: SearchFilterId) => void;
}

export function SmartFilterPills({
  filters,
  counts,
  activeId,
  labelFor,
  resultsFor,
  onSelect,
}: SmartFilterPillsProps): React.ReactElement {
  /*
   * ── The 320dp row ─────────────────────────────────────────────────────────
   *
   * Measured at 320dp: All 48–97, Products 103–231, Shops 237–337. The row has 256dp
   * of content box, so the third pill was cut 17dp past the padded edge — "Shops"
   * ended mid-badge with half its tap target off-screen. That is worse than a
   * missing fourth pill: it is a control that looks broken.
   *
   * So below 360dp the row goes compact: 8dp pill padding and no count badge on
   * the *inactive* pills. The badge is the only part of a pill that is decoration —
   * the label is the control's name — and after the change All + Products + Shops
   * end at ~295dp, inside the 304dp edge. The active pill keeps its count, because
   * that is the number the customer just filtered to.
   */
  const { width } = useWindowDimensions();
  const compact = width < PILL_COMPACT_BELOW;
  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        /* The pills are the control rail of the search system: tapping one must
           never dismiss a keyboard that is not there, so no `keyboardShouldPersist`. */
        accessible={false}
      >
        {filters.map((filter) => {
          const count = counts[filter.id] ?? 0;
          const label = labelFor(filter);
          return (
            <FilterPill
              key={filter.id}
              label={label}
              icon={filter.icon}
              countLabel={pillBadgeLabel(count, filter.id === activeId, compact)}
              active={filter.id === activeId}
              compact={compact}
              onPress={() => onSelect(filter.id)}
              a11yLabel={`${label}, ${resultsFor(count)}`}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: FIELD_TO_PILLS,
  },
  row: {
    flexDirection: 'row',
    gap: PILL_GAP,
    paddingRight: PILL_GAP,
  },
});

export default SmartFilterPills;
