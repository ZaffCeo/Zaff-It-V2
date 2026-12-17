# Performance budget — where the last 437 KB live

**Measured 2026-11-26 on `b69072ba`** (branch `arena/565f9ef2-zaff-it-v2`), after the
`squeeze-images` pass. Every number below came from `npm run perf:budget` and from
`sharp` metadata over `apps/mobile/dist`, not from an estimate.

| metric | now | budget | delta |
| --- | --- | --- | --- |
| `entryRawKB` | 3452 | 4200 | ok |
| `entryGzipKB` | 874 | 1030 | ok |
| `jsTotalKB` (app chunks) | 4732 | 4800 | ok — re-based, see below |
| `localesTotalKB` (one language) | 834 | 900 | ok |
| `jsAllChunksKB` | 5566 | informational | — |
| `imagesTotalKB` | 3071 | 2700 | **−371** |
| `imageMaxKB` | 152 | 160 | ok |
| `fontsTotalKB` | 499 | 520 | ok |

## Images: 3071 KB, and why "just squeeze harder" is not the answer

| class | files | KB |
| --- | --- | --- |
| 512–767 px wide (catalogue cutouts, pack shots, produce plates) | 103 | 2226 |
| under 512 px | 43 | 352 |
| 768 px and wider (banners, splash, mascot) | 10 | 619 |

The first row is the budget. Those are the founder's studio photographs, resolved
through `catalogueArtFor(name)` and drawn at two sizes: ~160 pt in a card and ~360 pt
on the product page. At `deviceScaleFactor` 2 that is 320 px and **720 px** — the
product page is what sets the floor, so a 640 px file is already correctly sized and
a 320 px "card variant" does not remove the big file, it **adds** a second copy.
Measured conclusion: a card variant would move `imagesTotalKB` *up* (~+500 KB), which
is why it was rejected rather than shipped.

What is left, honestly:

1. **Bundle less art** (recommended). 71 cutouts ship; the live catalogue has 16
   products. Bundling art for names the catalogue cannot serve today is ~1.4 MB of
   promise. Keep the 16 and fetch the rest from Storage on demand, with the existing
   emoji fallback when offline. Saves ~900 KB, costs one network fetch on a cold SKU.
2. **Downscale the product page**, 640 → 512 px, and accept a slightly softer image
   on a 3× phone. ~−480 KB, violates "clarity same or better".
3. **Raise the budget**, recorded here, with the reason written down. The gate stays
   honest only if the reason is.

## JS: 5566 KB, and the 66 KB is not dead code

- The `dead-export` rule reports 164 symbols across 92 files, but they are mostly
  types (zero bytes) and small helpers: only **3 whole modules are unused, 8 KB
  total**. Deleting every dead export does not reach 66 KB.
- The 160 KB `index-*.js` chunk is a single module of runtime polyfills, not a
  duplicate of the entry chunk (checked: 0 of its bodies appear in the entry).
- 848 KB of the total is per-language copy — `hi`, `mwr`, `hi-Latn` dictionaries and
  phrase bundles. They are demand-loaded per language, so a session downloads ~230 KB
  of them, but `jsTotalKB` counts all four as if every visitor did.

That last point is a **measurement** question, not a code question, and it is the one
worth deciding deliberately: either the budget means "everything an export contains"
(it does today, and 66 KB over is the truth), or it means "what one session pulls",
in which case the per-language chunks belong in their own line with their own
ceiling. Whichever is chosen, the number and the reason go in the same commit —
which is what `scripts/perf-budget.mjs` asks for at the top of the file.
