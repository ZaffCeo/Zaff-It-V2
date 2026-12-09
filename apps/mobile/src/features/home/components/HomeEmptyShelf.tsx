/**
 * What Home shows when there is nothing to show.
 *
 * Two different empties share one component because they share one cause from the
 * customer's side — "the screen has no products" — and only the copy differs:
 *
 *   - **a filter is on** → the catalogue is fine, the search is not. The way out
 *     is to change the search, so there is no retry button.
 *   - **no filter** → the catalogue really is empty (or the load failed). The way
 *     out is to try again, so there *is* one.
 *
 * ## The bug this replaces
 *
 * This screen used to render the cart's empty state here: a basket icon and "Your
 * cart is empty" on a screen whose entire purpose is browsing. It was invisible in
 * development because the fallback catalogue is never empty, and it is exactly the
 * kind of thing a screenshot test finds and a unit test does not.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { EmptyState } from '@/components/StateViews';
import type { TranslationDictionary } from '@/i18n';

export const HomeEmptyShelf: React.FC<{
  t: TranslationDictionary;
  hasActiveFilter: boolean;
  onRetry: () => void;
}> = ({ t, hasActiveFilter, onRetry }) => (
  <View style={styles.pad}>
    <EmptyState
      icon={hasActiveFilter ? 'search-outline' : 'storefront-outline'}
      title={hasActiveFilter ? t.noResultsTitle : t.emptyCatalogueTitle}
      subtitle={hasActiveFilter ? t.noResultsSubtitle : t.emptyCatalogueSubtitle}
      ctaLabel={hasActiveFilter ? undefined : t.emptyCatalogueCta}
      onCtaPress={hasActiveFilter ? undefined : onRetry}
      mode="light"
    />
  </View>
);

const styles = StyleSheet.create({
  pad: { paddingVertical: 48, paddingHorizontal: 16 },
});
