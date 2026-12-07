/**
 * ZaffID — product state and ecosystem list, in one place.
 *
 * ## Why a config module for three constants
 *
 * "Coming Soon" is a product decision, not a string. It appears on the account
 * card, on the ZaffID screen, and in the per-product rows — and the day ZaffID
 * launches it has to stop appearing in all three at once. Scattering the phrase
 * across components means the launch is a search-and-replace across a screen
 * someone will miss.
 *
 * Same for the product list. `zaff_connected_apps` in the database is the
 * authoritative catalogue (migration 029, with `state` per app), but that table
 * is only readable by a signed-in caller. The screen must render the promise to
 * a guest too, so the same list is mirrored here as presentation data.
 *
 * ## The one rule
 *
 * This file says what is **shipped**, and it may only say `live` about something
 * that is actually live. `zaff_it` is `live` because this app exists and the
 * account already works. `zaff_ads` is `live` because advertiser identity really
 * rides the existing account (merchant ads). Everything else is `coming_soon`
 * and must stay that way until the product exists — a list that flatters itself
 * is the same lie as a fake ID.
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
 * Order is deliberate: this app first (it is where they are standing), then the
 * one product whose identity actually runs on ZaffID today, then the future
 * ones. Grouping a live product among the future ones would blunt both facts.
 */
export const ZAFFID_PRODUCTS: ZaffProduct[] = [
  { key: 'zaff_it', name: 'Zaff-It', state: 'live', icon: 'storefront-outline' },
  { key: 'zaff_ads', name: 'Zaff Ads', state: 'live', icon: 'megaphone-outline' },
  { key: 'zaff_mail', name: 'ZaffMail', state: 'coming_soon', icon: 'mail-outline' },
  { key: 'zaff_drive', name: 'ZaffDrive', state: 'coming_soon', icon: 'cloud-outline' },
  { key: 'zaff_maps', name: 'ZaffMaps', state: 'coming_soon', icon: 'map-outline' },
];

export default ZAFFID_STATUS;
