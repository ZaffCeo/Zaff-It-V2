/**
 * The left wing's text: the count, and one line that says how much the pill can
 * be trusted.
 *
 * Two lines rather than one long summary, and the second line is *status*, not
 * marketing: "Prices checked", "Checking prices…", "Saved basket · offline",
 * "2 unavailable". The brief's rule — never promise a checkout the basket cannot
 * deliver — is enforced by this line and by the colour it takes, so it is a
 * component of its own rather than a `<Text>` buried in a row.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import type { PillStatus } from './pillCopy';
import { PILL_COUNT_MIN_WIDTH, PILL_STATUS_INK, PILL_TEXT, PILL_TYPE } from './pillTheme';

export interface PillSummaryProps {
  /** "3 Items". */
  countLabel: string;
  /** "Prices checked" and friends. */
  statusLabel: string;
  /** Chooses the status ink. */
  status: PillStatus;
  /**
   * Narrow phones drop the status line: at 320dp there is room for a count and a
   * total or a count and a status, not both, and the count is the one the
   * customer is watching change.
   */
  compact?: boolean;
}

export function PillSummary({
  countLabel,
  statusLabel,
  status,
  compact = false,
}: PillSummaryProps): React.ReactElement {
  return (
    <View style={styles.col}>
      <Text style={styles.count} numberOfLines={1} allowFontScaling={false}>
        {countLabel}
      </Text>
      {compact ? null : (
        <Text
          style={[styles.status, { color: PILL_STATUS_INK[status] }]}
          numberOfLines={1}
          allowFontScaling={false}
        >
          {statusLabel}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  col: {
    /* Never narrower than the count needs; the row may not spend the primary
       fact on decoration (see PILL_COUNT_MIN_WIDTH for the measurement). */
    flexShrink: 1,
    minWidth: PILL_COUNT_MIN_WIDTH,
    marginLeft: 9,
    justifyContent: 'center',
  },
  count: {
    color: PILL_TEXT,
    ...PILL_TYPE.count,
    /* Digits change width as the basket grows; tabular figures stop the count —
       and the discs beside it — from jittering on every add. */
    fontVariant: ['tabular-nums'],
  },
  status: {
    ...PILL_TYPE.status,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
});
