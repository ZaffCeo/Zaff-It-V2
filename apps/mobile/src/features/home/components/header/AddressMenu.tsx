/**
 * The selector that drops out of the delivery bar.
 *
 * ```text
 *  ┌──────────────────────────────────────┐
 *  │ YOUR ADDRESSES                       │
 *  │ 🏠 Home • Station Road, Makrana    ✓ │
 *  │ 💼 Work • MI Road, Jaipur            │
 *  ├──────────────────────────────────────┤
 *  │ ◎  Use Current Location (GPS)        │
 *  │ +  Add New Address                   │
 *  └──────────────────────────────────────┘
 * ```
 *
 * ## Why a floating card and not a modal
 *
 * The customer is choosing between a handful of addresses while looking at the
 * screen they are ordering from. A modal hides that context and adds a dismiss step;
 * this card sits under the bar, dims nothing, and a tap outside closes it. It is the
 * difference between a picker and a page.
 *
 * ## Order is the store's
 *
 * Rows arrive already sorted by the query (`is_default` first, then newest), and the
 * tick marks whatever `selectedAddressId` says — not "the first row", because a
 * customer who picked their office an hour ago is still shopping from their office.
 *
 * ## The rows that are not addresses
 *
 * GPS and "Add New Address" are actions, not destinations, so they sit below a
 * divider and are drawn differently (no tick column, no sub-label). Adding them to
 * the address list would make the list's length lie about how many addresses exist.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isActiveAddress, type SavedAddressSummary } from '@/features/address/useSavedAddresses';
import { addressIcon } from '@/features/address/addressLabel';
import { HEADER_METRICS, HEADER_TYPE, type HeaderPalette } from './headerTheme';

export interface AddressMenuLabels {
  /** "Your addresses" */
  section: string;
  /** "Use Current Location (GPS)" */
  gps: string;
  /** "Add New Address" */
  add: string;
  /** Shown above the actions when the account has no saved addresses. */
  empty: string;
}

export interface AddressMenuProps {
  palette: HeaderPalette;
  addresses: readonly SavedAddressSummary[];
  selectedId: string | null;
  labels: AddressMenuLabels;
  loading: boolean;
  usingGps: boolean;
  onSelect: (address: SavedAddressSummary) => void;
  onUseGps: () => void;
  onAddNew: () => void;
}

const ICONS = {
  home: 'home' as const,
  work: 'briefcase' as const,
  pin: 'location' as const,
};

export function AddressMenu({
  palette,
  addresses,
  selectedId,
  labels,
  loading,
  usingGps,
  onSelect,
  onUseGps,
  onAddNew,
}: AddressMenuProps): React.ReactElement {
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.menu,
          borderColor: palette.menuEdge,
          shadowColor: palette.menuShadow,
        },
      ]}
    >
      <Text style={[styles.section, { color: palette.inkMuted }]}>{labels.section}</Text>

      {addresses.length > 0 ? (
        <ScrollView style={styles.list} bounces={false} showsVerticalScrollIndicator={false}>
          {addresses.map((address) => {
            const active = isActiveAddress(address, selectedId);
            return (
              <Pressable
                key={address.id}
                onPress={() => onSelect(address)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${address.label}, ${address.line1}, ${address.city}`}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <View style={styles.rowIcon}>
                  <Ionicons
                    name={ICONS[addressIcon(address.label)]}
                    size={16}
                    color={active ? palette.tick : palette.inkFaint}
                  />
                </View>
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                    {address.label} • {address.line1}
                  </Text>
                  <Text style={[styles.rowSub, { color: palette.inkMuted }]} numberOfLines={1}>
                    {[address.city, address.pincode].filter(Boolean).join(' ')}
                  </Text>
                </View>
                {active ? (
                  <Ionicons name="checkmark" size={17} color={palette.tick} />
                ) : (
                  <View style={styles.tickSpacer} />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.emptyWrap}>
          {loading ? (
            <ActivityIndicator size="small" color={palette.inkMuted} />
          ) : (
            <Text style={[styles.empty, { color: palette.inkMuted }]}>{labels.empty}</Text>
          )}
        </View>
      )}

      <View style={[styles.divider, { backgroundColor: palette.menuEdge }]} />

      <Pressable
        onPress={onUseGps}
        disabled={usingGps}
        accessibilityState={{ disabled: usingGps }}
        accessibilityRole="button"
        accessibilityLabel={labels.gps}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      >
        <View style={styles.rowIcon}>
          {usingGps ? (
            <ActivityIndicator size="small" color={palette.tick} />
          ) : (
            <Ionicons name="locate" size={16} color={palette.tick} />
          )}
        </View>
        <Text style={[styles.actionText, { color: palette.ink }]} numberOfLines={2}>
          {labels.gps}
        </Text>
      </Pressable>

      <Pressable
        onPress={onAddNew}
        accessibilityRole="button"
        accessibilityLabel={labels.add}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      >
        <View style={styles.rowIcon}>
          <Ionicons name="add" size={17} color={palette.inkFaint} />
        </View>
        <Text style={[styles.actionText, { color: palette.ink }]} numberOfLines={1}>
          {labels.add}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: HEADER_METRICS.menuRadius,
    borderWidth: 1,
    paddingTop: 8,
    paddingBottom: 6,
    /* The dropdown overlaps the feed; a shadow is what separates it from a card
       that happens to be behind it. */
    shadowOpacity: 1,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
    overflow: 'hidden',
  },
  section: {
    ...HEADER_TYPE.menuSection,
    textTransform: 'uppercase',
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
  list: {
    /* Four rows, then it scrolls — a menu longer than the bar it came from stops
       feeling anchored to it. */
    maxHeight: HEADER_METRICS.menuRow * 4,
  },
  row: {
    minHeight: HEADER_METRICS.menuRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  rowPressed: {
    opacity: 0.72,
  },
  rowIcon: {
    width: 20,
    alignItems: 'center',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  rowTitle: {
    ...HEADER_TYPE.menuRow,
  },
  rowSub: {
    fontSize: 11,
    fontWeight: '500',
  },
  actionText: {
    ...HEADER_TYPE.menuRow,
    /* 13dp, not 13.5: "Use Current Location (GPS)" is the longest string in the
       menu and at 320dp it was losing its final bracket. */
    fontSize: 13,
    flex: 1,
  },
  tickSpacer: {
    width: 17,
  },
  emptyWrap: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 44,
    justifyContent: 'center',
  },
  empty: {
    fontSize: 12,
    fontWeight: '500',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 14,
  },
});

export default AddressMenu;
