# One working PR, many rounds — how work lands here

The founder's instruction (2026-12-18): *"ek PR open ho usme sab commit hota rahe, har 2–4
hr me ya manually merge kar sake"*. This file is that arrangement, written down so every
later round follows it instead of inventing its own.

## The shape

```text
main ──●──────────────────────────────────────────────●──────────▶
        \                                            ▲
         ●─●─●─●─●─●─●─●─●─●─●─●─●─●─●─●─●─●─●─●─●─────┘
         one branch, one open PR, every round adds commits    founder merges here,
                                                              every 2–4 hours
```

- **One branch, one PR, for as long as the session lasts.** Each round's work is a
  *commit* on that branch, not a new PR. The open PR therefore reads as a running log:
  commit by commit, in order, each with its own reason.
- **The agent never merges.** The founder reads and merges when they want — every couple
  of hours, or once a day. Nothing is lost by waiting: every push is on the remote and the
  PR shows it.
- **No "Continue" every round.** The Continue button appears when a branch's PR has been
  merged (the branch is then frozen). As long as the PR is open, the same branch keeps
  accepting commits, so a round starts with a message, not a button.

## What the founder does

1. Open the PR (it is linked in the round's reply).
2. Skim the commits — each commit message says *what changed and why*, and any screenshot
   lives under `docs/audit-screenshots/`.
3. Press **Merge pull request** when the batch looks right. That is the whole job; there
   is no release step and no local checkout.
4. If a round needs a change first: comment on the PR. The next round amends it *in
   place*, as another commit on the same branch.

Merging is safe from the founder's side at any point: every commit that reaches this
branch has already passed the gates below, and `apps/mobile/dist` is rebuilt inside the
same commit whenever the bundle changes.

## What a round does before it commits

Nothing lands here on trust. Per commit, the agent runs the gate set in `AGENTS.md` §4 and
must report the real numbers:

| gate | command | expected |
| --- | --- | --- |
| types | `npx tsc -p apps/mobile/tsconfig.json --noEmit` | clean |
| unit | `npm run test:node` | 1675/1675 (grows with new tests) |
| component | `cd apps/mobile && npx jest --config jest.config.cjs` | 109/110 — the one failure is the pre-existing `smart-search-bar` |
| theme | `npm run theme:check` | no new literals |
| copy | `npm run i18n:check` | no new untranslated strings |
| format | `npm run format:check` | clean |
| export | `npm run build` | writes `apps/mobile/dist` + a fingerprint |
| freshness | `npm run verify:export` | OK |
| weight | `npm run perf:budget` | OK |

`structure:check` currently reports one baseline problem (`CartCheckoutScreen.tsx` is 969
lines against a 950 budget) and `arch:check` has a known cycle; both are pre-existing and
are named in the round's reply rather than silently ignored.

## The one rule that bites

`apps/mobile/dist` **is committed**, and the Cloudflare Worker serves it as static assets.
Its fingerprint is taken over `apps/mobile/src`, `packages/shared/src`, `App.tsx`,
`app.json`, `.env.production` **and `apps/mobile/package.json`**. So:

> Any commit that changes the bundle — a screen, an asset, or a dependency version —
> must run `npm run build` and commit the new `apps/mobile/dist` **in that same commit**.

Skipping it does not fail the tests; it fails the deploy, with
`apps/mobile/dist does not match the source tree`. This is also why Dependabot PRs are
closed rather than merged (see `.github/dependabot.yml`).

## Deleting the branch

After the founder merges, the branch is a pointer with nothing left to do: its commits are
in `main`. Leaving it is safe; deleting it is safe. The next round gets a fresh branch from
the new `main`, and a fresh PR.
