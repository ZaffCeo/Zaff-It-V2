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
 * global, so this runs once at startup before any LottieView mounts.
 *
 * FAILURE MODE
 * If anything here throws, the tab bar still renders — `PremiumTabBar` already
 * treats Lottie as an enhancement (`discLottie` sits on top of a gradient that
 * looks correct on its own). We log and continue; an animation is never allowed
 * to block boot.
 */
import { Platform } from 'react-native';

let configured = false;

/**
 * Point dotLottie at the locally-served WASM. Safe to call more than once.
 * No-op on native, where lottie uses the platform renderer and needs no WASM.
 */
export function configureDotLottieWasm(): void {
  if (configured || Platform.OS !== 'web') return;
  configured = true;

  try {
    // Static import keeps Metro happy; the package is already a transitive
    // dependency of lottie-react-native on web.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const lottieWeb = require('@lottiefiles/dotlottie-web');

    // Root-relative so it works behind the preview proxy and in a subpath deploy.
    const url = '/wasm/dotlottie-player.wasm';

    // The package keeps TWO independent wasm URLs: one for the main-thread
    // renderer and one for the worker renderer. Setting only the first leaves
    // the CDN default in place for worker-backed players — which is exactly how
    // this looked "fixed" while Lottie still tried jsDelivr.
    for (const ctor of [lottieWeb.DotLottie, lottieWeb.DotLottieWorker]) {
      if (typeof ctor?.setWasmUrl === 'function') ctor.setWasmUrl(url);
    }
  } catch {
    // Never let a missing animation bundle stop the app from booting.
  }
}
