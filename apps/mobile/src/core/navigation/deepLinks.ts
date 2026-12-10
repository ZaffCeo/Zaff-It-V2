/**
 * Deep links — one builder, one config, no screen inventing its own URL.
 *
 * ── WHY THIS FILE EXISTS ───────────────────────────────────────────────────
 * `app.config.ts` has carried `scheme: 'zaffit'` since the first build, and the
 * app had no `linking` prop at all: `zaffit://shop` opened the app and dropped the
 * path on the floor. That is worse than not supporting links, because a shared
 * link looks like it worked — the app opens, on the home screen, with no sign that
 * the destination was lost.
 *
 * ── WHAT IS LINKABLE, AND WHY EXACTLY THESE ────────────────────────────────
 * Only four destinations, because each one is something a person can sensibly
 * paste into WhatsApp:
 *
 *   /shop?tier=same-day      the two delivery promises
 *   /category/:category      a catalogue shelf
 *   /product/:productId      one item
 *   /search?q=…              the honest answer to "do you have this"
 *
 * Merchant, rider and admin routes are deliberately absent. A customer link must
 * never be able to open a shop's stock screen, and the four variants are separate
 * builds — a `zaffit://` link resolves against whichever APK is installed.
 *
 * ── THE PREFIXES ───────────────────────────────────────────────────────────
 * `Linking.createURL('/')` gives the right prefix for dev (exp://…/--/) and for
 * the production scheme, and is what Expo's own docs recommend. The https entries
 * are the paths the Worker already serves the web export on, so a link that works
 * in the app also works in a browser.
 */
import * as Linking from 'expo-linking';
import type { LinkingOptions } from '@react-navigation/native';

import type { CustomerStackParamList } from '@/navigation/types';
import { APP_SCHEME, CUSTOMER_LINK_SCREENS } from './deepLinkPaths';

export { APP_SCHEME, parseTierParam, searchQueryFromParams } from './deepLinkPaths';

export type DeepLinkTarget =
  | { screen: 'ShopByCategory'; tier?: 'kwick' | 'same-day' }
  | { screen: 'CategoryDeepDive'; category?: string }
  | { screen: 'ProductDetail'; productId: string }
  | { screen: 'UniversalSearch'; query?: string };

/**
 * Build a URL for a destination.
 *
 * `Linking.createURL` handles the dev-server prefix, so the same call produces
 * `exp://192.168.1.4:8081/--/product/abc` in development and
 * `zaffit://product/abc` in a release build. Hand-building the scheme is how a
 * link that works in one and not the other gets shipped.
 */
export function buildDeepLink(target: DeepLinkTarget): string {
  switch (target.screen) {
    case 'ShopByCategory':
      return Linking.createURL('shop', {
        queryParams: target.tier ? { tier: target.tier } : undefined,
      });
    case 'CategoryDeepDive':
      return Linking.createURL(
        target.category ? `category/${encodeURIComponent(target.category)}` : 'category',
      );
    case 'ProductDetail':
      return Linking.createURL(`product/${encodeURIComponent(target.productId)}`);
    case 'UniversalSearch':
      return Linking.createURL('search', {
        queryParams: target.query ? { q: target.query } : undefined,
      });
  }
}

/**
 * The navigation config for the customer stack.
 *
 * Screen names match `CustomerStackParamList` exactly; a typo here silently
 * produces a link that opens the app on the first screen, which is the failure
 * mode this whole file exists to end.
 */
export const CUSTOMER_LINKING: LinkingOptions<CustomerStackParamList> = {
  prefixes: [Linking.createURL('/'), `${APP_SCHEME}://`, 'https://app.zaff-it.in'],
  config: {
    screens: CUSTOMER_LINK_SCREENS as LinkingOptions<CustomerStackParamList>['config'] extends
      { screens?: infer S } | undefined
      ? S
      : never,
  },
};
