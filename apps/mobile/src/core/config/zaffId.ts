/**
 * ZaffID — product state and ecosystem list, in one place.
 *
 * ## Why a config module for a few constants
 *
 * "Coming Soon" is a product decision, not a string. It appears on the account
 * card, on the ZaffID screen, and in the per-product rows — and the day ZaffID
 * launches it has to stop appearing in all three at once. Scattering the phrase
 * across components means the launch is a search-and-replace across a screen
 * someone will miss.
 *
 * Same for the product list. `zaff_connected_apps` in the database is the
 * catalogue (migration 029, with `state` per app), but that table is only
 * readable by a signed-in caller. The screen renders the promise to a guest too,
 * so the same list is mirrored here as presentation data.
 *
 * ## The one rule
 *
 * This file may only say `live` about an integration that actually exists in
 * code. A badge is a factual claim, not a mood.
 *
 * ## Flip to launch
 *
 *   ZAFFID_STATUS = 'live'
 *
 * That changes the pill, the copy and the footnote. It does **not** add a
 * sign-in button: that is a separate, deliberate change once ZaffID's own SSO
 * exists (`signInWithZaffId()` — the seam is documented in `ZaffIdScreen`).
 */
import type Ionicons from '@expo/vector-icons/Ionicons';

/**
 * Lifecycle of ZaffID as a product.
 *
 * `'coming_soon'` means: nothing to claim, nothing to sign in with, and no
 * ZaffID issued *by this screen*. Identities that already exist from migration
 * 029 are unaffected either way — they are read, shown, and never created here.
 */
export type ZaffIdStatus = 'coming_soon' | 'live';

export const ZAFFID_STATUS: ZaffIdStatus = 'coming_soon';

export interface ZaffProduct {
  key: string;
  name: string;
  state: 'live' | 'coming_soon';
  icon: keyof typeof Ionicons.glyphMap;
}

/**
 * The ecosystem, as the customer sees it.
 *
 * ── WHY NOTHING HERE IS `live` (and how it was nearly a lie) ──────────────
 * `zaff_connected_apps` in migration 029 seeds two rows as `'connected'`:
 *
 *     ('zaff_it',  'Zaff-It',  'connected', false, 10)
 *     ('zaff_ads', 'Zaff Ads', 'connected', true,  20)  -- "advertiser identity
 *                                                           rides ZaffID"
 *
 * The second one's comment is wrong. `028_w4c_zaff_ads.sql` and
 * `030_zaff_ads_phase1.sql` contain **zero** references to `zaff_identities`;
 * both resolve the advertiser as `auth.uid()` and nothing else. Zaff Ads rides
 * Supabase Auth, not ZaffID. A badge is a factual claim about an integration,
 * so this list reports the integration, not the migration's aspiration.
 *
 * The honest reading of the whole system:
 *
 *   ZaffID today is a display label attached to an account. It does not
 *   authenticate anything, in this app or any other. `public_zaffid_lookup()`
 *   is defined in 029 and called from nowhere. No product signs anyone in with
 *   a ZaffID, because ZaffID's own auth does not exist yet.
 *
 * So every row is `coming_soon`, and the screen says so plainly rather than
 * showing a green tick next to a promise. Same rule as the rest of the surface:
 * never claim ZaffID is available.
 *
 * When a product actually calls ZaffID to authenticate, flip its row to `live`
 * — that badge becomes true the moment the code is true.
 */
export const ZAFFID_PRODUCTS: ZaffProduct[] = [
  { key: 'zaff_it', name: 'Zaff-It', state: 'coming_soon', icon: 'storefront-outline' },
  { key: 'zaff_ads', name: 'Zaff Ads', state: 'coming_soon', icon: 'megaphone-outline' },
  { key: 'zaff_mail', name: 'ZaffMail', state: 'coming_soon', icon: 'mail-outline' },
  { key: 'zaff_drive', name: 'ZaffDrive', state: 'coming_soon', icon: 'cloud-outline' },
  { key: 'zaff_maps', name: 'ZaffMaps', state: 'coming_soon', icon: 'map-outline' },
];

export default ZAFFID_STATUS;
