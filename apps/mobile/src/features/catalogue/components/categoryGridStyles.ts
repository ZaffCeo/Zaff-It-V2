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
    borderRadius: 14,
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
   */
  soonBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /*
   * The category icon sits on the artwork, bottom-left. Inline it stole ~21pt of
   * a ~79pt label row, which is the difference between "Modest Wear" fitting and
   * not.
   */
  cardIconDisc: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },

  cardFooter: {
    paddingHorizontal: 5,
    paddingBottom: 8,
    paddingTop: 2,
    /* Two label lines, always — so one-line tiles don't sit taller than their
       neighbours and the artwork row reads as a row, not a stagger. */
    minHeight: 13 * 2 + 10,
    justifyContent: 'flex-start',
  },
  /** Compact: the label is one line and the card ends right after it. */
  cardFooterCompact: {
    paddingBottom: 6,
    paddingTop: 0,
  },
  cardTitle: {
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: '700',
  },
  /*
   * Two lines, not one. At four-across a card is ~91pt wide, and "Fresh Fruits &
   * Veg" does not fit on one line at any legible size — the single-line version
   * truncated four of the eight tiles to "Fresh Fruits ...". The reference design
   * breaks these labels over two lines for exactly this reason.
   */
  cardTitleCompact: {
    fontSize: 8.5,
    lineHeight: 10.5,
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
    borderRadius: 5,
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
