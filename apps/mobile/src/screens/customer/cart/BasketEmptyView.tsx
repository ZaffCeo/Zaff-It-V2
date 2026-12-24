import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SPACING } from '@zaff-it/shared/tokens';
import { EmptyCartPremium } from '@/components/EdgeStates';
import ReorderRail from '@/components/ReorderRail';
import { QuickActions, type QuickAction } from '@/components/customer/QuickActions';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';

export interface BasketEmptyViewProps {
  onBrowse: () => void;
  onExplore: () => void;
  onOrders: () => void;
  onDiscover: () => void;
  onList: () => void;
}

/**
 * Empty state for the Basket tab: hero mascot + primary store CTA, contextual
 * ReorderRail when signed-in history exists, and a balanced 2x2 QuickActions
 * grid so the tab never feels like a dead end.
 */
export const BasketEmptyView: React.FC<BasketEmptyViewProps> = ({
  onBrowse,
  onExplore,
  onOrders,
  onDiscover,
  onList,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const bottomBarHeight = useBottomBarHeight();

  const actions = useMemo<QuickAction[]>(
    () => [
      { key: 'stores', icon: 'storefront-outline', label: t.browseStoresBtn, onPress: onBrowse },
      { key: 'categories', icon: 'grid-outline', label: t.browseCategoriesBtn, onPress: onExplore },
      { key: 'orders', icon: 'receipt-outline', label: t.navOrders, onPress: onOrders },
      { key: 'explore', icon: 'compass-outline', label: t.navExplore, onPress: onDiscover },
      /* A list is what a monthly shop starts from; the cart is where it ends. */
      { key: 'list', icon: 'list-outline', label: t.shoppingListTitle, onPress: onList },
    ],
    [t, onBrowse, onExplore, onOrders, onDiscover, onList],
  );

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: bottomBarHeight + SPACING.lg }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.heroWrap}>
        <EmptyCartPremium onBrowse={onBrowse} onExplore={onExplore} mode="light" />
      </View>

      <ReorderRail />

      <View style={styles.actionsWrap}>
        <QuickActions actions={actions} />
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingTop: SPACING.xs,
    flexGrow: 1,
  },
  heroWrap: {
    paddingHorizontal: SPACING.screenPadding,
  },
  actionsWrap: {
    paddingHorizontal: SPACING.screenPadding,
    marginTop: SPACING.md,
  },
});
