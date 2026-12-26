/**
 * The basket pill's palette, metrics and type ramp — one file, no literals anywhere else.
 *
 * ## Why a theme module (and not constants in the component)
 *
 * The pill is now five small components (shell, thumbnails, summary, totals, CTA)
 * and a container. If each one carried its own greys, the "one object" reading
 * would come apart the first time somebody nudged a value in one of them: a
 * #121416 shell next to a #121418 totals row is invisible in isolation and
 * obvious on a phone. Everything the five pieces share is declared once here.
 *
 * ## What changed from the espresso version, and why
 *
 * The approved brief's capsule is *near-black* `#121416` with a a brand-gold CTA and a
 * height of 58–64dp. The earlier pill was espresso `#1C1917` at 48dp. The saddle
 * (the crescent cut around the ZAFF disc) and the crescent's gold rim survive —
 * they are what makes the pill and the dock one piece of furniture rather than two
 * floating slabs, and the brief says nothing about removing them. What changes is
 * the black (cooler, deeper, so the gold reads as the only warm thing on screen)
 * and the height, which buys the second text line its own room instead of borrowing
 * the disc's.
 *
 * The two new hexes are the brief's own specification, so they live here as
 * specification values next to the metrics they were approved with — and this file
 * carries a hex budget of exactly three, so a second palette cannot grow beside
 * this one.
 */
import { ACTIVE_BRAND } from '@zaff-it/shared/tokens';
import { SADDLE_HEIGHT } from '@/core/navigation/docks/saddleGeometry';
import {
  BADGE_RED,
  FREE_GREEN,
  GOLD_RIM_STOPS,
  INK_ON_DARK,
  PEARL_RING,
} from '@/core/navigation/docks/dockTheme';

/* ─────────────────────────────── palette ─────────────────────────────── */

/** The capsule body: v2.0 Obsidian #181A20. */
export const PILL_SHELL = '#181A20';
/**
 * Subtle top specular highlight on the #181A20 Obsidian capsule.
 */
export const PILL_SHELL_TOP = '#20232B';

/** The CTA's Amber Gold accent (#F5A623). */
export const PILL_ACCENT = ACTIVE_BRAND;

/** Ink on the Amber Gold CTA: Obsidian #181A20 (8.58:1 AAA contrast). */
export const PILL_ACCENT_INK = PILL_SHELL;

export const PILL_TEXT = INK_ON_DARK;
/** Secondary line: the count, the status ("checked just now", "offline"). */
export const PILL_TEXT_MUTED = 'rgba(255,255,255,0.64)';
/** The pearl hairline around each thumbnail, same material as the dock's ring. */
export const PILL_THUMB_RING = PEARL_RING;
/** The "+N" chip: one step lighter than a thumbnail well, so it reads as a chip. */
export const PILL_THUMB_CHIP = 'rgba(255,255,255,0.16)';
/** Nothing in the basket to buy: the quietest colour that is still readable. */
export const PILL_TEXT_DISABLED = 'rgba(255,255,255,0.44)';

/** Status inks. Three states, three colours — never a colour without a meaning. */
export const PILL_STATUS_INK = {
  /** Server-confirmed totals. */
  verified: FREE_GREEN,
  /** A quote is in flight, or the basket changed since the last one. */
  syncing: PILL_TEXT_MUTED,
  /** No connection: the total is cached, not confirmed. */
  offline: PILL_ACCENT,
  /** Something in the basket cannot be bought as it stands. */
  blocked: BADGE_RED,
} as const;

/** The rim, left → right, taken from the dock so the two rims are one metal. */
export const PILL_RIM_STOPS = GOLD_RIM_STOPS;

/* ─────────────────────────────── metrics ─────────────────────────────── */

/**
 * Capsule height.
 *
 * Re-exported from `saddleGeometry`, never typed twice: the notch is cut for a
 * height, so a pill that draws itself at one height over a path computed at
 * another has a seam under the disc. See `SADDLE_HEIGHT` for why it is 60.
 */
export const PILL_HEIGHT = SADDLE_HEIGHT;

/** Side padding. Enough that nothing sits on the cap's curve. */
export const PILL_PAD_X = 14;

/**
 * Thumbnail diameter.
 *
 * 30dp, up from the old 26: on a 60dp capsule a 26dp disc looks like a bullet
 * point. 30 still lets three discs plus the "+N" chip live beside a count and a
 * total at 360dp.
 */
export const PILL_THUMB = 30;

/**
 * Floor for the count column, in dp.
 *
 * Sized for "10 Items" at 13.5dp/800 with tabular figures (76dp measured in the
 * browser; the same string needed 68dp as "5 Items", and a 62dp floor clipped
 * it on a 360dp phone). The column is the one element in the capsule that may not shrink:
 * `flexShrink` alone let the row take 27dp from "5 Items" at 390dp and the pill
 * painted "5…". The status line under it is allowed to ellipsize instead — it is
 * a sentence, and its full text is in the accessibility label.
 */
export const PILL_COUNT_MIN_WIDTH = 76;

/** Overlap between stacked thumbnails, so the stack reads as one pile. */
export const PILL_THUMB_OVERLAP = 10;

/** Ring width on a thumbnail. */
export const PILL_THUMB_RING_WIDTH = 1.5;

/** CTA height. Leaves 8dp of shell above and below it inside the 60dp capsule. */
export const PILL_CTA_HEIGHT = 40;

/**
 * CTA horizontal padding.
 *
 * 12, down from 14: the capsule is 40dp tall, so 14dp of side padding made the
 * button optically wider than tall and it stopped reading as a token. 12 is also
 * 4dp of the ~40dp the pill needs to fit "₹202 · Basket →" on one line at 390dp.
 */
export const PILL_CTA_PAD_X = 12;

/** Padding inside the CTA's hit area, on top of the visible 40dp. */
export const PILL_CTA_HIT_SLOP = { top: 4, bottom: 4, left: 6, right: 6 } as const;

/* ───────────────────────────────── type ─────────────────────────────── */

export const PILL_TYPE = {
  /** "3 Items" — the count is the primary fact on the left. */
  count: { fontSize: 13.5, fontWeight: '800' as const, letterSpacing: 0.1 },
  /**
   * "Prices checked" / "Checking…" / "Saved offline".
   *
   * 9.5, not 10: the status line is the widest unconstrained string on the pill
   * (the count and the total both have known widths) and the difference between
   * fitting and "Checking pric…" at 390dp is under half a point per glyph. The
   * copy is also kept short for the same reason — see `pillCopy`.
   */
  status: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 0 },
  /** The money on the right. 14.5, not 16: the total is the widest thing on the
   *  pill and every half-point here is taken straight out of the item count. */
  total: { fontSize: 14.5, fontWeight: '800' as const, letterSpacing: -0.2 },
  /** "Basket". */
  cta: { fontSize: 12, fontWeight: '800' as const, letterSpacing: 0.1 },
  /** "1"/"2" on the overflow chip. */
  overflow: { fontSize: 11, fontWeight: '800' as const, letterSpacing: -0.2 },
} as const;
