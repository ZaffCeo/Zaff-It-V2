/**
 * The money on the pill.
 *
 * ## One number, and one mark for how much it can be trusted
 *
 * The total is the *payable* total, not the subtotal: it is what the customer will
 * be asked for, so it is what the pill shows, and it comes from `cart-preview`
 * whenever that has answered. When it has not — the first add, a basket edited
 * offline, a quote that failed — the number is a local estimate, and it prints with
 * a leading `≈` plus the muted ink behind it. That tilde is the whole point of this
 * component existing separately: a pill that prints an estimate exactly like a
 * confirmed price is the "never claim checkout is ready" bug in miniature, and it
 * is invisible in a screenshot unless the type changes too.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { StyleSheet } from 'react-native';
import { PILL_TEXT, PILL_TEXT_DISABLED, PILL_TYPE } from './pillTheme';

export interface PillTotalsProps {
  /** Already formatted, e.g. "₹324". */
  totalLabel: string;
  /** False renders the estimate mark and the quieter ink. */
  verified: boolean;
  /** Narrow phones use a slightly smaller figure so the CTA keeps its width. */
  compact?: boolean;
}

export function PillTotals({
  totalLabel,
  verified,
  compact = false,
}: PillTotalsProps): React.ReactElement {
  return (
    <Text
      style={[
        styles.total,
        compact && styles.totalCompact,
        { color: verified ? PILL_TEXT : PILL_TEXT_DISABLED },
      ]}
      numberOfLines={1}
      allowFontScaling={false}
      /*
       * The screen reader already hears "estimated"/"checked" from the summary's
       * status line (folded into the pill's one a11y label), so this node is
       * hidden rather than repeated — a `≈` read aloud is "almost equal to", which
       * is noise.
       */
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {verified ? totalLabel : `≈ ${totalLabel}`}
    </Text>
  );
}

const styles = StyleSheet.create({
  total: {
    ...PILL_TYPE.total,
    /* The basket's total changes on every add; tabular figures stop the CTA from
       shifting sideways each time a digit gets wider. */
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  totalCompact: {
    fontSize: 14,
  },
});
