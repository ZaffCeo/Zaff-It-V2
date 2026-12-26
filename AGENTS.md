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

| Flag        | Why it is needed                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `--cursor`  | picks the client; `--vscode`, `--codex`, `--claude`, `--opencode`, `--gemini`, `--copilot` also work                                  |
| `--mcp`     | MCP server mode. The alternative, `--cli`, installs a skill that shells out to `ctx7` — which cannot work in this sandbox (see below) |
| `--oauth`   | browser sign-in per person. Without it the CLI wants an API key                                                                       |
| `--project` | writes `.cursor/` in the repo instead of the home directory, so the setup is reviewable and shared                                    |
| `--yes`     | skips the remaining prompts                                                                                                           |

**But the agent sandbox cannot reach it.** Measured 2026-12-08:
`mcp.context7.com` and `context7.com` both fail at TLS with
`SSL_ERROR_SYSCALL`, status `000` — the network allowlist does not include them.
So an agent running _here_ must not plan around Context7; see the failure mode
below.

`scripts/api-lookup.mjs` is the local substitute and is **more precise for this
repo**, because it reads the `.d.ts` of the version in the lockfile rather than
the latest published version. Both are useful, for different questions:

| Question                                                       | Tool                  |
| -------------------------------------------------------------- | --------------------- |
| "What does this installed version actually accept?"            | `api-lookup.mjs`      |
| "What is the current recommended way to do X in this library?" | Context7              |
| "What changed between the pinned version and today?"           | `check-doc-drift.mjs` |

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
package's latest version and classifies the gap. Re-measured with `check-doc-drift.mjs` (the table below is the script's output,
not a memory of it — an earlier version of this table still claimed supabase-js
was 71 minors behind after the app had moved to 2.120):

| package                        | pinned (installed) | latest    | gap       |
| ------------------------------ | ------------------ | --------- | --------- |
| @supabase/supabase-js          | 2.120.0            | 2.120.0   | same      |
| expo                           | 58.1.1             | 58.1.3    | patch     |
| expo-image                     | 58.0.19            | 58.0.19   | same      |
| react-native                   | 0.88.1             | 0.89.0    | minor     |
| react / react-dom              | 19.3.0             | 19.3.1    | patch     |
| @shopify/flash-list            | 2.3.3              | 2.3.3     | same      |
| react-native-reanimated        | 4.7.1              | 4.8.1     | minor     |
| react-native-safe-area-context | 5.11.1             | 5.11.1    | same      |
| react-native-screens           | 4.31.0             | 4.31.0    | same      |
| @react-navigation/native       | 7.5.3              | 7.5.3     | same      |
| @react-navigation/native-stack | 7.21.2             | 7.21.2    | same      |
| **typescript**                 | **5.8.3**          | **7.0.2** | **major** |

The two that matter:

- **typescript 5.8 vs 7.0** is a major gap, and it is fine: `tsc` here only has
  to typecheck this repo, and 5.8 is what every dependency's `.d.ts` was written
  against. Do not "helpfully" upgrade it. It is listed so nobody reads TypeScript
  guidance aimed at 7.x and applies it to this compiler.
- **supabase-js is current (2.120.0)**, so the SSR helpers and newer auth flows
  do exist — but this repo may still be written against the older shape. Read
  `node_modules/@supabase/supabase-js` rather than either extreme: memory of 2.49
  is too old, "latest docs" is too new, and the `.d.ts` you ship against is
  exactly right.
- **react-native 0.89.0 exists**; this repo is on 0.88.1. Guidance written for
  0.89 is not wrong but is not verified here — the pinned declarations win.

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
- `node --test apps/mobile/__tests__/tap-target.test.ts` — every pressable with an
  explicit size under 44dp must pad itself with `hitSlop` (`ceil((44 - size) / 2)`,
  or `TOUCH_TARGETS.hitSlopDefault` when 8 is enough). 28 controls failed the first
  run; the ceiling is 0 and may only go down.
- `node scripts/i18n-audit.mjs` — untranslated customer strings; every new UI
  string needs all four locales (`en`, `hi`, `hi-Latn`, `mwr`). The count reached
  **zero** on 2026-12-23 and the baseline (`i18n-baseline.json`) is `{total: 0}`,
  so the first new hardcoded string fails the suite. A `label` or `title` next to
  its `labelKey` / `titleKey` is a deliberate English fallback, not debt.
- A screen's "could not load" branch renders `<ScreenErrorState>` from
  `@/shared/ui`. Seven screens had drawn it by hand, five different buttons for
  the same button and three English-only bodies; `__tests__/screen-error-state.test.ts`
  now fails on a new hand-rolled one.
- `npm run verify` — fourteen gates including the web export and CI's own
  Prettier check (added 2026-12-23 after an unformatted round cost a CI cycle).
  `dist/` is
  committed and must be rebuilt (`npm run build`) whenever source changes, or the
  export gate fails on a stale fingerprint.

### How work reaches `main`

One branch, one open PR, for as long as the session lasts: every round adds a
**commit** to that PR instead of opening a new one, and the agent never merges it
— the founder does, every couple of hours. That is what makes a round start with
a message instead of a Continue button, and it is written up in
`docs/WORKING_PR.md`. Two consequences worth remembering: a commit that changes
the bundle must carry the rebuilt `apps/mobile/dist` in the same commit, and a
dependency bump can never be merged straight from a Dependabot branch for that
same reason (`.github/dependabot.yml`).

## 5. Tests here are cheap and specific

`node --test apps/mobile/__tests__/<file>.test.ts` runs a single file in under a
second with no build step. Pure logic belongs in a plain module (no React, no
classes with parameter properties — the strip-only TypeScript loader rejects
those) so it can be pinned by these tests. The feed planner, the Explore aisle
arrangement and the catalogue loader all follow this shape.

## 6. How to teach this repository something (and how not to)

A rule that lives only in a chat message dies when the session ends. A rule that
lives in a document is read once. A rule that lives in a **test** is enforced on
every push, by every agent, forever. Teach in that order.

### The ladder, strongest first

1. **A test or a ratchet** — `apps/mobile/__tests__/*.test.ts` (node, sub-second,
   no build). This is the only form that cannot be forgotten. A ratchet with a
   baseline JSON (`design-scale-baseline.json`) lets a number improve and refuses
   to let it regress.
2. **A constant, next to its reason** — if the rule is a number, it belongs in
   code (`ACCENT_BUDGET`, `DELIVERY_RULE`, `DURATION`), not in prose. The comment
   above it carries the _why_; the tests carry the _enforcement_.
3. **A line in this file** — for rules that cannot be tested (tone, ordering,
   "ask before merging"). Short, imperative, one line each. This file is 150
   lines; at 400 nobody reads it, including agents.
4. **A sentence in chat** — works for exactly one session. If it matters, say
   _"likh do"_ in the same turn, or expect it to evaporate.

### The shape of a teachable rule

```
Rule:        imperative, one line, no adjectives
Number:      the limit (3.5%, 4.5:1, 44dp, 400ms) — a rule without a number
             cannot be tested and will be interpreted differently every time
Why:         the failure it prevents, with the incident if there was one
Where:       test file / token / ratchet that enforces it
Counter:     one screenshot, file path, or before/after number
```

A real example, from this turn's work:

```
Rule:    the brand may not be used as a foreground on the dark ramp
Number:  4.5:1 against the lightest step (surface3)
Why:     kesari 3.41, teal 3.13, plum 1.42, ink 1.16 — the accent was invisible
Where:   apps/mobile/__tests__/dark-ramp.test.ts, SURFACE_DARK.brandOnDark
Counter: docs/design/colour-audit.md, the table before/after
```

### What does not work

- **Pasting an article.** The rules in it are usually already known; what is
  missing is the _measurement_ of whether this codebase obeys them. Send the
  claim, not the article: _"check if we break this, and if we do, fix it and pin
  it."_ That instruction produced the dark-ramp bug above; the article did not.
- **Adjectives as specifications.** "Premium", "modern", "next level" cannot be
  tested, so they get re-litigated every session. Attach a reference screen or a
  number.
- **A rule stated twice, differently.** The second version silently wins. If a
  rule changes, edit the old line; never add a contradicting one underneath.
- **A rule that needs a human to check it.** If no test can see it, it will decay
  the moment attention moves.

### For visual rules specifically

An agent without a renderer cannot judge a screen. The highest-bandwidth form of
visual teaching in this repo is: **a 360dp screenshot + one sentence naming what
is wrong with it.** Screenshots go in a Drive folder (see
`docs/design/dribbble-references.md`); the sentence becomes a rule; the rule
becomes a number (spacing, size, contrast, share of frame); the number becomes a
test where it can.

## 7. Curated repo skills (`.cursor/skills/`)

Six curated skills live directly in `.cursor/skills/` so both Cloud and local
sessions can read `SKILL.md` on demand without extra token overhead:
`react-native-architecture`, `ui-ux-pro-max`, `mobile-design`, `ui-a11y`,
`api-security-best-practices`, and `e2e-testing-patterns` (alongside
`context7-mcp`).
