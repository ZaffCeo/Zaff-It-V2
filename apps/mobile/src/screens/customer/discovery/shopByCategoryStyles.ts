/**
 * Shop-by-category styles — one screen, one style module.
 *
 * Layout is the designed 4-across grid. The card is sized from the window, so
 * the maths below is the single place the grid is defined; the screen reads
 * `CARD_WIDTH` and never recomputes it.
 *
 * Colour does not appear here. Every value is applied inline from the token
 * engine or from `PASTEL` (see categoryTiles.ts), because a StyleSheet with a
 * baked hex is exactly how a second palette starts.
 */
import { Dimensions, StyleSheet } from 'react-native';
import { RADII, SPACING } from '@zaff-it/shared/tokens';

export const HORIZONTAL_PADDING = SPACING.md;
const GRID_GAP = 8;
const COLUMNS = 4;

const { width: SCREEN_WIDTH } = Dimensions.get('window');

/** One card's width. Exported so the screen never re-derives the grid. */
export const CARD_WIDTH =
  (SCREEN_WIDTH - HORIZONTAL_PADDING * 2 - GRID_GAP * (COLUMNS - 1)) / COLUMNS;

export const styles = StyleSheet.create({
  safe: { flex: 1 },

  scrollContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: SPACING.sm,
  },

  /* ── header ───────────────────────────────────────────────────────────── */
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  titleWrap: { flex: 1 },
  headerTitle: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerTitleAccent: { fontWeight: '800' },
  headerSubtitle: {
    fontSize: 11.5,
    marginTop: 1,
  },

  /* ── tier section ─────────────────────────────────────────────────────── */
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  tierPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  tierPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },

  /* ── card ─────────────────────────────────────────────────────────────── */
  card: {
    width: CARD_WIDTH,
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
    height: CARD_WIDTH * 0.86,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  pastelDisc: {
    position: 'absolute',
    width: CARD_WIDTH * 0.68,
    height: CARD_WIDTH * 0.68,
    borderRadius: RADII.full,
  },
  cardImage: {
    width: '88%',
    height: '88%',
  },
  /*
   * "Not in the catalogue yet" marker. It belongs on the artwork, not in the
   * label row — the label row is five characters of slack wider than the longest
   * category name and cannot afford a third glyph (that is what clipped
   * "Kitchen & Cookware" in review).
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
   * Row is icon + title. The trailing chevron was dropped: at four-across a card
   * is ~85pt wide, and 18pt disc + two 11pt chevrons + gaps left the title ~30pt
   * — "Kitchen & Cookware" ellipsised to "Kitchen &". The disc and the
   * "not live yet" clock are the signals; a third glyph that only says
   * "tappable" (which a card already is) was costing the label.
   */
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingBottom: 8,
    paddingTop: 2,
    gap: 4,
  },
  /*
   * The category icon sits ON the artwork, bottom-left, not in the label row.
   * Four cards across a 412pt screen leave the label ~58pt with the disc inline,
   * and the longest real names ("Fresh Fruits", "Modest Wear") need ~62. Moving
   * the disc to the poster gives the label the full row and keeps the design's
   * 9.5pt type intact instead of shrinking it to fit.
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
  cardTitle: {
    flex: 1,
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: '700',
  },

  /* ── honest empty state for a tile with no catalogue stock yet ────────── */
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.md,
    paddingHorizontal: 2,
  },
  noteText: {
    fontSize: 11,
    lineHeight: 15,
    flex: 1,
  },
});
