/**
 * Ask Zaffy v2 — palette and metrics, one file.
 *
 * ## Where the look comes from
 *
 * The same visual language as the smart search bar: an aurora rim (lavender → cyan
 * → rose) over a deep surface, with the assistant's own gold as the only action
 * colour. The two sit on the same screen — the capsule at the top, this card
 * halfway down the feed — so they have to read as one system rather than as two
 * designers. Sharing the three aurora stops is what does that.
 *
 * ## Why the card is dark and not a pale tint
 *
 * It is the only block in the feed that is not selling anything. A pale card at
 * that point in the scroll reads as another product shelf; a dark one with light on
 * it reads as a break, which is exactly what "ask me what you need" is. The dark
 * also makes the gold CTA the brightest thing between two white rows.
 */
import { BRAND_COLORS } from '@zaff-it/shared/tokens';

/** The card's body: the same charcoal as the dock and the sticky cart pill. */
export const ZAFFY_CARD = '#121416';
/** One step up from the body, for the chips' wells. */
export const ZAFFY_WELL = 'rgba(255,255,255,0.09)';
/** The far edge, where the warm wash lands — espresso, not violet. */
export const ZAFFY_CARD_EDGE = '#2A1F10';

/**
 * The rim: champagne → gold → rose-gold.
 *
 * The same three stops as the search capsule (`features/search/searchTheme`).
 * Written out here rather than imported because one feature may not reach into
 * another's palette — but the two must stay identical, and both files say so: a rim
 * that is gold in one place and lavender in another is exactly how a "one theme"
 * pass quietly un-does itself.
 */
export const ZAFFY_AURORA = ['#F2D9A6', '#E7B84B', '#EFA98B'] as const;
/** The glow pools behind the mascot: gold and amber. */
export const ZAFFY_GOLD = '#C9962B';
export const ZAFFY_AMBER = '#FFD98A';

/** Type on the card. */
export const ZAFFY_INK = '#FFFFFF';
export const ZAFFY_INK_MUTED = 'rgba(255,255,255,0.68)';
/** The eyebrow: the rim's own gold, so the label ties to it. */
export const ZAFFY_EYEBROW = '#E7B84B';

/** The action. The app's gold, unchanged — it is the one button on the card. */
export const ZAFFY_ACTION = BRAND_COLORS.goldenYellow;

export const ZAFFY_RADIUS = 24;
/** The mascot disc. 84dp is where the art's shading still reads at arm's length. */
export const ZAFFY_MASCOT_SIZE = 84;
/** Horizontal margin, matching the feed's own screen padding. */
export const ZAFFY_MARGIN = 16;

export const ZAFFY_TYPE = {
  eyebrow: { fontSize: 10, fontWeight: '800' as const, letterSpacing: 0.7 },
  title: { fontSize: 17, fontWeight: '800' as const, letterSpacing: -0.2 },
  subtitle: { fontSize: 11.5, fontWeight: '500' as const },
  cta: { fontSize: 12, fontWeight: '800' as const, letterSpacing: 0.2 },
  chip: { fontSize: 10.5, fontWeight: '700' as const },
} as const;
