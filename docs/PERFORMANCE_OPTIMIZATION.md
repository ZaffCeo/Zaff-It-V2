# Performance — what is measured, what is enforced

## Budgets (enforced by `npm run verify:export`)

| Metric                         | Budget   | Measured 2026-11-26 |
| ------------------------------ | -------- | ------------------- |
| Total JS in `dist`             | 7,247 KB | 7,247 KB            |
| Entry chunk (cold-start parse) | 6,695 KB | 6,695 KB            |
| Icon-font families             | 1        | 1 (381 KB)          |

The budget message is explicit: _"Find the added dependency before raising this
number."_ Both numbers moved twice during the i18n work (+126 KB total, all
translated copy, documented in `scripts/verify-export.mjs`). The escape hatch is a
lazy route, not a bigger budget.

## Already in place

- `@shopify/flash-list 2.3` for catalogue and order lists (virtualised, recycled).
- `expo-image` with `cachePolicy="memory-disk"` and explicit sizes; the last
  screenshot pass showed no layout shift on the feed.
- `reanimated 4.7` + worklets for feed and card motion — no JS-thread animations.
- Split routes: `navigation/lazyScreens.tsx` keeps admin/merchant/rider screens out of
  the entry chunk; `verify-export` fails if the entry grows.
- Render discipline: `useAppStore` selectors are narrow, `useCallback`/`useMemo` are
  lint-ratcheted (`exhaustive-deps` budget 0).
- Fonts: one icon family, Noto Devanagari bundled only for the Indic locales.

## Open, ranked

1. **No cold-start measurement on device.** We measure the bundle, not time-to-first
   frame. A `performance.mark` at mount plus one Maestro run per release would give it.
2. **No network cache for RPC reads.** `useAsyncData` refetches on focus; React Query
   (Batch 4 in `DEVELOPER_ECOSYSTEM.md`) is the fix, behind a flag.
3. **Product images are served at full size** from R2. A 320 px variant would cut the
   feed's bytes materially — needs an R2 transform or a presigned variant.
4. **The welcome banner set is 3 × ~90 KB webp** loaded on first paint of the feed;
   they could be lazy (they are below the fold on small screens).

## Verified 2026-11-26 (so nobody re-does this work)

The obvious suspected wins were checked against the committed export and are already
handled:

| Suspect                                                   | Finding                                                                                                                                                                                                               |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lucide-react-native` barrel importing ~1,500 icons       | **Tree-shaken.** The 6,695 KB entry contains only `lucide-react-native` and the `lucide-` prefix — no icon payload. 14 icons are used, across 5 files.                                                                |
| `dotlottie-player.wasm` (1,833 KB) shipped on first paint | **Lazy and self-hosted.** `components/LocalLottie.web.tsx` sets `wasmUrl: '/wasm/dotlottie-player.wasm'` and only loads `@lottiefiles/dotlottie-web` when a Lottie actually mounts. Do not bundle it into JS.         |
| `dist` size                                               | 14 MB total = 6,695 KB entry JS + 1,833 KB wasm (runtime) + 381 KB Ionicons + assets. Nothing dead above 200 KB.                                                                                                      |
| Icon-only buttons missing screen-reader labels            | **None.** A sweep of all 394 `<Pressable>` elements found 8 candidates by coarse heuristic; every one already carries `accessibilityLabel` (mostly translated). The a11y label gap noted in earlier audits is closed. |

What this means for the next batch: the remaining wins are architectural (React Query,
image variants, cold-start measurement), not "find the big file". Do not spend time
hunting for a single heavy dependency — there isn't one.
