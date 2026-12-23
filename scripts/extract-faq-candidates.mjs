#!/usr/bin/env node
/**
 * Extract FAQ candidate questions from real Zaffy chats.
 *
 * Reads user messages from `zaffy_messages` (signed-in conversations) via the
 * Supabase REST API, normalises them, and prints the most frequent ones that
 * neither the identity bank nor the FAQ bank already answers. Those are the
 * questions that currently cost a model call and are the best candidates to
 * turn into canned FAQ entries.
 *
 * Usage:
 *   SUPABASE_URL=https://<ref>.supabase.co \\
 *   SUPABASE_SERVICE_ROLE_KEY=<key> \\
 *   node scripts/extract-faq-candidates.mjs [--limit 50] [--min 2]
 *
 * Requires the service role key because `zaffy_messages` is owner-scoped under
 * RLS. Never commit the key; pass it through the environment.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// faq.ts is TS; we can't import it here without a loader. Instead we shell out
// to node --test? Simpler: re-implement the tiny normaliser and match by
// substring heuristics is wrong. So we dynamic-import via ts strip is not
// available. Fall back: load the compiled? There is none. We'll just print
// normalised questions and counts; matching is left to the reviewer.
//
// To still filter, we import faq.ts through node's experimental strip-types
// if available (Node >= 22.6). Otherwise we print everything.
let matchFaq = null;
try {
  const mod = await import(new URL('supabase/functions/_shared/faq.ts', `file://${ROOT}/`).href);
  matchFaq = mod.matchFaq;
  // identity bank
  const idMod = await import(
    new URL('supabase/functions/_shared/identity.ts', `file://${ROOT}/`).href
  );
  var matchIdentity = idMod.matchIdentity;
} catch (e) {
  console.error(
    'Could not load TS modules (need Node with --experimental-strip-types):',
    e.message,
  );
}

const args = process.argv.slice(2);
const limit =
  Number((args.find((a) => a.startsWith('--limit=')) || '--limit=50').split('=')[1]) || 50;
const minCount = Number((args.find((a) => a.startsWith('--min=')) || '--min=2').split('=')[1]) || 2;

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const endpoint = `${url.replace(/\/$/, '')}/rest/v1/zaffy_messages?role=eq.user&select=content&limit=10000`;
const res = await fetch(endpoint, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
if (!res.ok) {
  console.error('Fetch failed:', res.status, await res.text());
  process.exit(1);
}
const rows = await res.json();

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[?!.,;:"'`()[\]{}\-–—/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const counts = new Map();
for (const r of rows) {
  const q = norm(r.content);
  if (!q || q.length < 3) continue;
  counts.set(q, (counts.get(q) || 0) + 1);
}

// Filter out already-covered (FAQ/identity) questions.
const uncovered = [];
for (const [q, n] of counts) {
  if (n < minCount) continue;
  let covered = false;
  if (matchFaq) {
    try {
      if (matchFaq(q, 'hi-Latn')) covered = true;
    } catch {
      /* A matcher that throws on one row must not hide the rest of the list. */
    }
  }
  if (!covered && matchIdentity) {
    try {
      if (matchIdentity(q, 'hi-Latn')) covered = true;
    } catch {
      /* Same rule as above: an unreadable row is not a reason to stop. */
    }
  }
  if (!covered) uncovered.push({ q, n });
}
uncovered.sort((a, b) => b.n - a.n || a.q.localeCompare(b.q));

console.log(`Total user messages: ${rows.length}`);
console.log(`Distinct normalised questions: ${counts.size}`);
console.log(`Uncovered (>=${minCount} asks): ${uncovered.length}`);
console.log('---');
for (const { q, n } of uncovered.slice(0, limit)) {
  console.log(`${String(n).padStart(4)}  ${q}`);
}
