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
export const ZAFFY_CARD = '#F7F5FE';
/** Mid stop: the mint wash the reference carries across the card's centre. */
export const ZAFFY_CARD_MID = '#EFFAF8';
/** Far stop: the cream the reference lands on. */
export const ZAFFY_CARD_EDGE = '#FDF8EF';

/** Hairline edge instead of a shadow: the card sits on cream, not on white. */
export const ZAFFY_EDGE = 'rgba(104, 94, 178, 0.16)';

/** The eyebrow pill. */
export const ZAFFY_EYEBROW = '#4B3FB2';
export const ZAFFY_EYEBROW_BG = '#EBE7FA';

/** Type on the card. */
export const ZAFFY_INK = '#15151C';
export const ZAFFY_INK_MUTED = '#4A4A57';

/** Intent chips: white wells with a lilac hairline, as drawn. */
export const ZAFFY_WELL = '#FFFFFF';
export const ZAFFY_WELL_EDGE = '#E2DEF4';
export const ZAFFY_CHIP_INK = '#33333D';

/** The card's shadow. Violet, not grey: grey under a lilac card reads as dirt. */
export const ZAFFY_SHADOW = '#4B3FB2';

/** The action. Sampled from the reference: #312DC0. */
export const ZAFFY_ACTION = '#312DC0';
export const ZAFFY_ACTION_INK = '#FFFFFF';

export const ZAFFY_RADIUS = 22;
/**
 * The mascot's column width. The reference gives him about a quarter of the card.
 *
 * 84, not 104, and the number came from the layout rather than the picture: at
 * 104 the copy column fell to ~192dp, which (a) pushed the second intent chip onto
 * its own row and (b) truncated the reference's subtitle at "build lists & …". At
 * 84 the column is ~246dp and both chips sit on one line with the full sentence
 * fitting in two. Measured on the exported build at 390dp, not estimated.
 */
export const ZAFFY_MASCOT_WIDTH = 88;
/** Horizontal margin, matching the feed's own screen padding. */
export const ZAFFY_MARGIN = 16;

export const ZAFFY_TYPE = {
  eyebrow: { fontSize: 11, fontWeight: '800' as const, letterSpacing: 0.6 },
  title: { fontSize: 19, fontWeight: '800' as const, letterSpacing: -0.3 },
  subtitle: { fontSize: 11, fontWeight: '500' as const },
  cta: { fontSize: 11.5, fontWeight: '800' as const, letterSpacing: 0.1 },
  chip: { fontSize: 11, fontWeight: '700' as const },
} as const;
