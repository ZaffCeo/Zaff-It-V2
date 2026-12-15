/**
 * dotLottie WASM loading — served from our own origin.
 *
 * THE PROBLEM
 * `@lottiefiles/dotlottie-web` (used under the hood by `lottie-react-native`
 * on web) does not bundle its WebAssembly renderer. At runtime it fetches
 * `dotlottie-player.wasm` from a CDN:
 *
 *     https://cdn.jsdelivr.net/npm/@lottiefiles/dotlottie-web@<ver>/dist/…
 *
 * That means the tab-bar shimmer in this app had a hard dependency on jsDelivr
 * being reachable from the user's network. In testing and behind firewalls it
 * failed twice (primary + unpkg fallback) and the animation silently never
 * played — no error a user would ever report, just a tab bar that felt cheap.
 *
 * THE FIX
 * The exact WASM the installed package ships is copied to `public/wasm/`, so it
 * is served from the same origin as the app, from the same immutable deploy, and
 * works offline inside the APK/PWA shell. `DotLottie.setWasmUrl()` is static and
 * global, so it must run before the first player is constructed.
 *
 * FAILURE MODE
 * If anything here throws, the tab bar still renders — `StaffDock` already
 * treats Lottie as an enhancement (`discLottie` sits on top of a gradient that
 * looks correct on its own). We log and continue; an animation is never allowed
 * to block boot.
 *
 * WHY IT IS NO LONGER CALLED AT BOOT (2026-12, perf pass)
 * The function used to run from `App.tsx`, which `require`d the whole
 * `@lottiefiles/dotlottie-web` player into the entry chunk — 157 KB parsed by
 * every visitor, for a URL assignment that only matters once a player exists.
 * The library is now a dynamic import inside `LocalLottie.web.tsx` and this
 * function is applied there, immediately before the first player is created.
 * Same guarantee, none of the startup cost.
 */
import type * as DotLottieWeb from '@lottiefiles/dotlottie-web';

/** Same-origin copy — see `public/wasm/` and the deploy note in README. */
export const DOTLOTTIE_WASM_URL = '/wasm/dotlottie-player.wasm';

let configured = false;

/**
 * Point dotLottie at the locally-served WASM. Safe to call more than once.
 *
 * Takes the already-loaded library module rather than importing it, so the
 * caller decides when 157 KB of player is worth downloading.
 */
export function configureDotLottieWasm(lottieWeb: typeof DotLottieWeb): void {
  if (configured) return;
  configured = true;

  try {
    // The package keeps TWO independent wasm URLs: one for the main-thread
    // renderer and one for the worker renderer. Setting only the first leaves
    // the CDN default in place for worker-backed players — which is exactly how
    // this looked "fixed" while Lottie still tried jsDelivr.
    for (const ctor of [lottieWeb.DotLottie, lottieWeb.DotLottieWorker]) {
      if (typeof ctor?.setWasmUrl === 'function') ctor.setWasmUrl(DOTLOTTIE_WASM_URL);
    }
  } catch {
    // Never let a missing animation bundle stop the app from booting.
  }
}
