/**
 * `useAnimatedValue`, without the export that the web bundle loses.
 *
 * React Native 0.88 exposes `useAnimatedValue` as a **getter** on the package
 * index (`get useAnimatedValue() { return require('./Libraries/Animated/
 * useAnimatedValue').default }`). Metro's web export inlines index access
 * statically, and the getter is not a plain function property, so the emitted
 * bundle contains `d.useAnimatedValue` with nothing behind it:
 *
 *     TypeError: (0 , d.useAnimatedValue) is not a function
 *
 * That error is not catchable at the call site — it fires during the first render
 * of the tab bar, so `ErrorBoundary` catches it and every route shows the same
 * "Something went wrong" card. The app looks completely dead while the bundle,
 * the routes and the data are all fine.
 *
 * The hook's own implementation is nine lines and has not changed in several RN
 * releases: a ref holding one `Animated.Value`. Reimplementing it here removes
 * the one part that was fragile — the package-level export — and keeps the
 * behaviour identical, including the "create once, lazily" part that makes it
 * safe to call with a prop that changes (`focused ? 1 : 0`).
 *
 * Why not `Animated.Value` inline at each call site: there are eight of them
 * across four files, and the lazy-init detail is the kind of thing that gets
 * dropped in a copy-paste. One helper, one place to be right.
 */
import { useState } from 'react';
import { Animated } from 'react-native';

export function useAnimatedValue(initialValue: number): Animated.Value {
  /*
   * Lazy `useState` rather than the ref pattern the RN source uses.
   *
   * `ref.current === null` inside a render body is a read during render, which
   * this repo bans outright (it was the whole point of the hooks refactor in
   * 2472376) and which React 19 flags even when the write is idempotent.
   * `useState` with an initialiser gives the same "construct once, keep forever"
   * behaviour with no render-phase mutation, and the `initialValue` argument is
   * only ever a starting number — `focused ? 1 : 0` is animated afterwards, not
   * re-seeded — so ignoring later values is correct here and not a stale-prop
   * bug.
   */
  const [value] = useState(() => new Animated.Value(initialValue));
  return value;
}

export default useAnimatedValue;
