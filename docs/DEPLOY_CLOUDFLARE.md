# Zaff-It Web — Cloudflare Workers Deploy Runbook

**Live URL:** `https://zaff-it-v2.ripplebitceo.workers.dev` (worker name `zaff-it-v2`)
**Repo:** `ZaffCeo/Zaff-It-V2` · Production branch: `main` (auto-deploy on push)
**Setup date:** 2026-11-28

## Build & Deploy configuration (Cloudflare dashboard → Worker → Settings → Build & Deploy)

| Field               | Value                                                    |
| ------------------- | -------------------------------------------------------- |
| **Deploy command**  | `npx wrangler deploy`                                    |
| **Preview command** | `npx wrangler preview` (leave empty if unused)           |
| Build command       | _(empty — `dist/` is committed and verified, see below)_ |
| Install command     | default (`npm clean-install`)                            |
| Node                | 22 (auto-detected)                                       |

> **⚠️ The dashboard has TWO commands. On 2026-12-08 the _preview_ one was set to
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
>
> Both live under **Settings → Build → Branch control**, next to the
> production-branch dropdown. If builds for non-production branches are
> switched off there, the preview command cannot strand a build at all.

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
> byte-identical to a build made with a _different_ Razorpay key, and `grep` found the
> test-key literal but not the configured value. With `--clear` the value appears
> immediately. Same trap previously produced a build that only _looked_ broken.

## Environment variables (Build → Variables and Secrets)

| Key                             | Type       | Notes                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`      | Text       | `https://mglypwlmwzktxnvlomke.supabase.co`                                                                                                                                                                                                                                                                                                              |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | **Secret** | Full 3-segment JWT (~208 chars). MUST be in the **Build** variables list (not runtime bindings) — `EXPO_PUBLIC_*` is inlined by Metro at bundle time. **Gotcha (2026-11-28):** a paste-truncated key (no signature segment) shipped once → all Supabase calls 401. Verify length ends with a long signature. Masked as `••••` in logs — that is normal. |
| `EXPO_PUBLIC_RAZORPAY_KEY_ID`   | Text       | **Required once `EXPO_PUBLIC_ENV=production`.** Public id (`rzp_live_…`, safe in the client). If it is missing in a production build, checkout fails closed — the payment screen shows "Payments are not available yet" and never opens with the test key. Browsing, cart and orders keep working.                                                      |
| `NODE_VERSION`                  | Text       | `22`                                                                                                                                                                                                                                                                                                                                                    |

> **Do NOT set `EXPO_PUBLIC_ENV=production` until `EXPO_PUBLIC_RAZORPAY_KEY_ID` is in the
> same Build variables list.** The two are a pair: `ENV=production` is what arms the
> fail-closed guard, and the key is what satisfies it.

## Seeing your changes without deploying

Deploying to see a change is the slowest possible loop: `npm run build`, commit
the new `dist/`, then wait for Cloudflare. Use one of these instead — neither
needs a token, a merge, or a build minute.

### 1. The live dev server (best for layout work)

```bash
npm run dev:web          # → http://localhost:8082 (or whatever port it picks)
```

Metro watches `apps/mobile/src` and rebuilds what changed. Save a file, the
browser updates in about a second. This renders the real screens against the
real Supabase project, so data, states and empty cases behave as they will in
production.

It is also what makes the slow path unnecessary: a screen that looks wrong here
would look wrong after a deploy too, and you find out in a second instead of
ten minutes.

Notes:

- First load compiles the whole bundle — **~45 seconds / 3,800 modules** — then
  it is cached. That wait is Metro, not your code.
- The dev server is not the production worker: it does not apply the CSP and
  security headers from `worker/index.ts`. Test those after a real deploy.

### 2. The committed export

```bash
npx serve apps/mobile/dist          # or any static server
```

This serves exactly the bytes that would be deployed, including the built
`index-*.js` asset name. Useful for "is the committed export actually what I
think it is" — which is what `verify:export` checks numerically:

```bash
npm run verify:export
# export: index.html + 1 referenced asset(s) present
# export: built from the current source (263 input files, 32dd1105c45d…)
```

If that fingerprint stops matching the source tree, the export is stale and a
deploy would ship the wrong thing. That is the failure this check exists for.

### 3. The smoke harness (regression, not eyeballing)

```bash
npm run build && npm run smoke:web
```

Loads the real export in headless Chromium at 385×850 and asserts feed offset,
scroll height, rows above the fold, and that every bottom tab switches. It
needs `puppeteer-core` installed; without it the script says so and exits
cleanly rather than pretending to pass.

### What none of this replaces

A browser cannot tell you why a deploy failed. When the site is stale, check
the deploy path (below), not the app.

## Quota strategy — the arithmetic that decides it

Measured over 2026-11-28 → 12-07 (10 days), against the free-plan 3,000 build
minutes/month:

| Quantity                           | Number                                               |
| ---------------------------------- | ---------------------------------------------------- |
| Build attempts                     | **511** (~51/day)                                    |
| Commits reaching `main`            | 503                                                  |
| ...that changed `apps/mobile/dist` | **64**                                               |
| ...that changed nothing we deploy  | 422                                                  |
| Waste                              | **8x**                                               |
| Build cost per attempt             | `npm ci` 26s + toolchain 10s + wrangler ≈ **45-60s** |
| Cost at 51/day, 30 days            | ≈ 3,800-4,700 min → **over 3,000**                   |
| Cost at 1 merge/day                | **≈ 45-90 min → 3% of budget**                       |

Two independent facts fall out of that table, and they matter more than any
tuning:

1. **`dist/` is committed, so a Cloudflare "build" builds nothing.** `npm ci`
   exists to produce a build, and the build output is already in the repo. The
   install is 26 of the ~45 seconds.
2. **93% of the burn was builds that could not change the site.** 422 of 503
   commits never touched `apps/mobile/dist`, so those builds re-uploaded
   identical bytes.

### The plan, in order of how much it saves

**1. Deploy from CI or a laptop, not from Workers Builds.** `npm run deploy:web`
verifies the export and uploads it with `wrangler`. Zero Cloudflare build
minutes, because nothing runs on their builder. The repo and the site are both
public, so GitHub Actions is unmetered too.

**2. Turn off builds for non-production branches.** The setting is not called
"Build for non-production branches" and it is not under "Build & Deploy":

> **Settings → Build → Branch control** → uncheck
> **"Builds for non-production branches"**

Two things worth knowing about that screen, because they explain most of the
"sudden red X on every PR" reports:

- Branch control also sets the **production branch** (must be `main`).
- Each branch class has its **own deploy command**. The non-production one
  **defaults to `npx wrangler preview`**, which is why a feature-branch build
  fails with `missing a previews block` while `main` deploys fine — the two
  paths run different commands. See the 2026-12-08 log in the next section.

**3. If Workers Builds is kept, set Build watch paths.** Settings → Build →
Build watch paths. This is the one that actually keeps it cheap, because the
filter is evaluated _before_ a build starts — a skipped build costs nothing:

- **Include:** `apps/mobile/dist/*`, `worker/*`
- **Exclude:** (empty)

That is 67 of 503 commits instead of 503. Paths are matched with `*` across
directory separators, exclusions win over inclusions, and a push with 3,000+
files or 20+ commits bypasses the filter entirely and always builds.

> **Do not rely on watch paths for preview builds.** They are applied to
> production-branch pushes but **ignored on non-production branches** — every
> push to a feature branch builds a preview even when no changed file matches
> the include list. That is documented behaviour, reported repeatedly, so the
> only real control over branch build volume is turning those builds off.

**4. Pin `wrangler` and keep it pinned.** It is a devDependency at `~4.170.0`.
Before that it was undeclared, so every build resolved whatever `npx` fetched
that minute — a build could change behaviour with no repo change at all.

**5. Keep one merge a day if it suits you — but it is not the lever.** At 1
merge/24h the month costs 3-5% of budget whether or not anything above is done.
The lever is _what triggers a build_, not _how often `main` moves_.

### Two things to check when a deploy "doesn't show up"

1. **Deploy command says `deploy`, not `preview`.** Covered below — this exact
   mix-up silently stranded production for two days.
2. **`verify-live` passes.** HTTP 200 also describes a stale bundle; the script
   compares the live asset bytes against the repo.

## The single-PR, daily-merge workflow

One pull request is kept open against `main` for the whole day and every change
lands on it. Once a day it is merged. That gives one deploy a day, one set of
review comments, and one CI run to read instead of forty.

**Why a long-lived branch is safe here.** Workers Builds runs on every push to
the branch and posts a `Workers Builds: zaff-it-v2` check on each commit. Since
2026-12-08 that check is a real build, not a zero-second no-op, so a red check
is a genuine signal that the branch will not deploy. That is the gate that makes
"merge once a day" riskier without and reasonable with.

**The rule that keeps it honest:** the branch must be merged from, not lived on
forever. A PR open for a week is a PR whose merge conflicts are discovered at
the end, on the day you wanted to ship.

Practical edges worth knowing:

| Situation                                   | Do this                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Urgent fix, cannot wait for the daily merge | Cherry-pick it to a small `hotfix/*` PR and merge that. Do not force the big one early.                       |
| `main` moved and the PR conflicts           | Merge `main` into the branch (`git merge origin/main`), resolve, push. Do not rebase a branch others can see. |
| Two people editing the same screens         | Separate PRs with separate owners. One long PR per person, not one for everybody.                             |
| Something broke after the merge             | Revert the merge commit on `main` — it is one commit, so one revert.                                          |

### Reading the branch without deploying

GitHub shows the diff and CI. It does **not** show the running app, and it
cannot: the screens are React Native, not HTML. For "what does it look like":

```bash
git fetch origin arena/565f9ef2-zaff-it-v2
git switch arena/565f9ef2-zaff-it-v2
npm run dev:web        # live, hot-reloading, real Supabase data
```

The committed export at `apps/mobile/dist` is also exactly what a deploy would
upload, so `npx serve apps/mobile/dist` shows the branch's built output.

### The Cloudflare preview URL is not a shareable link

Each branch build writes a deployment, but Workers Builds only surfaces it as a
**dashboard link** — the check's `details_url` points at
`dash.cloudflare.com/.../previews/<branch>/builds/<id>`, not at a URL anyone
can open. Preview URLs only exist once a Preview host or `workers.dev` preview
is enabled for the Worker, which this one does not use.

So for "show me the branch", the link is `npm run dev:web`, not a URL. The one
public URL is production.

## Deploying TODAY, when Workers Builds is broken and Actions has no secrets

> **Correction, 2026-12-15 — Workers Builds is working again, and it is what
> production runs on.** It was measured, not assumed: on the merge commit
> `33ceaf4` the `Workers Builds: zaff-it-v2` check ran (`in_progress` →
> `success` at 09:50Z), and `/.build-fingerprint` on the Worker changed from
> `6fd3f739…` (the dist `main` had before the merge) to `742c0976…` (the dist
> that merge committed). The stale-by-days reading above is history, not status.
>
> Two consequences for anyone reading the rest of this file:
>
> - **A merge to `main` is the deploy.** Do not assume a merge needs a manual
>   upload; check the check-run first.
> - **`/.build-fingerprint` is edge-cached.** The plain URL can answer with the
>   previous build for minutes after a deploy. Add a cache-buster
>   (`/.build-fingerprint?v=<anything>`) before concluding anything is stale —
>   this file's own stale-status claim was made from an uncached-looking URL.
>
> **Update — the red X is gone, and it was not silenced.** The GitHub `Deploy web`
> workflow used to fail on every push because repository-scope `CLOUDFLARE_*`
> resolve empty. Deleting it would have removed the only push-time signal that
> production took a commit, and marking it green would have repeated the
> 2026-12-04 incident (a "successful" run that deployed nothing). So it now takes
> the fallback path and has to _earn_ its green:
>
> 1. it reads the `Workers Builds: zaff-it-v2` check run for **this commit** and
>    requires `conclusion=success` (about six minutes of patience, because a
>    queued build is not a failed one);
> 2. it runs `scripts/verify-live.mjs` — the live Worker must return byte-identical
>    assets to the committed `apps/mobile/dist`.
>
> Both true → green, with the check-run link in the summary. Either false → red,
> naming which of the two facts is missing: "the Cloudflare build failed" and "the
> site is serving the wrong bytes" are different problems and used to look
> identical. A `workflow_dispatch` of that workflow still fails loudly, because a
> person pressing _deploy_ deserves the missing-secret answer, not a lecture about
> the other path.
>
> Adding the two secrets still works and moves the deploy into GitHub Actions; the
> same verification then runs after `wrangler deploy`.

**Status on 2026-12-08 (kept for the record):** Cloudflare Workers Builds had not
updated the site since 2026-12-06 (35 failed builds, 2 zero-second no-ops), and the
GitHub `Deploy web` workflow could not run at all — repository secrets resolved
empty and the job did not reference the `Cloudflare` environment. So there were two
working paths, and only one of them could be run that day.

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
  - `not_found_handling: single-page-application` (SPA deep-link fallback — do NOT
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
   at the repo root + commit the regenerated lockfile. _Proven 2026-12-02:_ every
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
