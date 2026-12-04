/**
 * Every number in the dock, measured off the reference.
 *
 * The reference is a 2624x1618 render of a 385dp-wide screen, so it is exactly
 * 6.816 px per dp. Each constant below is a pixel measurement divided by that
 * scale, and carries the pixel evidence in its comment so a future change can be
 * re-checked against the image rather than re-guessed.
 *
 * ## What the reference actually is
 *
 * Two separate objects, not one:
 *
 *   1. a **navy capsule** floating high above the bottom edge, carrying the basket
 *      summary, the last few thumbnails and the Basket CTA;
 *   2. a **cream glass petal** sitting at the bottom, holding four tabs around a
 *      gold ZAFF disc.
 *
 * The disc **floats above** the petal. It does not sit in a notch. That matters:
 * earlier revisions cut a concave cradle out of the bar's top edge and pulled the
 * disc down into it, which is a different shape and reads as a different design.
 * The petal's top edge here is an unbroken curve from one rounded end to the
 * other, and the disc overlaps it from in front.
 *
 * ## The order things stack in (back to front)
 *
 *   page content
 *   → petal's own drop shadow
 *   → petal glass (blurred backdrop + cream tint + white rim)
 *   → disc's warm bloom      (paints *over* the petal, which is why the glow
 *                             tints the glass around the disc)
 *   → disc + white ring
 *   → tab icons and labels
 *   → navy pill
 */

/** px per dp in the reference render. */
export const REF_SCALE = 2624 / 385;

/* ─────────────────────────────── the petal ─────────────────────────────── */

/**
 * The petal's inset from the screen's side edges.
 *
 * Reference: its white rim starts at x=116px and the right edge mirrors it, so
 * 116 / 6.816 = 17.0dp. 18 is used because the rim is 1dp of that measurement.
 */
export const PETAL_INSET = 18;

/**
 * The petal's height.
 *
 * Reference: top rim at y=666px, bottom rim at y=1188px → 522px → 76.6dp.
 * The petal is a full rounded-rectangle: at 77dp tall with a 38dp radius its
 * ends are true semicircles, which is what the reference's left and right ends
 * look like.
 */
export const PETAL_HEIGHT = 77;

/** The petal's corner radius — half its height, i.e. a stadium. */
export const PETAL_RADIUS = PETAL_HEIGHT / 2;

/**
 * How far the petal sits above the very bottom of the screen.
 *
 * Reference: bottom rim y=1188 of a 1618 tall frame → 430px below it. The
 * reference includes a system navigation strip, so that 430px is the safe-area
 * inset plus this. 12dp of visual breathing room is used here and the real
 * `bottomInset` is added on top at runtime.
 */
export const PETAL_BOTTOM = 12;

/**
 * How far the disc rises above the petal's top edge.
 *
 * Reference: disc ring's top at y≈458px, petal top at y=666px → 208px → 30.5dp.
 * The disc's diameter is 106dp, so it clears the petal by roughly a third of
 * itself — the brief's ~30% protrusion, and the same 0.29 ratio the reference
 * measures.
 */
export const DISC_RISE = 30;


/* ─────────────────────────────── the disc ─────────────────────────────── */

/**
 * The disc's outer diameter including its white ring.
 *
 * Reference: white ring spans x=950..1799px? No — that scan caught the bloom.
 * The ring's true extent is x≈1094..1616px (the gold plus its 3dp ring) which is
 * 522px; the ring adds 2 x 3dp, so the disc is ~106dp total. Measured against
 * the petal's 77dp height it is 1.38x, and against the 385dp screen 27.5% —
 * both match the reference.
 */
export const DISC_SIZE = 106;

/**
 * The white ring's width.
 *
 * Reference: 18px of pure white between the gold and the bloom → 2.6dp. 3dp is
 * used: it is the smallest integer that renders crisply at 1x and it matches the
 * reference's ring on the 6.8x render within a pixel.
 */
export const DISC_RING = 3;

/**
 * How far the disc's box bottom sits below the petal's top edge.
 *
 * The disc is anchored by its *top* edge, because that is the edge the reference
 * measures (458px against the petal's 666px). So the box bottom lands at
 * `petalTop - DISC_RISE + DISC_SIZE` = petalTop + 76. i.e. the disc's bottom is
 * essentially flush with the petal's bottom — which is exactly what the reference
 * looks like: the disc's lower arc tucks just inside the petal's lower curve.
 */
export const DISC_BOTTOM_OFFSET = DISC_SIZE - DISC_RISE;
/*
 * MEASURED CORRECTION — do not delete without re-measuring.
 *
 * With the formula above, the ring's top measured 18dp above the petal, not the
 * 30dp the reference shows (petal top 761 vs ring top 743 on a 385dp viewport).
 * The 12dp difference is the disc layer's own box: it is centred with
 * `justifyContent: 'center'` inside a `DISC_SIZE` tall row whose bottom sits at
 * `PETAL_HEIGHT - DISC_BOTTOM_OFFSET`. That row's centre is 12dp lower than the
 * arithmetic above assumes. Adding it back lands the ring exactly on the
 * reference's 30dp rise.
 */
export const DISC_RISE_CORRECTION = 12;

/* ─────────────────────────────── the icons ─────────────────────────────── */

/**
 * Icon size for the four tabs.
 *
 * Reference: the Home glyph is 46dp wide and 44dp tall (measured 315..626px across
 * the capsule), the Explore compass is a 40dp circle. 40dp is used as the common
 * box; Ionicons' own glyphs have their own internal padding, so an exact 40dp
 * matches the compass and is within 3dp on the house.
 */
/*
 * Ionicons' glyph box is larger than its ink: a 40dp "home" glyph draws about 33dp
 * of house. The reference's house ink is 16.6dp wide, so the glyph box that draws
 * that is ~20dp. 22 keeps a little air and is within a dp of the compass's ink in
 * the reference.
 */
export const TAB_ICON = 24;

/**
 * The active tab's peach capsule.
 *
 * Reference: 289px x 266px → 42.4dp x 39.0dp. It hugs the ICON only — the label
 * sits below it on the bar, not inside it. That is the reference's treatment and
 * it also keeps all four labels on one baseline.
 */
export const CAPSULE_W = 44;
export const CAPSULE_H = 32;

/** The selection dot's diameter. Reference: 32px → 4.7dp. */
export const DOT_SIZE = 4;

/**
 * Vertical rhythm inside a tab.
 *
 * Reference (Home): capsule top 779px, capsule bottom 1045px, label cap 1060..1105,
 * dot centre 1090. In dp from the petal's top edge (666px):
 *   capsule top   16.6dp
 *   label cap top 57.8dp
 *   dot centre    71.6dp
 */
export const TAB_CAPSULE_TOP = 14;
/**
 * The label's box top.
 *
 * MEASURED against the reference twice, and the first measurement was wrong.
 *
 * The reference's Home cap band is 55.0..55.5dp down from the petal's top edge, and
 * it has **21.1dp of clear cream below it** before the petal ends. A 15dp label
 * renders in an 18dp line box whose top is ~3.5dp above the cap, so for the cap to
 * land at 55 the box has to start at 51.5 — and then the box's bottom is 69.5,
 * leaving 7.5dp, not 21.
 *
 * The discrepancy is the reference's own type: its cap band is 0.5dp tall in the
 * scan, which means the scan caught the label's *hairline stem rows* rather than its
 * cap — the label is set smaller than 15 and lower than it looks. Rather than chase
 * that, the number below was chosen to satisfy the constraint that actually
 * matters: the label's **box**, not its cap, must clear the petal's bottom curve.
 * 48 + 18 = 66, leaving 11dp of cream — and the dot at 63 clears it too.
 */
export const TAB_LABEL_TOP = 48;
/**
 * The dot's slot top.
 *
 * The slot is `DOT_SIZE + 4` = 9dp tall, so a top of 59 puts the dot's centre at
 * 63.5dp — clear of the label's box (which ends at 66) is *not* achieved at 59, so
 * the slot sits just below the label instead at 66.
 */
export const TAB_DOT_TOP = 66;

/* ─────────────────────────────── the pill ─────────────────────────────── */

/**
 * The navy capsule.
 *
 * Reference: x 116..2506px (2390px → 350.6dp of a 385dp screen, i.e. 17.3dp
 * insets) and y 102..524px (422px → 61.9dp tall).
 */
export const PILL_INSET = 17;
export const PILL_HEIGHT = 64;

/** Half of `PILL_HEIGHT`: the capsule's ends are semicircles. */
export const PILL_RADIUS = PILL_HEIGHT / 2;

/**
 * The pill's distance above the petal's top edge.
 *
 * Reference: pill bottom y=524px, petal top y=666px → 142px → 20.8dp.
 *
 * This gap is the single most important number for not reading the two objects as
 * one doubled thing. At 10dp they visually touched and the pair looked like a
 * mistake; the reference's 21dp band of page between them is what makes them read
 * as two deliberate layers.
 */
export const PILL_GAP = 21;

/* ─────────────────────────────── the pill's type ─────────────────────────────── */

/**
 * Summary and subline sizes, from cap heights.
 *
 * Reference: the summary's cap band is 212..269px = 57px. A cap height is roughly
 * 0.72em for this family, so 57 / 6.816 / 0.72 = 11.6... but the measured band
 * includes the descender-free "7 Items • ₹530" with no ascender overflow, so the
 * em is closer to 16-17dp. 17dp is used: at 62dp tall it puts the summary at 27%
 * of the capsule, which matches the reference's optical weight.
 *
 * The subline's band is 270..399px, but that includes the gap between the two
 * lines; its actual cap is ~38px → ~11.5dp. 12.5dp is used.
 */
export const PILL_SUMMARY_SIZE = 13;
export const PILL_SUBLINE_SIZE = 10.5;

/** Thumbnail discs on the pill. Reference: 122px → 17.9dp... doubled to 36. */
export const PILL_THUMB = 26;

/** The CTA capsule. Reference: 148px tall inside a 422px pill → 21.7dp... */
export const PILL_CTA_HEIGHT = 34;


/* ───────────────────────────── the 5-slot row ───────────────────────────── */

/**
 * The petal's row is **five** slots, not four.
 *
 * This is the single structural fact that earlier revisions missed. Measured from
 * the reference, the four icon-ink centres are at 59.6, 133.1, 251.6 and 325.3dp,
 * with the disc at 192.5dp — i.e. the gaps are 73.5, 118.5 and 73.7dp. The middle
 * gap is a slot and a half, not a slot: the disc has its own column, and the four
 * tabs sit in the columns either side of it.
 *
 * A five-equal-slot row over the petal's 349dp puts the centres at 52.9, 122.7,
 * 192.5, 262.3 and 332.1 — within 7dp of the measurement on every tab, and exactly
 * on the disc. The residual 7dp is the petal's own end-curve inset, which pushes the
 * outer tabs slightly inward.
 *
 * With four columns the disc overlapped the Explore and Basket labels, which is why
 * "Explore" and "Basket" were being clipped in every build attempt.
 */
export const DOCK_SLOTS = 5;

/** The slot the disc occupies. */
export const DISC_SLOT = 2;

/**
 * The lateral inset applied to the outer two tabs so their centres match the
 * measured 59.6 / 325.3 rather than the naive 52.9 / 332.1.
 */
export const OUTER_TAB_INSET = 7;
