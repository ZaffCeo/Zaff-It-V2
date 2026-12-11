/**
 * The delivery-speed menu, opened from the promise chip in the address bar.
 *
 * ```text
 *  ┌──────────────────────────────────────┐
 *  │ DELIVERY SPEED                       │
 *  │ ⚡ Kwick            25-30 Min      ✓ │
 *  │ 📅 Same Day         Max 2 Hr         │
 *  └──────────────────────────────────────┘
 * ```
 *
 * ## Why the two pills moved in here
 *
 * Home used to carry the Kwick / Same Day switch as its own full-width row, below the
 * welcome carousel. The same fact was then on screen twice: the address bar already
 * promised `⚡ 25-30 MIN`, and 400dp further down a pill said `⚡ Kwick 25-30 Min`. A
 * second row of pills for a binary the bar was already stating was the single largest
 * piece of clutter on the first screen.
 *
 * So the bar's chip became the control. It states the current promise at rest — which
 * is what it did before — and it opens this card when tapped. Same two options, same
 * selection model, one place. The row it replaced is gone, and with it ~56dp of
 * vertical space above "Shop By Category".
 *
 * ## Order, and honesty
 *
 * Kwick first: it is the app's promise and the default. Neither row is disabled — a
 * tier is a *preference*, and the catalogue decides what actually ships; a row that
 * lies about availability would be worse than one that lets the feed come back empty
 * and says so.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { HEADER_METRICS, HEADER_TYPE, type HeaderPalette } from './headerTheme';

export type HomeTier = 'kwick' | 'same-day';

export interface DeliveryPromiseOption {
  id: HomeTier;
  /** "Kwick" */
  label: string;
  /** "25-30 Min" */
  window: string;
}

export interface DeliveryPromiseMenuProps {
  palette: HeaderPalette;
  /** Section label above the rows. */
  section: string;
  options: readonly DeliveryPromiseOption[];
  selected: HomeTier;
  onSelect: (tier: HomeTier) => void;
}

const ICONS: Record<HomeTier, 'flash' | 'calendar'> = {
  kwick: 'flash',
  'same-day': 'calendar',
};

export function DeliveryPromiseMenu({
  palette,
  section,
  options,
  selected,
  onSelect,
}: DeliveryPromiseMenuProps): React.ReactElement {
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
      <Text style={[styles.section, { color: palette.inkMuted }]} numberOfLines={1}>
        {section}
      </Text>

      {options.map((option) => {
        const active = option.id === selected;
        return (
          <Pressable
            key={option.id}
            onPress={() => onSelect(option.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${option.label}, ${option.window}`}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            <View style={styles.rowIcon}>
              <Ionicons
                name={ICONS[option.id]}
                size={16}
                color={active ? palette.tick : palette.inkFaint}
              />
            </View>
            <View style={styles.rowBody}>
              <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                {option.label}
              </Text>
              <Text style={[styles.rowSub, { color: palette.inkMuted }]} numberOfLines={1}>
                {option.window}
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
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: HEADER_METRICS.menuRadius,
    borderWidth: 1,
    paddingTop: 8,
    paddingBottom: 6,
    /* Solid, and elevated for the same reason as the address menu: no blur engine,
       so a translucent card shows the page through itself. */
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
  tickSpacer: {
    width: 17,
  },
});

export default DeliveryPromiseMenu;
