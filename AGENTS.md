# Working rules for agents in this repository

Read this before writing code. It exists because guessing an API is cheaper per
minute and much more expensive per day.

## 1. Never write an API from memory — look it up

Two failures in a single round (38) came from exactly this: `TYPOGRAPHY.headlineSm`
(does not exist; the key is `titleMd`) and a `SURFACE_CREAM` member invented on the
spot. Both compiled to a hard error, both cost a build cycle, both were answerable
in one command.

**The authoritative source is the code you have, not the model's training data.**

```bash
node scripts/api-lookup.mjs --packages               # what is installed, and its version
node scripts/api-lookup.mjs tokens --keys TYPOGRAPHY # real token keys
node scripts/api-lookup.mjs tokens TYPOGRAPHY        # every key with its value
node scripts/api-lookup.mjs tokens --verify TYPOGRAPHY.titleMd.fontSize   # exit 1 if wrong
node scripts/api-lookup.mjs expo-image "contentFit"  # search a package's declarations
```

The last form is the important one. It reads the `.d.ts` shipped with the
**installed** version and prints the declaration with its doc comment — including
`@deprecated` notices, which are how you find out that a call you were about to
write has been superseded. It caught `scheduleOnRN` being replaced by
`react-native-worklets` in reanimated 4.7 while writing this file.

Rules of thumb:

- If you are about to type a token name (`TYPOGRAPHY.*`, `RADII.*`,
  `SURFACE_CREAM.*`, `BRAND_COLORS.*`), run `--verify` on it first.
- If you are about to call a third-party function you have not read this session,
  search its package.
- If a package is not installed, `api-lookup` says so (exit 2) rather than
  guessing. Believe it.

## 2. Context7 is configured for the editors; the sandbox cannot reach it

Context7 is set up at **project scope** (`.cursor/mcp.json`), so a checkout in
Cursor or VS Code gets it without any global install. It is deliberately not
placed in `~/.config`, and it is deliberately not given an API key: the MCP
server uses OAuth, and each person signs in from their own editor.

Set it up with every flag spelled out:

```bash
npx ctx7@latest setup --cursor --mcp --oauth --project --yes
```

**`npx ctx7 setup` on its own does not do this.** With no flags it opens an
interactive picker (`? How should your agent access Context7?`) and in a
non-interactive shell it hangs on that prompt and then exits without writing
anything. The flags are the point, not decoration:

| Flag | Why it is needed |
|---|---|
| `--cursor` | picks the client; `--vscode`, `--codex`, `--claude`, `--opencode`, `--gemini`, `--copilot` also work |
| `--mcp` | MCP server mode. The alternative, `--cli`, installs a skill that shells out to `ctx7` — which cannot work in this sandbox (see below) |
| `--oauth` | browser sign-in per person. Without it the CLI wants an API key |
| `--project` | writes `.cursor/` in the repo instead of the home directory, so the setup is reviewable and shared |
| `--yes` | skips the remaining prompts |

**But the agent sandbox cannot reach it.** Measured 2026-12-08:
`mcp.context7.com` and `context7.com` both fail at TLS with
`SSL_ERROR_SYSCALL`, status `000` — the network allowlist does not include them.
So an agent running *here* must not plan around Context7; see the failure mode
below.

`scripts/api-lookup.mjs` is the local substitute and is **more precise for this
repo**, because it reads the `.d.ts` of the version in the lockfile rather than
the latest published version. Both are useful, for different questions:

| Question | Tool |
|---|---|
| "What does this installed version actually accept?" | `api-lookup.mjs` |
| "What is the current recommended way to do X in this library?" | Context7 |
| "What changed between the pinned version and today?" | `check-doc-drift.mjs` |

### The trap: Context7 answers about `latest`, this repo is pinned

This repo runs Expo 58, react-native 0.88 and **TypeScript 5.8**, while
`latest` is TypeScript 7.x. A Context7 answer is only safe if the version is
pinned, or if the API in question has not moved:

- Pass the version explicitly when the question is version-sensitive.
- Never let a Context7 answer override `api-lookup`: if they disagree about
  what exists **in this install**, the install wins and the docs are describing
  a version this repo does not have.
- A Context7 answer that contradicts `npx tsc --noEmit` is wrong here.

## 3. Measure drift before trusting memory about a package

Run `node scripts/check-doc-drift.mjs`. It asks the npm registry for each watched
package's latest version and classifies the gap. Measured on 2026-11-26:

| package | pinned | latest | gap |
|---|---|---|---|
| expo | 58.1.0 | 58.1.1 | patch |
| react-native | 0.88.1 | 0.88.2 | patch |
| react / react-dom | 19.3.0 | 19.3.1 | patch |
| expo-image | 58.0.19 | 58.0.19 | same |
| react-native-safe-area-context | 5.11.1 | 5.11.1 | same |
| @shopify/flash-list | 2.3.2 | 2.3.3 | patch |
| @supabase/supabase-js | **2.49.0** | 2.120.0 | minor (71 minors) |
| react-native-reanimated | 4.7.1 | 4.8.1 | minor |
| react-native-screens | 4.30.1 | 4.31.0 | minor |
| @react-navigation/native | 7.1.0 | 7.5.3 | minor |
| @react-navigation/native-stack | 7.3.0 | 7.21.2 | minor |
| **typescript** | **5.8.3** | **7.0.2** | **major** |

The two that matter:

- **typescript 5.8 vs 7.0** is a major gap, and it is fine: `tsc` here only has
  to typecheck this repo, and 5.8 is what every dependency's `.d.ts` was written
  against. Do not "helpfully" upgrade it. It is listed so nobody reads TypeScript
  guidance aimed at 7.x and applies it to this compiler.
- **supabase-js 2.49 vs 2.120** is 71 minor releases, not one. The API this repo
  uses (`from`, `rpc`, `auth.getSession`, `channel`) is stable across all of them,
  but anything newer — the SSR helpers, the newer auth flows — may not exist at
  2.49. Check with `api-lookup` before using a method you have not seen in this
  repo.

Two majors are far ahead of common knowledge and worth checking every time rather
than assuming:

- **react-native 0.88 / react 19.3** — the New Architecture is the only
  architecture. Legacy `UIManager.measure` paths and class-component idioms are
  not the idiom here.
- **@shopify/flash-list 2.3** — v2 dropped `estimatedItemSize` and sizes items
  automatically. Anything remembered about v1 props is wrong for this repo.

## 4. Other gates that will catch you

- `npx tsc --noEmit -p apps/mobile` — the fastest feedback loop. Run it after
  every non-trivial edit, not at the end.
- `node scripts/check-structure.mjs` — per-file line, hex-literal and modal
  budgets. A file that grows past its budget fails **even if the code is correct**,
  and a file that shrinks fails too (the budget must be lowered with it).
- `node scripts/i18n-audit.mjs` — untranslated customer strings; every new UI
  string needs all four locales (`en`, `hi`, `hi-Latn`, `mwr`).
- `npm run verify` — thirteen gates including the web export. `dist/` is
  committed and must be rebuilt (`npm run build`) whenever source changes, or the
  export gate fails on a stale fingerprint.

## 5. Tests here are cheap and specific

`node --test apps/mobile/__tests__/<file>.test.ts` runs a single file in under a
second with no build step. Pure logic belongs in a plain module (no React, no
classes with parameter properties — the strip-only TypeScript loader rejects
those) so it can be pinned by these tests. The feed planner, the Explore aisle
arrangement and the catalogue loader all follow this shape.
