#!/usr/bin/env node
/**
 * Regenerate `infrastructure/database/076_identity_answers_seed.sql` from
 * `supabase/functions/_shared/identity.ts`.
 *
 * ── WHY A GENERATOR AND NOT A HAND-WRITTEN FILE ─────────────────────────────
 * The seed rows carry `cacheHash(question, language, role)`, which is FNV-1a
 * implemented in `_shared/answerCache.ts`. Writing those hashes by hand — or
 * re-implementing the hash in SQL — creates a second source of truth, and the
 * day the two disagree the cache stops hitting SILENTLY. That is exactly how
 * `070_zaffy_answer_cache` sat at a 0% hit rate for weeks: nothing failed, the
 * reads just never matched.
 *
 * So the only correct way to change an identity answer is:
 *
 *   1. edit `_shared/identity.ts`
 *   2. run this script
 *   3. run `npm test`
 *
 * Step 3 recomputes every hash independently (`zaffy-identity.test.ts`), so a
 * stale seed fails loudly instead of costing a model call per user, forever.
 *
 * Usage:  node scripts/gen-identity-seed.mjs [--check]
 *   --check  exit 1 if the file on disk is stale (for CI), write nothing.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'infrastructure/database/076_identity_answers_seed.sql');

const { IDENTITY_ENTRIES, TAGLINES } = await import(
  join(ROOT, 'supabase/functions/_shared/identity.ts')
);
const { cacheHash } = await import(join(ROOT, 'supabase/functions/_shared/answerCache.ts'));

const LANGUAGES = ['en', 'hi', 'mwr', 'hi-Latn'];
const sqlString = (s) => `'${s.replace(/'/g, "''")}'`;

/**
 * One row per (topic, language). The seeded question is the topic's first pattern.
 *
 * `firstTurnOnly` entries (the greeting) are deliberately not seeded: a cached
 * row is served on ANY turn, and "Namaste! Kya chahiye?" is the wrong reply to a
 * `hi` typed in the middle of a task. Those are answered by code on turn one.
 */
const rows = [];
for (const entry of IDENTITY_ENTRIES) {
  if (entry.firstTurnOnly) continue;
  for (const language of LANGUAGES) {
    const question = entry.patterns[0];
    rows.push({
      hash: cacheHash(question, language, 'customer'),
      language,
      question,
      answer: entry.answers[language],
      model: `identity:${entry.topic}`,
    });
  }
}

const values = rows
  .map(
    (r) =>
      `  (${sqlString(r.hash)}, ${sqlString(r.language)}, 'customer', ${sqlString(r.question)},\n` +
      `   ${sqlString(r.answer)},\n` +
      `   'identity', ${sqlString(r.model)}, now() + interval '365 days')`,
  )
  .join(',\n');

const file = `-- 076_identity_answers_seed.sql — Zaffy's own identity answers, pre-cached
--
-- ⚠️  GENERATED FILE — do not edit by hand.
--     Source: ${'`'}supabase/functions/_shared/identity.ts${'`'}
--     Regenerate: ${'`'}node scripts/gen-identity-seed.mjs${'`'}
--
-- WHY THIS EXISTS
-- Zaffy's OWN identity is one thing; the answer cache is another. Identity
-- answers are identical for every user, in every language, every day, so paying
-- a model call for them is the cheapest waste in the app — and the worst place
-- to be wrong, because a base model asked "kaunsa model ho" replies with its own
-- vendor name.
--
-- The edge function answers these BEFORE the model (provider 'identity', zero
-- model calls, see ${'`'}_shared/identity.ts${'`'}). This seed is the second layer,
-- for the paths that code path does not cover: an already-deployed function, and
-- any phrasing the client normalises into a seeded key.
--
-- WHY THE HASHES LOOK ARBITRARY
-- ${'`'}cacheHash()${'`'} in ${'`'}_shared/answerCache.ts${'`'} is FNV-1a over
-- ${'`'}normalise(question)|locale|role${'`'}. These values were produced by running
-- that function, never by a second implementation in SQL. Two implementations
-- that disagree is how a cache sits at a 0% hit rate with no symptom — see 070.
--
-- TTL 365 days: identity answers do not rotate. When a wording changes, edit
-- ${'`'}identity.ts${'`'}, regenerate, and re-run this file (it deletes by
-- ${'`'}model LIKE 'identity:%'${'`'} first, so stale rows cannot survive).
--
-- NOT the shop FAQ: delivery fees, COD, timings and return policy live in
-- ${'`'}_shared/faq.ts${'`'} and are re-read from the migration SQL by
-- ${'`'}zaffy-faq.test.ts${'`'}. Those numbers must match what the database charges.
-- Identity matches no schema, so it is seeded here instead.

delete from public.zaffy_answer_cache where model like 'identity:%';

insert into public.zaffy_answer_cache
  (query_hash, language, actor_role, question, answer, provider, model, expires_at)
values
${values}
on conflict (query_hash, language, actor_role) do update
  set answer = excluded.answer,
      provider = excluded.provider,
      model = excluded.model,
      created_at = now(),
      expires_at = excluded.expires_at;

-- Verify (expect ${rows.length}):
--   select count(*) from public.zaffy_answer_cache where provider = 'identity';
`;

/* ── The founder-facing template doc, generated from the same source ──────────
 *
 * `docs/ZAFFY_IDENTITY_TEMPLATE.md` is how the founder changes wording without
 * reading TypeScript. It drifted once already (it still showed 5 topics and the
 * old single-company credit after the charter landed), so it is generated from
 * `identity.ts` rather than maintained by hand. `--check` covers both files.
 */
const DOC = join(ROOT, 'docs/ZAFFY_IDENTITY_TEMPLATE.md');

function templateDoc() {
  const sections = IDENTITY_ENTRIES.map((entry, i) => {
    const rows = LANGUAGES.map((l) => `| **${l}** | ${entry.answers[l]} |`).join('\n');
    return `## ${i + 1}. \`${entry.topic}\` — priority ${entry.priority}

**Kab match hota hai:** ${entry.patterns
      .slice(0, 6)
      .map((x) => `\`${x}\``)
      .join(', ')}

| | Text |
|---|---|
${rows}`;
  }).join('\n\n---\n\n');

  return `# Zaffy identity — wording template

⚠️ **GENERATED FILE** — do not edit by hand.
Source: \`supabase/functions/_shared/identity.ts\`
Regenerate: \`npm run seed:identity\` (ci checks it with \`--check\`)

Yahan **${IDENTITY_ENTRIES.length} topics × ${LANGUAGES.length} languages = ${IDENTITY_ENTRIES.length * LANGUAGES.length} lines** hain jo live hain.
Jin lines ko badalna hai, unka naya text likh kar bhej do. **Jo nahi badalna, chhod do** — wo waise hi rahega.

---

## Rules (inhe todna mat — warna test fail hoga)

| Rule | Kyun |
|---|---|
| Kisi bhi jawab me **model/vendor ka naam nahi** — Gemini, GPT, OpenAI, Claude, Llama, Groq, "language model", "LLM" | Yahi poora point hai. \`zaffy-identity.test.ts\` isko check karta hai. |
| \`mwr\` (Marwari) \`hi\` ki copy nahi honi chahiye | Warna Marwari "translate" hui dikhegi par hogi nahi. |
| Company ka credit **dono** ka naam le — ZaffmIND Technologies **aur** Zaff Group | Approved credit joint hai; ek naam chhodna bug hai aur test fail hota hai. |
| App ka naam **Zaff-It** likha jaye | Spelling product ka naam hai. |
| Answer me founder ka personal naam / email / number nahi | Canned answer deploy ke bina badal nahi sakta, aur zaroorat bhi nahi. Partnership ke liye draft offer karo. |
| Har jawab ~1–3 vaakiya | Identity answer ek redirect hai, essay nahi. |

---

${sections}

---

## Approved taglines

Ye hi lines brand promotion ke liye allowed hain (max 1 per 3–5 shopping chats, complaints me zero):

${TAGLINES.map((t) => `- ${t}`).join('\n')}
`;
}

const doc = templateDoc();
let existingDoc = '';
try {
  existingDoc = readFileSync(DOC, 'utf8');
} catch {
  /* missing counts as stale */
}

const check = process.argv.includes('--check');
let existing = '';
try {
  existing = readFileSync(OUT, 'utf8');
} catch {
  /* missing counts as stale */
}

const stale = [];
if (existing !== file) stale.push(OUT);
if (existingDoc !== doc) stale.push(DOC);

if (stale.length === 0) {
  console.log(
    `identity seed + template doc up to date (${rows.length} rows, ${IDENTITY_ENTRIES.length} topics)`,
  );
  process.exit(0);
}

if (check) {
  console.error(
    `identity output is STALE: ${stale.map((f) => f.replace(ROOT + '/', '')).join(', ')}\n` +
      'Run: node scripts/gen-identity-seed.mjs',
  );
  process.exit(1);
}

if (existing !== file) writeFileSync(OUT, file);
if (existingDoc !== doc) writeFileSync(DOC, doc);
console.log(
  `wrote ${stale.map((f) => f.replace(ROOT + '/', '')).join(' + ')} ` +
    `(${rows.length} rows, ${IDENTITY_ENTRIES.length} topics)`,
);
