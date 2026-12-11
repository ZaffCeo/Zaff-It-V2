/**
 * One smart filter pill — the filled "All" and the frosted three.
 *
 * ## Two states, two materials
 *
 * The active pill is a **filled** indigo→violet gradient with a lavender glow and a
 * small indicator dot; the others are **frosted** glass with a hairline edge and a
 * quiet count badge. That difference is deliberate and load-bearing: with four
 * equally-weighted pills the customer has to read every label to find the one that
 * is on, which is exactly what the old chip row did. One filled pill answers "which
 * filter am I in?" from across the room.
 *
 * ## Why the count is passed in, not computed
 *
 * The badge shows **real** catalogue counts (`countSearchItems`), so it has to come
 * from the container that holds the catalogue. A hard-coded "2.4k" would be a
 * design that lies the first time the shop adds a product — and it would keep
 * lying after every future one.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ShoppingBag, Store, Wrench } from 'lucide-react-native';
import { ZaffyMark } from './ZaffyMark';
import {
  ACTIVE_DOT,
  ACTIVE_FROM,
  ACTIVE_GLOW,
  ACTIVE_TO,
  BADGE_FILL,
  BADGE_INK,
  INK,
  INK_MUTED,
  PILL_EDGE,
  PILL_FILL,
  PILL_HEIGHT,
  PILL_RADIUS,
  SEARCH_TYPE,
} from '../searchTheme';

export type FilterPillIcon = 'zaffy' | 'bag' | 'store' | 'service';

export interface FilterPillProps {
  label: string;
  icon: FilterPillIcon;
  /** Already abbreviated, e.g. "2.4k". Empty string hides the badge. */
  countLabel: string;
  active: boolean;
  onPress: () => void;
  /** Full sentence for a screen reader, e.g. "Products filter, 2.4k results". */
  a11yLabel: string;
}

export function FilterPill({
  label,
  icon,
  countLabel,
  active,
  onPress,
  a11yLabel,
}: FilterPillProps): React.ReactElement {
  const content = (
    <View style={styles.row}>
      <FilterPillGlyph icon={icon} active={active} />
      <Text style={[styles.label, active ? styles.labelActive : styles.labelIdle]}>{label}</Text>
      {countLabel ? (
        <View style={[styles.badge, active && styles.badgeActive]}>
          <Text style={[styles.badgeText, active && styles.badgeTextActive]}>{countLabel}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={a11yLabel}
      style={({ pressed }) => [styles.base, active && styles.baseActive, pressed && styles.pressed]}
    >
      {active ? (
        <LinearGradient
          colors={[ACTIVE_FROM, ACTIVE_TO]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.fill}
        >
          {content}
          {/* The indicator dot: "this filter is live", per the brief. Sits on the
              cap so it does not eat label width. */}
          <View style={styles.dot} />
        </LinearGradient>
      ) : (
        <View style={styles.fill}>{content}</View>
      )}
    </Pressable>
  );
}

function FilterPillGlyph({
  icon,
  active,
}: {
  icon: FilterPillIcon;
  active: boolean;
}): React.ReactElement {
  /* The mark carries the brand in the active pill and the "AI" meaning in the
     capsule; the three catalogue filters use outline glyphs so they read as
     categories rather than as three more logos. */
  if (icon === 'zaffy') return <ZaffyMark size={15} color={active ? '#FFFFFF' : INK} />;
  const color = active ? '#FFFFFF' : INK_MUTED;
  if (icon === 'bag') return <ShoppingBag size={14} color={color} strokeWidth={2.1} />;
  if (icon === 'store') return <Store size={14} color={color} strokeWidth={2.1} />;
  return <Wrench size={14} color={color} strokeWidth={2.1} />;
}

const styles = StyleSheet.create({
  base: {
    height: PILL_HEIGHT,
    borderRadius: PILL_RADIUS,
    backgroundColor: PILL_FILL,
    borderWidth: 1,
    borderColor: PILL_EDGE,
    /* `overflow: hidden` so the gradient keeps the pill's radius without a wrapper. */
    overflow: 'hidden',
  },
  baseActive: {
    borderColor: 'transparent',
    backgroundColor: ACTIVE_FROM,
    shadowColor: ACTIVE_GLOW,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  fill: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  label: {
    ...SEARCH_TYPE.pill,
  },
  labelActive: {
    color: '#FFFFFF',
  },
  labelIdle: {
    color: INK,
  },
  badge: {
    minWidth: 18,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: BADGE_FILL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* On the filled pill the badge becomes translucent white rather than a dark
     well — a dark chip on a dark gradient reads as a hole. */
  badgeActive: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  badgeText: {
    ...SEARCH_TYPE.count,
    color: BADGE_INK,
    fontVariant: ['tabular-nums'],
  },
  badgeTextActive: {
    color: '#FFFFFF',
  },
  /* Inside the pill's own edge, not hanging off its corner: at 5/6 it read as a
     notification badge glued to the outside of a capsule. */
  dot: {
    position: 'absolute',
    top: 7,
    right: 9,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: ACTIVE_DOT,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
    opacity: 0.92,
  },
});

export default FilterPill;
