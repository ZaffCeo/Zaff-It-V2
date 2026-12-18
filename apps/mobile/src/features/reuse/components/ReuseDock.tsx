/**
 * The ReUse dock — the same bar as the app's own, with Sell raised in the middle.
 *
 * ## Why this shape
 *
 * The founder looked at the `Buy · Rent · Sell +` segmented pill and asked for the bar
 * the rest of the app already uses ("neeche Zaff-It jaisa Navbar hai waisa hi banao,
 * beech me round shape Sell"). So this is the *pill dock*, not a new invention:
 *
 * ```
 *              ╭──╮            ← 62dp gold disc, 20dp proud of the capsule
 *   ┌──────────┴──┴──────────┐
 *   │  Buy   Rent   Wishlist  Chats │
 *   └─────────────────────────┘
 * ```
 *
 * Geometry and paint come from `CustomerDock`'s pill variant, copied as constants rather
 * than imported: that file is a react-navigation tab bar wired to a navigator, a cart
 * pill, a flight layer and scroll-hide motion, and none of that belongs inside a hub
 * screen. The four numbers that matter are here, named.
 *
 * ## Why Sell is a disc and not a fourth tab
 *
 * Buying and renting are states of the list — you are looking at one or the other. Sell
 * is an action: it opens the posting sheet and there is no state in which it is
 * "selected". A control that can never be on must not pretend to be a tab, which is why
 * the disc is a button with a role of its own while the other four are `tab`s.
 *
 * ## Why Wishlist sits in the bar at all
 *
 * The founder's definition: a hearted item is the customer's wishlist, and a wishlist is
 * how a marketplace learns what the town wants. That only works if the list is one tap
 * from the shelf — buried in an account menu it is a settings screen nobody opens.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { RADII, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { PILL_SHADOW, WARM } from '@zaff-it/shared/warm';

/** The four states the bar can be in. Sell is the disc and is not one of them. */
export type ReuseDockSlot = 'buy' | 'rent' | 'wishlist' | 'chats';

const BAR_HEIGHT = 64;
const BAR_RADIUS = 32;
const GUTTER = 12;
/* 62dp disc, 20dp of it below the capsule's top edge — the PILL variant's numbers. */
const DISC = 62;
const DISC_RISE = 20;

type Props = {
  active: ReuseDockSlot;
  savedCount: number;
  labels: {
    buy: string;
    rent: string;
    wishlist: string;
    chats: string;
    sell: string;
    sellLabel: string;
  };
  onSelect: (slot: ReuseDockSlot) => void;
  onSell: () => void;
  bottomInset: number;
};

type TabSpec = {
  slot: ReuseDockSlot;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
  label: string;
  badge?: number;
};

export const ReuseDock: React.FC<Props> = ({
  active,
  savedCount,
  labels,
  onSelect,
  onSell,
  bottomInset,
}) => {
  /* Left = the two ways to shop, right = what is yours. A wishlist and a conversation are
   * both "things I have already touched", which is why they sit on the disc's right. */
  const left: TabSpec[] = [
    { slot: 'buy', icon: 'bag-handle-outline', iconActive: 'bag-handle', label: labels.buy },
    { slot: 'rent', icon: 'calendar-outline', iconActive: 'calendar', label: labels.rent },
  ];
  const right: TabSpec[] = [
    {
      slot: 'wishlist',
      icon: 'heart-outline',
      iconActive: 'heart',
      label: labels.wishlist,
      badge: savedCount,
    },
    {
      slot: 'chats',
      icon: 'chatbubble-ellipses-outline',
      iconActive: 'chatbubble-ellipses',
      label: labels.chats,
    },
  ];

  const tab = (spec: TabSpec) => {
    const on = active === spec.slot;
    return (
      <Pressable
        key={spec.slot}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={
          spec.badge && spec.badge > 0 ? `${spec.label}, ${spec.badge}` : spec.label
        }
        onPress={() => onSelect(spec.slot)}
        style={styles.slot}
      >
        <View>
          <Ionicons
            name={on ? spec.iconActive : spec.icon}
            size={21}
            color={on ? WARM.cta : WARM.muted}
          />
          {spec.badge !== undefined && spec.badge > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{spec.badge > 99 ? '99+' : spec.badge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.slotText, on ? styles.slotTextOn : null]} numberOfLines={1}>
          {spec.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]}>
      <View style={styles.bar}>
        {left.map(tab)}
        {/* The disc's footprint. Empty on purpose: the disc is painted above the bar so
            it can rise past the capsule's top edge, and this keeps the two labels from
            sliding under it. */}
        <View style={styles.discGap} />
        {right.map(tab)}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={labels.sellLabel}
        onPress={onSell}
        style={({ pressed }) => [styles.disc, pressed ? styles.discPressed : null]}
      >
        <Ionicons name="add" size={22} color={WARM.surface} />
        <Text style={styles.discText} numberOfLines={1}>
          {labels.sell}
        </Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: GUTTER,
    /* Room for the half of the disc that stands above the capsule. */
    paddingTop: DISC_RISE,
    backgroundColor: WARM.canvas,
  },
  bar: {
    height: BAR_HEIGHT,
    borderRadius: BAR_RADIUS,
    backgroundColor: WARM.surface,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    ...PILL_SHADOW,
  },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 48 },
  slotText: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '600' },
  slotTextOn: { color: WARM.cta },
  /* Wide enough for a 62dp disc plus its halo; the row's other four slots share the
   * rest evenly, which is what keeps Buy/Rent/Wishlist/Chats from colliding with it. */
  discGap: { width: DISC + 8 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: RADII.full,
    backgroundColor: WARM.cta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.surface,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  disc: {
    position: 'absolute',
    top: 0,
    left: '50%',
    marginLeft: -DISC / 2,
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    backgroundColor: WARM.cta,
    borderWidth: 2,
    borderColor: WARM.surface,
    alignItems: 'center',
    justifyContent: 'center',
    /* Lifted off the bar, so the disc reads as held above it and not glued on. */
    shadowColor: WARM.ink,
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  },
  discPressed: { transform: [{ scale: 0.96 }] },
  discText: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.surface,
    fontWeight: '800',
    marginTop: -2,
  },
});
