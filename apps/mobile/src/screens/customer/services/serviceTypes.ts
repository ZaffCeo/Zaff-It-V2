/**
 * Types the Services screen and its two modal forms share.
 *
 * Kept in one small file rather than duplicated in each modal because the two
 * forms render from the *same* category list and the *same* surface tokens — the
 * whole reason they can be extracted from the screen without changing what they
 * look like.
 */
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { SURFACE_CREAM } from '@zaff-it/shared/tokens';

/**
 * A service a provider can offer, as the apply form needs it: a key and a label,
 * no icon or hint. `APPLY_SERVICES` deliberately does not reuse
 * `ServiceCategory` — a provider offers "Plumbing", not "a chip with a hammer
 * glyph and a one-line hint".
 */
export interface ServiceOption {
  key: string;
  label: string;
}

/** One service category chip: what it is called, and which icon draws it. */
export interface ServiceCategory {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  hint: string;
}

/**
 * The surface palette the Services screens paint with.
 *
 * Derived from the token object rather than re-declared, so a token change moves
 * these screens with everything else (structure rule 10: colour comes from
 * `@zaff-it/shared/tokens`).
 */
export type SurfaceTokens = typeof SURFACE_CREAM;
