# Zaff-It Web — Cloudflare Workers Deploy Runbook

**Live URL:** `https://zaff-it-v2.ripplebitceo.workers.dev` (worker name `zaff-it-v2`)
**Repo:** `ZaffCeo/Zaff-It-V2` · Production branch: `main` (auto-deploy on push)
**Setup date:** 2026-11-28

## Build & Deploy configuration (Cloudflare dashboard → Worker → Settings → Build & Deploy)

| Field | Value |
|---|---|
| Deploy command | `cd apps/mobile && CI=1 npx expo export --platform web --output-dir dist --clear && cd ../.. && npx wrangler deploy` |
| Build command | *(empty — deploy command handles build too)* |
| Install command | default (`npm clean-install`) |
| Node | 22 (auto-detected) |

> Why deploy-command-does-build: Workers Builds runs `npx wrangler deploy` as the deploy
> step; the Expo export must produce `apps/mobile/dist` BEFORE wrangler packages assets
> (`wrangler.jsonc` → `assets.directory: ./apps/mobile/dist`).

> `wrangler` is now a pinned devDependency (`^4.170.0`). Previously it was undeclared, so
> every build ran whatever `npx` fetched that minute — a build could change behaviour with
> no repo change at all. Pin it, and bump it deliberately.
>
> **`--clear` is not optional.** Metro reuses a cached transform across builds even when
> every `EXPO_PUBLIC_*` value has changed, so a rebuild can emit a bundle with yesterday's
> env values baked in. Reproduced 2026-12-03: without `--clear` the export hash was
> byte-identical to a build made with a *different* Razorpay key, and `grep` found the
> test-key literal but not the configured value. With `--clear` the value appears
> immediately. Same trap previously produced a build that only *looked* broken.

## Environment variables (Build → Variables and Secrets)

| Key | Type | Notes |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Text | `https://mglypwlmwzktxnvlomke.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | **Secret** | Full 3-segment JWT (~208 chars). MUST be in the **Build** variables list (not runtime bindings) — `EXPO_PUBLIC_*` is inlined by Metro at bundle time. **Gotcha (2026-11-28):** a paste-truncated key (no signature segment) shipped once → all Supabase calls 401. Verify length ends with a long signature. Masked as `••••` in logs — that is normal. |
| `EXPO_PUBLIC_RAZORPAY_KEY_ID` | Text | **Required once `EXPO_PUBLIC_ENV=production`.** Public id (`rzp_live_…`, safe in the client). If it is missing in a production build, checkout fails closed — the payment screen shows "Payments are not available yet" and never opens with the test key. Browsing, cart and orders keep working. |
| `NODE_VERSION` | Text | `22` |

> **Do NOT set `EXPO_PUBLIC_ENV=production` until `EXPO_PUBLIC_RAZORPAY_KEY_ID` is in the
> same Build variables list.** The two are a pair: `ENV=production` is what arms the
> fail-closed guard, and the key is what satisfies it.

## Serving architecture
- `wrangler.jsonc`: explicit `main: worker/index.ts` + `assets.binding: ASSETS`
  + `not_found_handling: single-page-application` (SPA deep-link fallback — do NOT
  also add a `_redirects` file; Pages-style `_redirects` triggers an infinite-loop
  validation error in Workers assets mode).
- `worker/index.ts`: `env.ASSETS.fetch(request)` passthrough; returns real error text
  on failure instead of an opaque 500.

## Verified-good signals (from build log)
- `Web Bundled ... (1313 modules)` → `Exported: dist`
- `Read 61 files from the assets directory ...`
- `Uploaded zaff-it-v2` + `Deployed zaff-it-v2 triggers` + workers.dev URL printed
- `✨ Success! Build completed.`

## Lessons learned (do not re-fight these)
1. Workers (not Pages) flow → wrangler config REQUIRED at repo root (workspace-root
   detection error otherwise).
2. `_redirects` + `not_found_handling` together = deploy-time API error (100324).
3. Worker name in `wrangler.jsonc` must equal the Cloudflare worker name (`zaff-it-v2`).
4. `EXPO_PUBLIC_*` values are frozen into the JS bundle at build time — changing the
   dashboard value requires a REBUILD, not a redeploy of the same bundle.
5. Sandbox/agent fetchers may 500 on workers.dev while browsers work fine — verify
   with a real browser (incognito + hard refresh) before debugging serving.
6. **`npm ci` fails with `Invalid: lock file's zod@X does not satisfy zod@Y`** — the
   committed `package-lock.json` is older than a dependency bump. Fix is `npm install`
   at the repo root + commit the regenerated lockfile. *Proven 2026-12-02:* every
   commit up to `63970a4` shipped a lockfile pinning `zod@3.25.76` while
   `packages/shared` declared `^4.6.7`, so the install step aborted before build.
   Fixed in `c04d9dc`. Diagnose with
   `node -p "require('./package-lock.json').packages['node_modules/zod'].version"`.
7. **A "failed" build may simply be stale.** Compare the timestamp in the Workers
   build log with `git log -1 --format=%ci` on the branch before changing any file.
   The 2026-12-02 failure log predated its own fix by twelve hours.
8. **`expo export` reuses its Metro cache across runs.** Changing an `EXPO_PUBLIC_*`
   value and re-exporting to a new `--output-dir` can emit byte-identical JS with the
   old value inlined. Always pass `--clear` when env vars change, then prove it:
   `grep -rl "rzp_" dist/_expo/static/js/web/` must find the new value.
