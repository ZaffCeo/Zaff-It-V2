/**
 * The one line that explains why the total is not what the basket said.
 *
 * ## Why this is a separate component and not twenty lines inline
 *
 * Two reasons, one of them structural. The structural one: `CartCheckoutScreen`
 * has a hard line budget (`docs/CODE_STRUCTURE.md`), and the honest way to add to
 * a screen that is at budget is to extract, not to raise the budget. The other is
 * that this is *copy*, and copy wants to be somewhere it can be read and changed
 * without scrolling through a 1,100-line checkout flow.
 *
 * ## Why the wording is precise
 *
 * "Prices have changed" would be technically true and practically useless. The
 * customer has three questions in order — *did it go up or down, by how much, and
 * is the number I am about to pay the real one* — and this answers all three in
 * one sentence, ending with the reassurance that matters: the total above is what
 * you pay. It never says "may", because the server has already decided.
 *
 * The colour follows the direction of the **net** movement. A basket where two
 * lines rose ₹5 and two fell ₹5 has netted out, and painting that red would teach
 * the customer to ignore the colour.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { STATUS_COLORS } from '@zaff-it/shared/tokens';
import { SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { driftNote, type PriceDrift } from './priceDrift';

export interface PriceDriftBannerProps {
  drift: PriceDrift | null;
  /** Formats paise the way the rest of the checkout does — single source. */
  formatPaise: (paise: number) => string;
}

/**
 * The sentence for a drift, extracted so it can be tested and reused.
 *
 * Returns `null` when there is nothing to say, which is how the caller decides to
 * render nothing at all rather than an empty row.
 */
export function priceDriftMessage(
  drift: PriceDrift | null,
  formatPaise: (paise: number) => string,
): string | null {
  if (!drift || !drift.hasChanges) return null;

  const net = drift.totalIncreasePaise - drift.totalDecreasePaise;

  if (net > 0) {
    return `Mandi rates moved: this basket is ${formatPaise(
      net,
    )} more than when you added it. The total above is what you pay.`;
  }
  if (net < 0) {
    return `Prices dropped: you are saving ${formatPaise(
      -net,
    )} versus when you added these. The total above is what you pay.`;
  }
  /*
   * Net zero but something changed — a rise and a fall that cancelled out, or an
   * item went out of stock. Saying "no change" would be a lie by omission, and
   * inventing a rupee figure would be a lie outright, so point at the lines.
   */
  return 'Some items changed — see the notes on each line. The total above is what you pay.';
}

export const PriceDriftBanner: React.FC<PriceDriftBannerProps> = ({ drift, formatPaise }) => {
  const message = priceDriftMessage(drift, formatPaise);
  if (message === null) return null;

  const net = (drift?.totalIncreasePaise ?? 0) - (drift?.totalDecreasePaise ?? 0);
  // Only a real rise is red. A fall is neutral: good news does not need alarm
  // colour, and a red "you saved ₹20" is the kind of thing that trains people to
  // stop reading.
  const isCostRise = net > 0;
  const tint = isCostRise ? STATUS_COLORS.errorTextLight : SURFACE_CREAM.textMuted;

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: isCostRise ? STATUS_COLORS.errorBgLight : SURFACE_CREAM.surface2,
          borderTopColor: SURFACE_CREAM.border,
        },
      ]}
      accessibilityRole="summary"
      accessibilityLabel={message}
    >
      <Ionicons
        name={isCostRise ? 'alert-circle-outline' : 'information-circle-outline'}
        size={16}
        color={tint}
      />
      <Text style={[styles.text, { color: tint }]}>{message}</Text>
    </View>
  );
};

export interface PriceDriftLineMetaProps {
  drift: PriceDrift | null;
  productId: string;
  /** The price the basket remembers, used when the server sent no line. */
  snapshotUnitPricePaise: number;
  unitLabel: string;
  formatPaise: (paise: number) => string;
  mutedColor: string;
}

/**
 * The two lines under a basket item's name: the price, and what moved about it.
 *
 * Lives here rather than inline in the checkout screen for the same reason as the
 * banner — a screen at its line budget extracts, and both pieces of drift UI want
 * to be read together. The price rendered is the **live** one whenever we have it,
 * which is the fix: the line and the total now agree, and the note underneath says
 * why they do not agree with what the customer remembered.
 */
export const PriceDriftLineMeta: React.FC<PriceDriftLineMetaProps> = ({
  drift,
  productId,
  snapshotUnitPricePaise,
  unitLabel,
  formatPaise,
  mutedColor,
}) => {
  const line = drift?.lines.find((l) => l.productId === productId);
  const unitPrice = line?.displayUnitPricePaise ?? snapshotUnitPricePaise;
  const note = line ? driftNote(line, formatPaise) : null;
  const rose = line !== undefined && line.deltaPaise > 0;

  return (
    <>
      <Text style={[styles.lineMeta, { color: mutedColor }]}>
        {unitLabel} • {formatPaise(unitPrice)}
      </Text>
      {note ? (
        <Text
          style={[styles.lineMeta, { color: rose ? STATUS_COLORS.errorTextLight : mutedColor }]}
        >
          {note}
        </Text>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  /*
   * Borderless except the top hairline that separates it from the scroll body —
   * it explains a number, it is not an alarm. Padding matches the sticky bar so
   * the two read as one block.
   */
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  text: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: 17,
  },
  /** Matches the checkout's existing itemMeta so the two lines stay aligned. */
  lineMeta: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    marginTop: 2,
  },
});
