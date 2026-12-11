/**
 * Row 2: the delivery bar — where the order goes, and how fast it arrives.
 *
 * ```text
 *  ╭───────────────────────────────────────────────────────────────╮
 *  │ 📍 Deliver to                         ⚡ 25-30 MIN            │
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
 * address is not inside a zone; that is the same fact the ETA badge would otherwise
 * contradict, so when unserviceable the badge is replaced by the warning.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  /** "25-30 MIN", or null when the catalogue has no honest estimate. */
  etaLabel: string | null;
  open: boolean;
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
  etaLabel,
  open,
  compact,
  onPress,
  a11yLabel,
}: AddressBarProps): React.ReactElement {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={a11yLabel}
      style={({ pressed }) => [
        styles.bar,
        compact && styles.barCompact,
        {
          backgroundColor: pressed ? palette.pressed : palette.glass,
          borderColor: palette.hairline,
        },
      ]}
    >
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

      {etaLabel ? (
        <View
          style={[styles.eta, compact && styles.etaCompact, { backgroundColor: palette.etaFill }]}
        >
          <Ionicons name="flash" size={compact ? 10 : 11} color={palette.etaInk} />
          <Text
            style={[styles.etaText, compact && styles.etaTextCompact, { color: palette.etaInk }]}
            numberOfLines={1}
          >
            {etaLabel}
          </Text>
        </View>
      ) : null}
    </Pressable>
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
  /* 320dp: two points of padding, two of gap and half a point of type are the
     difference between "Select address" and "Select add…". */
  barCompact: {
    paddingLeft: 10,
    paddingRight: 8,
    gap: 6,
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
    fontSize: 10,
    letterSpacing: 0,
  },
});

export default AddressBar;
