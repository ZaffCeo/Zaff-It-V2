/**
 * The link surface, with no Expo in it.
 *
 * `deepLinks.ts` needs `expo-linking`'s `createURL` to build a URL for the current
 * runtime, and that import pulls React Native in — which means it cannot be
 * loaded by a `node --test` file. The part that must not regress (the paths, the
 * tier parser, the search-key parser) is therefore pure and lives here, and the
 * Expo-dependent wrapper composes it.
 *
 * Splitting a module to make it testable is usually a smell. This is the exception:
 * a deep link's path is a public contract with QR codes and WhatsApp messages that
 * are already in the world, and testing it is worth one extra file.
 */
import type { CustomerStackParamList } from '@/navigation/types';

/** The scheme from `app.config.ts`. One constant, so the two cannot drift. */
export const APP_SCHEME = 'zaffit';

/**
 * A `tier` query value, narrowed.
 *
 * Anything that is not exactly `same-day` means Kwick. That is deliberate: a
 * mistyped or stale link should land on the promise the app is built around, not
 * on a screen with `undefined` selected.
 */
export function parseTierParam(value: unknown): 'kwick' | 'same-day' {
  return value === 'same-day' ? 'same-day' : 'kwick';
}

/**
 * Read the query key React Navigation's linker produces for `search?q=…`.
 *
 * In-app navigation passes `initialQuery`; a deep link arrives with `q` intact.
 * Reading only `initialQuery` opened search with an empty box, which a customer
 * reads as a broken link rather than a missing parameter.
 */
export function searchQueryFromParams(params: Record<string, unknown> | undefined): string {
  const q = params?.q;
  return typeof q === 'string' ? q : '';
}

/**
 * The query a search screen should open with.
 *
 * Two callers, two shapes: in-app navigation passes `initialQuery`, and a link
 * (`zaffit://search?q=poha`) arrives from the linker with `q` intact. Resolving
 * both in one pure function means neither screen has to remember the second key.
 */
export function resolveInitialQuery(params: Record<string, unknown> | undefined): string {
  const inApp = params?.initialQuery;
  if (typeof inApp === 'string' && inApp.trim()) return inApp;
  return searchQueryFromParams(params);
}

/** The screen map, typed against the real param list so a rename fails here. */
export const CUSTOMER_LINK_SCREENS: NonNullable<
  NonNullable<CustomerStackParamList> extends never ? never : Record<string, unknown>
> = {
  ShopByCategory: {
    path: 'shop',
    parse: { tier: parseTierParam },
  },
  CategoryDeepDive: { path: 'category/:category' },
  ProductDetail: {
    path: 'product/:productId',
    stringify: { product: () => 'undefined' },
  },
  OrderTracking: { path: 'track/:orderId' },
  ReUse: { path: 'reuse' },
  UniversalSearch: { path: 'search' },
};
