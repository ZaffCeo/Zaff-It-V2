# Zaff-It Web — Cloudflare Workers Deploy Runbook

**Live URL:** `https://zaff-it-v2.ripplebitceo.workers.dev` (worker name `zaff-it-v2`)
**Repo:** `ZaffCeo/Zaff-It-V2` · Production branch: `main` (auto-deploy on push)
**Setup date:** 2026-11-28

## Build & Deploy configuration (Cloudflare dashboard → Worker → Settings → Build & Deploy)

| Field | Value |
|---|---|
| **Deploy command** | `npx wrangler deploy` |
| **Preview command** | `npx wrangler preview` (leave empty if unused) |
| Build command | *(empty — `dist/` is committed and verified, see below)* |
| Install command | default (`npm clean-install`) |
| Node | 22 (auto-detected) |

> **⚠️ The dashboard has TWO commands. On 2026-12-08 the *preview* one was set to
> `npx wrangler preview` and the build log showed:**
>
> ```
> Executing user deploy command: npx wrangler preview
> ✘ [ERROR] Your Wrangler configuration is missing a `previews` block
> Failed: error occurred while running deploy command
> ```
>
> Every build died there, `wrangler deploy` never executed, and production kept
> serving a bundle from before the ZaffID rebuild. `wrangler.jsonc` now carries
> an (empty) `previews` block so that step cannot abort the build, but the two
> fields must still be set deliberately:
>
> - **Deploy command → `npx wrangler deploy`.** This is the only command that
>   updates production. If it says `preview`, nothing ships.
> - **Preview command → leave empty**, or `npx wrangler preview` now that the
>   `previews` block exists.

> Why no build step: `apps/mobile/dist` is COMMITTED, and `verify:export` proves
> it is complete and matches the source tree. Building again in the dashboard
> needs every `EXPO_PUBLIC_*` value as a build input and would produce different
> bytes from the ones CI smoke-tested. `wrangler deploy` packages what is in the
> repo. When the export must be regenerated, run `npm run build` locally — with
> `--clear`, see lesson 8 — and commit `dist/`.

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

## Deploying TODAY, when Workers Builds is broken and Actions has no secrets

**Status on 2026-12-08:** Cloudflare Workers Builds has not updated the site
since 2026-12-06 (35 failed builds, 2 zero-second no-ops), and the GitHub
`Deploy web` workflow cannot run at all — repository secrets resolve empty and
the job does not reference the `Cloudflare` environment. So there are two
working paths, and only one of them can be run today.

### Path A — from a laptop, one command (works now)

The export is committed and `verify:export` (pure `node:fs`/`node:crypto`)
proves it matches the source. Nothing needs installing except `wrangler`, which
`npx` fetches.

```bash
# 1. Cloudflare dashboard → My Profile → API Tokens → Create Token
#    → template "Edit Cloudflare Workers". Copy the token.
# 2. Account ID: Workers & Pages → right sidebar → Account ID.

export CLOUDFLARE_API_TOKEN=...      # never commit this
export CLOUDFLARE_ACCOUNT_ID=...

# 3. Prove the committed export is current, then upload it.
npm run verify:export
npx wrangler@4.170.0 deploy

# 4. Prove the live site is THIS build, not last week's.
node scripts/verify-live.mjs https://zaff-it-v2.ripplebitceo.workers.dev
```

Step 4 is the one that matters: HTTP 200 also describes a stale bundle.
`verify-live` fetches the exact asset filename named in `dist/index.html` and
compares its bytes.

### Path B — in GitHub, once the workflow is on `main`

`.github/workflows/deploy-web-manual.yml` is that command, wrapped in a job that
downloads nothing but `wrangler`. It has **no secret requirement**: paste the
token into the run, or add it as a repository secret and leave the box empty.

`workflow_dispatch` workflows only become dispatchable after the file exists on
the **default branch**, so this needs one merge to `main` first. After that:

Actions → **Deploy web (manual, no secrets required)** → Run workflow.

### What to switch OFF (this is the actual fix, not a workaround)

Workers Builds is burning the free quota: **511 builds in the 10 days to
2026-12-07**, roughly 3 minutes each (`npm ci` + Expo export + upload) —
about 1,530 of the 3,000 monthly minutes, at ~50 builds a day.

Cloudflare dashboard → `zaff-it-v2` → Settings → Build & Deploy:

1. **Turn off "Build for non-production branches."** Every push to a feature
   branch currently starts a build that can never deploy. This alone cuts the
   burn by most of it.
2. If the build keeps failing for a reason the log names (memory, install),
   leave automatic builds **off** and use Path A/B. Deploying is then a
   deliberate action, which is the correct default for a production site.

The site is public and the repo is public, so Path A/B costs nothing: GitHub
Actions minutes are unmetered on public repositories, and static asset serving
on Workers is free and unlimited.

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
