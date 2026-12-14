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
import { RADII } from '@zaff-it/shared/tokens';

export const GRID_GAP = 8;
const COLUMNS = 4;

/** Fallback only — the grid itself is fluid. See the note above. */
export const CARD_WIDTH = Dimensions.get('window').width / COLUMNS;

/**
 * Card width for a measured row.
 *
 * Subtracts the gaps *before* dividing — the mistake that made the percentage
 * version wrap to three columns.
 */
export const cardWidthFor = (rowWidth: number): number =>
  rowWidth > 0 ? (rowWidth - GRID_GAP * (COLUMNS - 1)) / COLUMNS : CARD_WIDTH;

export const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },

  /* ── card ─────────────────────────────────────────────────────────────── */
  card: {
    flexGrow: 0,
    flexShrink: 0,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  cardImageWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  pastelDisc: {
    position: 'absolute',
    borderRadius: RADII.full,
  },
  cardImage: {
    width: '88%',
    height: '88%',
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
  soonBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /*
   * 8/10.5 inside a 16pt pill, not 7.5/9 inside 14: the pill also has to hold
   * Devanagari (जल्द, जल्दी), whose halant sits below the baseline and clipped at
   * the smaller box.
   */
  soonBadgeText: {
    fontSize: 8,
    lineHeight: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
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
    minHeight: 44,
  },
  cardFooterCompact: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    paddingBottom: 6,
    paddingTop: 4,
    minHeight: 40,
  },

  cardDiscOnArt: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    width: 18,
    height: 18,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardDiscOnArtMd: {
    width: 21,
    height: 21,
    borderRadius: 12.5,
  },

  /*
   * The label gets `flex: 1` and the chevron is fixed at 9pt: before this, the
   * chevron took its natural share of a ~91pt row, the disc took 22pt, and the
   * label was left with about eight characters — "Fresh Frui…", "Kitchen &".
   * Text is the thing that must survive; the chevron is the part that can give way.
   */
  cardTitle: {
    flex: 1,
    fontSize: 8.8,
    lineHeight: 10.5,
    fontWeight: '700',
  },
  cardTitleSm: {
    flex: 0,
    fontSize: 8.5,
    lineHeight: 10,
    fontWeight: '700',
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
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestLabel: {
    fontSize: 9.5,
    fontWeight: '900',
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
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});
