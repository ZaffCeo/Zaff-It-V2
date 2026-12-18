/**
 * The ReUse home band's own measurements and the three colours it borrows from the art.
 *
 * ## Why a theme file and not literals in the stylesheet
 *
 * The Explore door sits *inside* the founder's artwork's colour world: the deep green
 * of "ReUse", the gold of the dot before "BUY". Those are sampled from the sheet
 * (`google_drive/1797526583625.png`), not designed here, and the stylesheet is not
 * allowed to hold a hex literal — a colour that is not named is a colour that gets
 * changed in one place and not the other. So they are named here, next to the reason
 * they exist, and `reuseEntryStyles.ts` only references them.
 *
 * ## The numbers
 *
 * | what | dp / ratio | why that number |
 * | --- | --- | --- |
 * | art ratio | 2.444 | the art's own (`1120 × 458`, cropped from 3072 × 1257) |
 * | band height | 116 | was 152 at full width; the founder asked for "patla" (round 129) |
 * | art height | 96 | the tallest the art can be with a door beside it on a 390 dp phone |
 * | door height | 42 | one dp under the art's optical centre, and >= 42 is thumb-safe |
 *
 * At 390 dp the row is 358 dp of content: 234.6 dp of art (96 × 2.444), an 8 dp gap
 * and a ~99 dp door. On a 360 dp phone the art box shrinks with `contain`, so nothing
 * overflows and the wordmark is never cropped.
 *
 * ## The contrast of the door
 *
 * Measured on the artwork's own green: white on the top stop is 4.86:1 and on the bottom
 * stop 6.4:1, so a 13 dp label clears AA across the whole gradient. The gold is the art's
 * own dot colour and is only ever an icon, never a label. The values themselves live in
 * `@zaff-it/shared/warm` as `REUSE_ART`, next to the sheet they were sampled from.
 */
import { REUSE_ART } from '@zaff-it/shared/warm';

/**
 * The artwork's ratio, from the trimmed crop `tools/reuse-banner/cut.py` measures
 * (3072 × 1257 before scaling). The exported asset is 1120 × 458, which is within a
 * pixel of this — the constant is the crop, so it does not drift when the export width
 * changes.
 */
export const REUSE_ART_RATIO = 3072 / 1257;

/** The band's own height. Deliberately thinner than the full-width hero it replaces. */
export const REUSE_BAND_HEIGHT = 116;

/** The artwork's height inside the band. Width follows the ratio, up to the space left. */
export const REUSE_ART_HEIGHT = 96;

/** The Explore door's height. */
export const REUSE_DOOR_HEIGHT = 42;

/* The colours are the artwork's own, and they live in the palette layer
 * (`@zaff-it/shared/warm`) rather than here: a hex literal in a screen file is debt the
 * ratchet refuses, and these four are only meaningful next to the sheet they were sampled
 * from. Re-exported so the stylesheet names what it uses and nothing else. */
export const REUSE_GREEN_TOP = REUSE_ART.greenTop;
export const REUSE_GREEN_BOTTOM = REUSE_ART.greenBottom;
export const REUSE_GOLD = REUSE_ART.gold;
export const REUSE_GOLD_RING = REUSE_ART.goldRing;
