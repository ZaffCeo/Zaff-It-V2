/**
 * OrdersChrome — the two blocks of the Orders tab that are pure presentation:
 * its header (tab-root and pushed variants) and its empty state.
 *
 * Extracted from `OrdersAndSupportScreen` when that file reached its 660-line
 * budget. Both blocks were already self-contained: the header needed
 * `isTabRoot` and two callbacks, the empty state needed the guest flag and four.
 * Keeping them here also puts the empty state's four ways out next to the copy
 * that introduces them, which is where a designer will look for them.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { EmptyState } from '@/components/StateViews';
import { QuickActions, type QuickAction } from '@/components/customer/QuickActions';
import { TabHeader } from '@/components/customer/TabHeader';
import { SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { OrdersHeaderTitle } from './OrdersHeaderTitle';
import { OrdersHelpButton } from './OrdersHelpButton';
import { ScreenBackChip } from '@/components/Chrome';

export const OrdersHeader: React.FC<{
  isTabRoot: boolean;
  canGoBack: boolean;
  title: string;
  subtitle: string;
  helpLabel: string;
  narrow: boolean;
  onHelp: () => void;
}> = ({ isTabRoot, canGoBack, title, subtitle, helpLabel, narrow, onHelp }) => {
  const help = <OrdersHelpButton onPress={onHelp} a11yLabel={helpLabel} narrow={narrow} />;
  if (isTabRoot) {
    /* Tab root: no back column, so the title starts at the same 16dp content gutter. */
    return <TabHeader title={title} subtitle={subtitle} right={help} />;
  }
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        {canGoBack ? <ScreenBackChip tone="light" /> : null}
        <View style={styles.headerTextWrap}>
          <OrdersHeaderTitle
            title={title}
            subtitle={subtitle}
            titleColor={SURFACE_CREAM.textPrimary}
            subtitleColor={SURFACE_CREAM.textMuted}
          />
        </View>
        {help}
      </View>
    </View>
  );
};

/**
 * The empty tab's three ways out, in one place: the labels are the dictionary's
 * (so they already exist in all four locales) and the handlers belong to the
 * screen that owns navigation.
 */
export const ordersEmptyActions = (
  labels: { stores: string; categories: string; support: string; askZaffy?: string },
  on: { stores: () => void; categories: () => void; support: () => void; askZaffy?: () => void },
): QuickAction[] => [
  { key: 'stores', icon: 'storefront-outline', label: labels.stores, onPress: on.stores },
  { key: 'categories', icon: 'grid-outline', label: labels.categories, onPress: on.categories },
  ...(labels.askZaffy && on.askZaffy
    ? [
        {
          key: 'askZaffy',
          icon: 'chatbubble-ellipses-outline' as const,
          label: labels.askZaffy,
          onPress: on.askZaffy,
        },
      ]
    : []),
  { key: 'support', icon: 'chatbubbles-outline', label: labels.support, onPress: on.support },
];

export const OrdersEmptyState: React.FC<{
  title: string;
  subtitle: string;
  ctaLabel: string;
  onCtaPress: () => void;
  actions: QuickAction[];
}> = ({ title, subtitle, ctaLabel, onCtaPress, actions }) => (
  <View style={styles.emptyWrap}>
    <EmptyState
      icon="receipt-outline"
      title={title}
      subtitle={subtitle}
      ctaLabel={ctaLabel}
      onCtaPress={onCtaPress}
      mode="light"
    />
    {/* Browsing needs no account, so the grid is the same for a guest and for a
     * signed-in customer with no orders yet. */}
    <QuickActions actions={actions} />
  </View>
);

const styles = StyleSheet.create({
  header: {
    backgroundColor: 'rgba(255, 253, 249, 0.9)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.8)',
    boxShadow: '0px 4px 10px rgba(150, 120, 70, 0.10)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
  },
  headerTextWrap: { flex: 1 },
  emptyWrap: { gap: SPACING.md },
});
