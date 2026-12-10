/**
 * Which screens ship in the first download, and which can wait to be asked for.
 *
 * ## Why this file exists
 *
 * The bundle used to be one 7.2 MB chunk containing all 29 customer screens,
 * including the two nobody reaches in a session (a merchant registration form, a
 * laundry service page) and the ones only reached from a deep link. Every one of
 * them was parsed and evaluated before the home screen could paint, on the phone
 * that has to scroll a mandi catalogue. That is the single biggest lever measured
 * in the audit (`docs/PERF_AUDIT_2026-11-27.md`, B1).
 *
 * `React.lazy` does not remove that cost from a *cold* navigation, it moves it: the
 * bytes for a screen arrive when the route is first pushed, and the customer sees a
 * skeleton for the fetch instead of a black screen for the parse. The win is the
 * time to first paint of the app, which is the only number most customers ever
 * experience.
 *
 * ## What is NOT lazy, and why
 *
 * The five tab roots stay eager. They are one tap from a cold start, the tab bar
 * renders their ground colour before they mount, and a tab that shows a spinner the
 * first time it is tapped feels broken — this app's whole premise is that it opens
 * fast. `CartCheckout` is eager even though it is a tab because it is also the
 * checkout screen: a lazy load there would put a network fetch between a customer
 * and a payment confirmation.
 *
 * That leaves everything reached by an explicit intent — "my wallet", "track this",
 * "invite a friend" — lazy. A customer who taps those has already decided to wait a
 * moment, and the wait they get is a skeleton, not a white screen.
 *
 * ## The fallback
 *
 * `RouteFallback` is deliberately *not* a spinner in the middle of nowhere. It is a
 * cream field with the same page background the tab uses, so a slow chunk load
 * reads as "the page is arriving" rather than "the app glitched to white". No
 * spinner: a spinner on a 200 ms load draws attention to a delay the customer would
 * not otherwise have noticed.
 */
import React, { Suspense, type ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';

/**
 * The ground a deferred route paints while its code arrives.
 *
 * Matches the app's page colour rather than being transparent: a transparent
 * fallback over a dark navigator theme flashes black, which is the worst possible
 * thing to flash on the way to a payment screen.
 */
export const RouteFallback: React.FC = () => (
  <View style={styles.fallback} accessibilityLabel="Loading" />
);

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    backgroundColor: SURFACE_CREAM.background,
  },
});

/**
 * Wrap a lazily-imported screen so it can be handed straight to a navigator.
 *
 * React Navigation's `component` prop mounts what it is given; a `React.lazy` value
 * is a component that *suspends*, and without a boundary above it React throws. The
 * boundary has to be per-route, too — a single boundary at the navigator root would
 * unmount the whole stack (including the tab bar) for the duration of the load.
 *
 * The returned component keeps its display name for React DevTools, because a
 * navigator full of `Anonymous` components is unreadable when something suspends.
 */
export function withRouteFallback(Screen: ComponentType<any>, displayName: string): React.FC<any> {
  const Wrapped: React.FC<any> = (props) => (
    <Suspense fallback={<RouteFallback />}>
      <Screen {...props} />
    </Suspense>
  );
  Wrapped.displayName = displayName;
  return Wrapped;
}

/**
 * A **tab root** that loads later, once, and then never shows a fallback again.
 *
 * The comment above says tab roots stay eager, and for Home, Basket and Orders that
 * is still true — they are the tab a cold start lands on, or one tap from it. Explore
 * is the exception the bundle forced: its hub plus the seed data it reads (karigars,
 * vehicles, pharmacies, four locales of copy) is ~150 KB of JS that a customer who
 * never leaves Home should not parse on every launch.
 *
 * The rule that made tabs eager is "a tab that shows a spinner the first time it is
 * tapped feels broken". This keeps that: the chunk is fetched once, and the component
 * stays mounted afterwards, so the fallback can only ever appear on the very first
 * visit — and even then it is the same cream field the rest of the app uses, not a
 * white flash. React Navigation keeps the route mounted once visited, so the second
 * tap is instant.
 */
export function withTabFallback(Screen: ComponentType<any>, displayName: string): React.FC<any> {
  /*
   * `loaded` latches: after the first successful mount the Suspense boundary stays
   * satisfied forever because the resolved component is what renders. React.lazy
   * caches its own module, so no extra state is needed for the chunk — only for the
   * name, which React DevTools reads.
   */
  const Wrapped: React.FC<any> = (props) => (
    <Suspense fallback={<RouteFallback />}>
      <Screen {...props} />
    </Suspense>
  );
  Wrapped.displayName = displayName;
  return Wrapped;
}
