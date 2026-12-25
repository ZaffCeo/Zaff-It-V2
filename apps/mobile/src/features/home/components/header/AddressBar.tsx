/**
 * Row 2: the delivery bar — where the order goes, and how fast it arrives.
 *
 * ```text
 *  ╭───────────────────────────────────────────────────────────────╮
 *  │ 📍 Deliver to                    ⚡ 25-30 MIN ▾               │
 *  │    Home • Station Road, N…  ▾                                 │
 *  ╰───────────────────────────────────────────────────────────────╯
 * ```
 *
 * ## What changed, and why it matters
 *
 * The old pill was a single line — "Delivering to / Home • Makrana" — with a
 * `chevron-forward` that opened the address book *screen*. It looked like a
 * navigation row and behaved like one, so the only way to see your other addresses
 * was to leave the home screen. The reference makes it a **selector**: the chevron
 * points down, the menu opens underneath, and choosing an address happens without
 * navigating anywhere.
 *
 * ## The two labels are two different facts
 *
 * "Deliver to" is the *question*; the address is the *answer*. Keeping them on
 * separate lines is what allows the answer to be 13.5dp bold instead of being
 * truncated into the same line as a label — and it is why the bar has to be 46dp
 * rather than the 36dp a single-line pill would need.
 *
 * The pin turns amber and the bar says "Outside service area" when the selected
 * address is not inside a zone; that is the same fact the promise chip would otherwise
 * contradict, so when unserviceable the chip is replaced by the warning.
 *
 * ## Two controls in one capsule, not one control with a decoration
 *
 * The speed chip used to be a `View` inside the bar's `Pressable`: tapping it opened
 * the address menu, which is not what "25-30 MIN" offers to do. Now that it opens the
 * delivery-speed menu it has to be its own control, so the bar is a `View` holding two
 * pressables — the address region (flex 1) and the chip. That is also the honest
 * accessibility tree: two buttons with two distinct names, instead of one button whose
 * label happened to mention a speed.
 *
 * The capsule keeps its single visual edge (the fill and the hairline live on the
 * outer `View`), so splitting the hit areas costs nothing on screen.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { HEADER_METRICS, HEADER_TYPE, type HeaderPalette } from './headerTheme';

export interface AddressBarProps {
  palette: HeaderPalette;
  /** "Deliver to" — already localised. */
  label: string;
  /** The selected address (already shortened), or null when there is none. */
  address: string | null;
  /** Shown instead of the address when there is none, e.g. "Select delivery address". */
  fallbackLabel: string;
  serviceable: boolean;
  /**
   * The promise chip: "25-30 MIN" for Kwick, "MAX 2 HR" for Same Day.
   *
   * Null when there is nothing honest to promise (an unserviceable address, or a
   * catalogue with no timings), in which case no chip is drawn at all.
   */
  promiseLabel: string | null;
  /** Flash for Kwick, calendar for Same Day. */
  promiseIcon: 'flash' | 'calendar';
  /** Opens the delivery-speed menu; null on an unserviceable address. */
  onPromisePress: (() => void) | null;
  /** Accessibility name of the promise chip, e.g. "Delivery speed, Kwick, 25-30 Min". */
  promiseA11y: string;
  open: boolean;
  /** True while the *promise* menu is the one open, so its chevron flips, not the bar's. */
  promiseOpen: boolean;
  /**
   * Tighten the badge on phones narrower than ~360dp.
   *
   * At 320dp the speed badge, the pin, the chevron and the address share 288dp;
   * with the reference's 11dp chip the address truncates to "Select a…". The badge
   * loses one point of type and four of padding instead, which is invisible and
   * buys the address two dozen pixels.
   */
  compact: boolean;
  onPress: () => void;
  /** Accessibility name, e.g. "Delivery location, Home • Station Road" */
  a11yLabel: string;
}

export function AddressBar({
  palette,
  label,
  address,
  fallbackLabel,
  serviceable,
  promiseLabel,
  promiseIcon,
  onPromisePress,
  promiseA11y,
  open,
  promiseOpen,
  compact,
  onPress,
  a11yLabel,
}: AddressBarProps): React.ReactElement {
  const pill = (
    <>
      <Ionicons
        name={serviceable ? 'location' : 'warning-outline'}
        size={compact ? 16 : 17}
        color={serviceable ? palette.pin : palette.warnInk}
      />
      <View style={styles.textWrap}>
        <Text style={[styles.label, { color: palette.inkMuted }]} numberOfLines={1}>
          {serviceable ? label : fallbackLabel}
        </Text>
        <View style={styles.valueRow}>
          <Text
            style={[styles.value, compact && styles.valueCompact, { color: palette.ink }]}
            numberOfLines={1}
          >
            {address ?? fallbackLabel}
          </Text>
          {/* ▾ — the whole point of the redesign: this opens a menu, not a screen. */}
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={13}
            color={palette.inkFaint}
          />
        </View>
      </View>
    </>
  );

  return (
    <View
      /* The smoke harness measures this row against the tile column: the address bar
         and the search capsule below it must share one left edge. */
      testID="home-address-bar"
      style={[
        styles.bar,
        compact && styles.barCompact,
        { backgroundColor: palette.glass, borderColor: palette.hairline },
      ]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={a11yLabel}
        /* The address region is 28dp of text inside a 46dp capsule. 9dp above and below
           makes the whole half of the bar tappable, which is what it looks like. */
        hitSlop={{ top: 9, bottom: 9 }}
        style={({ pressed }) => [styles.addressZone, pressed && styles.zonePressed]}
      >
        {pill}
      </Pressable>

      {promiseLabel && onPromisePress ? (
        <Pressable
          onPress={onPromisePress}
          accessibilityRole="button"
          accessibilityState={{ expanded: promiseOpen }}
          accessibilityLabel={promiseA11y}
          /* 23dp of chip inside a 46dp bar: 11dp of slop makes it the bar's full height. */
          hitSlop={{ top: 11, bottom: 11, left: 4, right: 4 }}
          style={({ pressed }) => [
            styles.eta,
            compact && styles.etaCompact,
            { backgroundColor: palette.etaFill },
            pressed && styles.zonePressed,
          ]}
        >
          <Ionicons name={promiseIcon} size={compact ? 10 : 11} color={palette.etaInk} />
          <Text
            style={[styles.etaText, compact && styles.etaTextCompact, { color: palette.etaInk }]}
            numberOfLines={1}
          >
            {promiseLabel}
          </Text>
          <Ionicons
            name={promiseOpen ? 'chevron-up' : 'chevron-down'}
            size={compact ? 9 : 10}
            color={palette.etaInk}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: HEADER_METRICS.barHeight,
    borderRadius: HEADER_METRICS.barRadius,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 6,
  },
  /* 320dp: two points of padding, two of gap and half a point of type. The copy also
     carries weight here — "Select address" needed 100pt in a 91pt box and rendered as
     "Select add…", so the placeholder is "Add address" (78pt), measured in the export
     at 320dp rather than guessed. */
  barCompact: {
    paddingLeft: 10,
    paddingRight: 8,
    gap: 6,
  },
  /* The address half of the capsule. `flex: 1` so the chip sits at the right edge and
     the address is the thing that truncates, never the promise. */
  addressZone: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  /* A press on either half dims that half only — the capsule's own fill stays put, so
     the bar never looks like it moved. */
  zonePressed: {
    opacity: 0.62,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  label: {
    ...HEADER_TYPE.addressLabel,
    textTransform: 'uppercase',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  value: {
    ...HEADER_TYPE.addressValue,
    flexShrink: 1,
  },
  valueCompact: {
    fontSize: 13,
  },
  eta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: HEADER_METRICS.etaRadius,
  },
  etaCompact: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 2,
  },
  etaText: {
    ...HEADER_TYPE.eta,
  },
  etaTextCompact: {
    fontSize: 11,
    letterSpacing: 0,
  },
});

export default AddressBar;
