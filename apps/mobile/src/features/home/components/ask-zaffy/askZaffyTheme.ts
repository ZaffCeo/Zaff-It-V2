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

/** The card's body: cooler and deeper than the pill, so the two are distinct objects. */
export const ZAFFY_CARD = '#121416';
/** One step up from the body, for the chips' wells. */
export const ZAFFY_WELL = 'rgba(255,255,255,0.09)';
/** The far edge, where the violet wash lands. */
export const ZAFFY_CARD_EDGE = '#1B1533';

/** The aurora, shared with `features/search/searchTheme`. */
export const ZAFFY_AURORA = ['#C4B5FD', '#7DD3FC', '#FDA4AF'] as const;
/** The glow pools. */
export const ZAFFY_VIOLET = '#7C3AED';
export const ZAFFY_CYAN = '#22D3EE';

/** Type on the card. */
export const ZAFFY_INK = '#FFFFFF';
export const ZAFFY_INK_MUTED = 'rgba(255,255,255,0.68)';
/** The eyebrow: the aurora's own lavender, so the label ties to the rim. */
export const ZAFFY_EYEBROW = '#C4B5FD';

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
