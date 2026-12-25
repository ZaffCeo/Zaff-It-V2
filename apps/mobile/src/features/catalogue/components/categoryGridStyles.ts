/**
 * CategoryGrid styles — one grid, two densities.
 *
 * ── WHY THE CARD WIDTH IS MEASURED, NOT COMPUTED FROM THE SCREEN ───────────
 * Two earlier versions were wrong in ways worth recording, because both looked
 * right in code review:
 *
 *   1. `Dimensions.get('window').width / 4`. On the web export `Dimensions`
 *      returns the *viewport*, so cards were ~180pt inside a 414pt column: the
 *      row wrapped to three and every label clipped ("Fresh Fruits ...").
 *   2. `flexBasis: '25%'` with `gap: 8`. Percentages and gaps are counted against
 *      different things — 4x25% already fills the row, so the three 8pt gaps push
 *      the fourth card onto the next line. Wraps to three again.
 *
 * The honest fix is to ask the container how wide it is (`onLayout`) and divide
 * that. It is the only number that is actually true for the place the grid is
 * rendered, whether that is a phone, a tablet, an A/B shelf or a browser window.
 * `CARD_WIDTH` is a last-resort fallback for the single frame before the first
 * layout pass.
 */
import { Dimensions, StyleSheet } from 'react-native';
import { RADII, SPACING } from '@zaff-it/shared/tokens';

import { GRID_GAP, cardWidthFor, columnsFor, rowCardWidthFor } from '../gridMath';

export { GRID_GAP, cardWidthFor, columnsFor, rowCardWidthFor };

/** Fallback only — the grid itself is fluid. See the note above. */
export const CARD_WIDTH = Dimensions.get('window').width / 4;

export const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  rowOuterBleed: {
    marginHorizontal: -SPACING.screenPadding,
  },
  rowContent: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: GRID_GAP,
  },
  rowContentBleed: {
    paddingHorizontal: SPACING.screenPadding,
  },

  /* ── card ─────────────────────────────────────────────────────────────── */
  /*
   * The card is a white tile with a hairline edge. It used to carry a 16pt radius,
   * a 1pt border *and* a soft shadow — three ways of saying "card" on a cream page,
   * which reads as a stack of floating stickers instead of a shelf. One edge, one
   * radius, no shadow: the photograph does the distinguishing.
   */
  card: {
    flexGrow: 0,
    flexShrink: 0,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  cardImageWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },

  /*
   * "Not in the catalogue yet". On the artwork, not in the label row: at
   * four-across the label has five characters of slack and cannot take a third
   * glyph (that is what clipped "Kitchen & Cookware" in review).
   *
   * It was a 15pt grey disc with an 8pt clock in it, which at 390dp measured as a
   * smudge — the ten tiles it marks (pharmacy, beauty, all of Same Day) read as
   * *broken* rather than as *coming*, and the founder read the whole tier as
   * hidden. A word is legible where a glyph is not, and the word carries the gold
   * the brand uses for its own promises.
   */
  /*
   * The pill was 16pt tall with 8pt/800 text and 0.4 tracking — and on a 390pt phone
   * it clipped the last letter of "Soon" into "Soom", which is not a word in any of
   * the four languages this app ships. `minWidth` plus a taller box is the fix; the
   * pill is a label, and a label that cannot hold its own word is a rendering bug
   * wearing a design's clothes.
   *
   * Round 132 raised the floor to 11pt app-wide, which this pill had been exempt from
   * at 9.5. Rather than keep an exception, the box grew with the text: 18 → 22pt tall
   * and 46 → 52pt wide, so the word still fits at 11 and the Devanagari halant still
   * has room below the baseline.
   */
  /*
   * 22pt tall is the Devanagari floor (see the pinned test) — what shrinks instead is
   * the inset, 6 → 4, and the width, 52 → 46. The badge sits on the artwork, and at
   * the old box it covered the product it was labelling: the bottle behind "Soon" was
   * the audit's clearest case of chrome hiding content.
   */
  soonBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 52,
    height: 22,
    borderRadius: RADII.full,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /*
   * 11/16 inside a 22pt pill, not 8/10.5 inside 16: the pill also has to hold
   * Devanagari (जल्द, जल्दी), whose halant sits below the baseline and clipped at
   * the smaller box. 11 is the app floor (premium.ts TYPE_FLOOR), so this is both the
   * smallest text we ship and the smallest this word can be.
   */
  soonBadgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
    textAlign: 'center',
  },

  /*
   * The category icon sits on the artwork, bottom-left. Inline it stole ~21pt of
   * a ~79pt label row, which is the difference between "Modest Wear" fitting and
   * not.
   */

  /**
   * Footer row: gold disc + label + chevron, as in the reference. It is a row, not
   * a column, so the label gets the full remaining width — that is what lets
   * "Snacks & Namkeen" sit on two lines instead of truncating to "Snacks & Na…".
   */
  /*
   * Footer is label-first. It used to hold the icon disc too, which on an 87pt card
   * left the label 55pt — "Fresh Fruits & Veg" needs ~68pt. The disc now overlays
   * the artwork instead (see cardDiscOnArt), so every point of the footer goes to
   * the words.
   */
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 5,
    paddingBottom: 8,
    paddingTop: 6,
    /* Three lines of 11.5/14.5 plus the padding — the same reservation the compact
     * footer makes, so a one-line name does not leave a hole and a three-line name
     * does not grow the card. */
    minHeight: 58,
  },
  cardFooterCompact: {
    flexDirection: 'column',
    alignItems: 'center',
    /* Top, not centre. Centred, a one-line name ("Dairy & Milk") sat lower than the
     * first line of a two-line one ("Fresh Fruits & / Veg"), so the row of labels
     * had three different baselines — the 2026-12-23 screenshot shows it plainly.
     * Reserved height plus top alignment keeps every first line on one line. */
    justifyContent: 'flex-start',
    paddingHorizontal: 6,
    paddingBottom: 8,
    paddingTop: 6,
    /* Three lines reserved whether the label needs one, two or three: equal card
     * heights are the difference between a grid and a jumble, and a 4-across row is
     * where that shows first. "Fresh / Fruits & / Veg" is the tallest label at this
     * width, so the box is measured on it. */
    minHeight: 48,
  },

  /*
   * `cardDiscOnArt` lived here: a gold disc with the category glyph, floating on the
   * bottom-left of the artwork. On a 90pt card it was a 18pt smudge over the product,
   * drawn in two different sizes across the two densities, and it competed with the
   * "Soon" pill for the same corner. Removed — the artwork is the illustration, and
   * the label is the label.
   */

  /*
   * The label gets `flex: 1` and the chevron is fixed at 9pt: before this, the
   * chevron took its natural share of a ~91pt row, the disc took 22pt, and the
   * label was left with about eight characters — "Fresh Frui…", "Kitchen &".
   * Text is the thing that must survive; the chevron is the part that can give way.
   */
  /*
   * 11.5pt/600, up from 8.8pt/700. The old size was a comment about fitting four
   * cards across, not a size a person reads; at 11.5 the label is legible on a phone
   * held at arm's length and still fits "Grocery & Atta" on one line.
   */
  cardTitle: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 14.5,
    fontWeight: '600',
  },
  /*
   * 10.5pt, not 11.5: a ~78pt label box fits "Fresh Fruits &" / "Vegetables" on two
   * lines at this size and needs three above it. The card reserves three lines for
   * every tile — so no name is ever ellipsised and no row is ragged — and the label
   * centres inside that reservation.
   */
  cardTitleSm: {
    flex: 0,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    textAlign: 'center',
  },

  /* ── Request-It: the one non-category door ────────────────────────────── */
  requestCard: {
    borderRadius: RADII.md,
    overflow: 'hidden',
  },
  requestGradient: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    minHeight: 96,
  },
  requestIconBox: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5,
    textAlign: 'center',
  },
  requestChip: {
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 3,
  },
  requestChipText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
