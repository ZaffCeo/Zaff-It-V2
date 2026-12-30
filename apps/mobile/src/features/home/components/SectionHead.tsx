/**
 * The one heading every row on Home uses.
 *
 * ## Why this exists
 *
 * Home had six of them. Buy Again drew a bare 15 dp gold glyph next to a 17/800
 * title; Morning Essentials drew a 17 dp sun and a promise chip; the deals block
 * drew a 30 dp amber disc over a 16/800 title with an 11.5 subtitle; Zaff Fresh
 * drew a 16 dp glyph, a title and a full-width subtitle *below* the row; the
 * category tiers drew a 15 dp glyph in a tier-coloured disc; the mid-feed strip
 * drew no glyph at all. Five icon sizes, four title sizes, two subtitle
 * positions, three disc colours — and only three of the six were marked
 * `accessibilityRole="header"`, so a screen-reader user could jump between three
 * sections out of six.
 *
 * None of that was a mistake anyone made once. It is what six features look like
 * when each one is written a month apart, and it is the single cheapest thing to
 * fix: one component, one disc, one type ramp, one gap above, one heading role.
 *
 * ## The numbers
 *
 * - disc 24 dp — a *sign*, not a button. At 28 with a 15 dp glyph it competed
 *   with the add control on the card below it, which is the only round gold
 *   thing on the page that should catch the eye;
 * - title `TYPOGRAPHY.headlineMd` (20/26, display, −0.2) — a section name is a
 *   heading in a page hierarchy, not a label on a widget. At 17/800 the six heads
 *   on Home sat at the same weight as the product names under them, so the page
 *   had no second level between the header and thirty cards;
 * - subtitle 13/600, indented under the title rather than spanning the row, so it
 *   reads as belonging to the heading instead of to the cards;
 * - gap above `RHYTHM.sectionGap` (24) and below `RHYTHM.insideSection` (12) —
 *   the spec's rule that sections sit further apart than the rows inside them.
 *   Before this, sections used `SPACING.lg` (16) and `SPACING.sectionGap` (20)
 *   interchangeably, so the page had no vertical rhythm at all.
 *
 * ## The tint
 *
 * One brand tint (`brandAlpha(0.10)`) for every head by default. The per-section
 * colours (amber, green, peach, grey) were the reason the page read as a set of
 * unrelated widgets; a heading is structure, not state, so it gets no semantic
 * colour. A caller that genuinely needs another tint — the Kwick/Same-Day tiers
 * already own an accent — passes `accent` explicitly.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, RADII, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { RHYTHM, brandAlpha } from '@zaff-it/shared/premium';

const DISC_SIZE = 24;

export interface SectionHeadProps {
  title: string;
  /** The promise the row is making, if it has one. One line, never a paragraph. */
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Right-hand slot: a promise chip, a count, or a See-all control. */
  trailing?: React.ReactNode;
  /** Disc colours, for the tiers that own an accent. Defaults to the brand tint. */
  accent?: { disc: string; ink: string };
  /**
   * Space above the head. Defaults to `RHYTHM.sectionGap`; a row inside a card
   * passes less because the card already separates it.
   */
  topGap?: number;
  /**
   * Horizontal inset, **on top of the parent's own padding**. Defaults to 0: the
   * screen or feed that renders the head owns the page gutter, and the head aligns
   * with the rows beneath it.
   *
   * It used to default to `SPACING.screenPadding` (16), which double-padded every
   * head on Home — the feed container already applies the gutter, so "Shop By
   * Category" began at x=32 while its own category tiles began at x=16, and
   * "Explore All" stopped 32 dp short of the right edge. Measured in the committed
   * export at 385 dp (Chromium): head 32, tiles 16. A head that is inset from the
   * rows it labels reads as a different column, which is the opposite of what a
   * heading is for.
   */
  padHorizontal?: number;
  /**
   * Colour source — the head owns no palette of its own. Only the two text roles
   * it actually paints, so a caller with a narrower surface object still fits.
   */
  surface: { textPrimary: string; textMuted: string };
}

export const SectionHead: React.FC<SectionHeadProps> = ({
  title,
  subtitle,
  icon,
  trailing,
  accent,
  topGap = RHYTHM.sectionGap,
  padHorizontal = 0,
  surface,
}) => (
  <View style={[styles.wrap, { marginTop: topGap, paddingHorizontal: padHorizontal }]}>
    <View style={styles.row}>
      {/*
       * Disc and title are one unit. As siblings of the trailing control they could
       * split across the wrap — the round-140 screenshot of "Steal Deals — Under ₹99
       * Store" showed the disc alone on the first line and the title on the second.
       */}
      <View style={styles.lead}>
        {icon ? (
          <View style={[styles.disc, { backgroundColor: accent?.disc ?? brandAlpha(0.1) }]}>
            <Ionicons name={icon} size={13} color={accent?.ink ?? BRAND_COLORS.goldInkDeep} />
          </View>
        ) : null}
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          style={[styles.title, { color: surface.textPrimary }]}
        >
          {title}
        </Text>
      </View>

      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>

    {subtitle ? (
      <Text
        numberOfLines={2}
        style={[
          styles.subtitle,
          icon ? styles.subtitleIndented : null,
          { color: surface.textMuted },
        ]}
      >
        {subtitle}
      </Text>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  wrap: { marginBottom: RHYTHM.insideSection },
  /*
   * Wrap, don't squeeze.
   *
   * The title and a promise chip ("30 Min · till 11 am") are both things the
   * customer must be able to read in full, and on a 360dp phone they do not fit on
   * one line in Hindi. The chip drops to its own line instead of truncating the
   * section's name — the first screenshot of this component read "Morning E…".
   */
  /*
   * `space-between`, not a growing title.
   *
   * Without it the trailing control sat flush against the title — "Shop By Category
   * See all" read as one sentence. With it, a two-item line pushes the control to the
   * right, and a line holding only one item (the wrapped chip, the title alone) stays
   * at the start, which is where it belongs.
   */
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  lead: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1, minWidth: 0 },
  /*
   * Two lines, not one.
   *
   * A section name is not a label — "Steal Deals — Under ₹99 Store" is 29 characters
   * and at 17/800 it does not fit one line on a 360dp phone. Ellipsising it would hide
   * the offer, so the name wraps instead; a title that needs three lines is a copy
   * problem, not a layout one.
   */
  title: {
    ...TYPOGRAPHY.headlineMd,
    letterSpacing: -0.2,
    flexShrink: 1,
    minWidth: 0,
  },
  disc: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    /* Soft-UI disc: the section sign sits on the page like a pressed button,
     * matching the glass/soft material used across the new home design. */
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  /*
   * The promise line, full width under the row.
   *
   * It used to live inside the title column, where "Fresh From Mandi, daily
   * Delivery." was cut to "Fresh From Mandi, d…" by the See-all control beside it.
   * A sentence is not a label: it gets the width and two lines.
   */
  subtitle: { fontSize: 13, lineHeight: 17, fontWeight: '600', marginTop: 2 },
  subtitleIndented: { marginLeft: DISC_SIZE + 10 },
  trailing: { flexShrink: 0 },
});

export default SectionHead;
