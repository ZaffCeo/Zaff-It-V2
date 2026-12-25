/**
 * Ask Zaffy — palette and metrics, one file.
 *
 * ## Where the look comes from
 *
 * The founder's own multi-language banner reference (four variations, one card):
 * a pale lavender-to-mint-to-cream wash, an "AI ASSISTANT" pill in lavender, a
 * near-black headline, white outlined intent chips, and one **indigo** action —
 * `#312DC0`, sampled from the reference rather than guessed, so the button is the
 * same blue the design was drawn with.
 *
 * ## Why the card is pale now, when it used to be charcoal
 *
 * The previous card was deliberately dark: it was the only block in the feed not
 * selling anything, and dark made it read as a break. The founder's reference
 * makes the opposite argument and wins — this is the assistant *speaking*, so the
 * card is lit rather than shaded, the mascot stands on it at full colour instead
 * of glowing out of a dark pool, and the indigo CTA is the only saturated thing on
 * a pastel field.
 *
 * The gold stayed for the brand's own surfaces (header, tiers, cart pill); it is
 * no longer the card's action colour, because two golds on one screen competing
 * with an indigo button reads as three brands.
 */
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';

export const ZAFFY_CARD = '#FFF9EA';
/** Mid stop: soft golden honey wash. */
export const ZAFFY_CARD_MID = '#FDF2D6';
/** Far stop: warm gold cream edge. */
export const ZAFFY_CARD_EDGE = '#FBE8BD';

/** Subtle amber hairline edge on the warm card. */
export const ZAFFY_EDGE = '#EFE0B9';

/** Eyebrow pill. */
export const ZAFFY_EYEBROW = '#603D00';
export const ZAFFY_EYEBROW_BG = '#FCE8BA';

/** Type on the card. */
export const ZAFFY_INK = WARM.ink;
export const ZAFFY_INK_MUTED = WARM.muted;

/** Intent chips: crisp white pills with hairline. */
export const ZAFFY_WELL = WARM.surface;
export const ZAFFY_WELL_EDGE = WARM.sandBorder;
export const ZAFFY_CHIP_INK = WARM.ink;

/** Subtle warm amber shadow + static waveform bars color. */
export const ZAFFY_SHADOW = BRAND_COLORS.goldenYellow;

/** Obsidian primary action with warm gold ink. */
export const ZAFFY_ACTION = WARM.cta;
export const ZAFFY_ACTION_INK = BRAND_COLORS.goldenYellow;

export const ZAFFY_RADIUS = 20;
export const ZAFFY_MASCOT_WIDTH = 90;
/** Horizontal margin, matching the feed's own screen padding. */
export const ZAFFY_MARGIN = 16;

export const ZAFFY_TYPE = {
  eyebrow: { fontSize: 11, fontWeight: '800' as const, letterSpacing: 0.6 },
  title: { fontSize: 19, fontWeight: '800' as const, letterSpacing: -0.3 },
  subtitle: { fontSize: 11, fontWeight: '500' as const },
  cta: { fontSize: 11.5, fontWeight: '800' as const, letterSpacing: 0.1 },
  chip: { fontSize: 11, fontWeight: '700' as const },
} as const;
