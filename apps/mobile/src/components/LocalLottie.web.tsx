/**
 * Local dotLottie WASM — served from our own origin, never a CDN.
 *
 * WHY THIS FILE EXISTS
 * `lottie-react-native`'s web adapter (`LottieView` → `@lottiefiles/dotlottie-react`
 * → `@lottiefiles/dotlottie-web`) fetches its WebAssembly renderer at runtime
 * from jsDelivr, with unpkg as a fallback. Both are third-party origins.
 *
 * That produced a real, silent failure: the tab-bar shimmer simply never played
 * on networks where those hosts are blocked — no error a user would report, just
 * a tab bar that felt cheaper than it should. It is also a runtime dependency on
 * someone else's server for a core piece of chrome, which we do not want.
 *
 * `@lottiefiles/dotlottie-web` accepts a `wasmUrl` in its Config and exposes
 * `setWasmUrl()` on the classes it exports. We therefore import the library
 * OURSELVES and hand it the local file, then render it with a thin component
 * that mirrors the props we actually use. That keeps the dependency list
 * unchanged (the package is already installed transitively) while removing the
 * network call.
 *
 * FAILURE MODE — this is the important part:
 * Lottie here is purely decorative. Both usages in `StaffDock` sit behind a
 * gradient, a metal rim and a logo that already look correct on their own. So if
 * the WASM cannot load, we render NOTHING and fall back to that static design.
 * An animation must never be able to break the tab bar, block a tap, or crash
 * boot.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { View, type StyleProp, type ViewStyle, type ViewInstance } from 'react-native';

import {
  browserConnection,
  browserDevice,
  browserLottieScheduler,
  scheduleLottie,
} from '@/core/platform/lottieAffordability';
import { configureDotLottieWasm, DOTLOTTIE_WASM_URL } from '@/core/platform/dotlottieWasm';

/**
 * Tell every dotLottie class where the WASM lives.
 *
 * There are two independent URLs inside the package — one for the main-thread
 * renderer, one for the worker renderer. Setting only the first leaves the CDN
 * default in place for worker-backed players, which is how this looked fixed
 * while still hitting jsDelivr.
 *
 * Returns the library module, or `null` when running on native (where Lottie
 * uses the platform renderer and needs no WASM at all).
 */
type DotLottieWeb = typeof import('@lottiefiles/dotlottie-web');

let libraryPromise: Promise<DotLottieWeb | null> | null = null;

/**
 * Load the renderer on demand.
 *
 * This used to be `require('@lottiefiles/dotlottie-web')`, which Metro inlines
 * into the entry chunk: 157 KB of minified player parsed by every visitor,
 * including every visitor who never sees an animation because the connection
 * policy below skipped it. A dynamic `import()` makes it a chunk of its own,
 * fetched only when a player is actually about to be created.
 */
function loadDotLottieWeb(): Promise<DotLottieWeb | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  libraryPromise ??= import('@lottiefiles/dotlottie-web').catch(() => null);
  return libraryPromise;
}

export type LocalLottieProps = {
  /** The animation JSON, as `require('…json')`. */
  source: unknown;
  autoPlay?: boolean;
  loop?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Web replacement for `LottieView`, loading WASM from our own origin.
 *
 * Renders a transparent placeholder until (and unless) the renderer is ready, so
 * layout never shifts and a failure is invisible rather than broken.
 */
export function LocalLottie({
  source,
  autoPlay = true,
  loop = true,
  style,
}: LocalLottieProps): React.JSX.Element {
  const hostRef = useRef<ViewInstance | null>(null);
  // The narrow `View` type is a lie on web: RNW hands us the DOM element.
  // Widened at the cast site below rather than here, to keep native typing intact.
  const playerRef = useRef<{ destroy: () => void } | null>(null);

  // `require('*.json')` gives an object; dotLottie wants the data itself.
  const data = useMemo(() => {
    if (!source) return null;
    const anySource = source as { default?: unknown };
    return (anySource.default ?? source) as Record<string, unknown>;
  }, [source]);

  useEffect(() => {
    if (!data) return undefined;

    let cancelled = false;
    let raf = 0;

    const start = async () => {
      if (cancelled) return;

      const loaded = await loadDotLottieWeb();
      if (cancelled) return;
      if (!loaded) return;
      configureDotLottieWasm(loaded);
      const mod = loaded;

      /*
       * Get the host DOM element.
       *
       * react-native-web >= 0.19 changed what a `ref` receives: it used to be a
       * component instance carrying the DOM node on `_nativeTag`, and it is now
       * the DOM element itself. Reading only the old shape meant `node` was
       * always undefined on this version, so `start()` returned early and the
       * player was never constructed — no error, no canvas, no animation. Every
       * Lottie in the app was silently missing on web.
       *
       * All three shapes are tried so a future RNW change cannot break it the
       * same quiet way.
       */
      const host = hostRef.current as unknown as
        HTMLElement | { node?: HTMLElement; _nativeTag?: HTMLElement } | null;
      const node =
        (host as HTMLElement | null)?.nodeType === 1
          ? (host as HTMLElement)
          : ((host as { node?: HTMLElement } | null)?.node ??
            (host as { _nativeTag?: HTMLElement } | null)?._nativeTag);
      if (!node) return;

      const canvas = document.createElement('canvas');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      node.appendChild(canvas);

      try {
        playerRef.current = new mod.DotLottie({
          canvas,
          data: data as never,
          autoplay: autoPlay,
          loop,
          // Same-origin WASM — the whole point of this module.
          wasmUrl: DOTLOTTIE_WASM_URL,
        } as never) as unknown as { destroy: () => void };
      } catch {
        canvas.remove();
      }
    };

    // One frame, so react-native-web has attached the DOM node — then the
    // affordability gate, so the 1.8 MB WASM renderer never competes with the
    // screen it decorates (see `lottieAffordability.ts` for the measurement).
    const scheduler = browserLottieScheduler();
    const cancelGate = scheduler
      ? scheduleLottie(
          browserConnection(),
          scheduler,
          () => {
            raf = requestAnimationFrame(() => void start());
          },
          browserDevice(),
        )
      : () => {};

    return () => {
      cancelled = true;
      cancelGate();
      cancelAnimationFrame(raf);
      try {
        playerRef.current?.destroy();
      } catch {
        /* teardown must never throw */
      }
      playerRef.current = null;
    };
  }, [data, autoPlay, loop]);

  return <View ref={hostRef} style={style} />;
}
