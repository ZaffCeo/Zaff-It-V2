/**
 * Zaffy answer cache — the pure part.
 *
 * Kept out of the 2,000-line edge function so the two decisions that actually
 * matter here can be tested without Deno, Supabase or a network:
 *
 *   1. **The key.** Two customers asking the same question in the same language
 *      at the same role must hash to one row; a different language or role must
 *      never collide with it.
 *   2. **The guard.** What may not be cached at all — personalised answers and
 *      anything that came out of a tool loop.
 *
 * A cache bug is the worst kind of silent: it serves the wrong person's data
 * and nothing in the UI looks broken. Hence the tests in
 * `apps/mobile/__tests__/zaffy-cache.test.ts`.
 */

export type CacheRole = 'customer' | 'merchant' | 'rider' | 'admin';

/**
 * Shipped language code → the code the cache stores.
 *
 * `mr` is Marathi in BCP-47; Marwari is `mwr` (see
 * `apps/mobile/src/i18n/types.ts`). Clients and older rows still send `mr`, and
 * a cache keyed on a language string would treat the two as different
 * questions — so both collapse to one code here rather than at each call site.
 *
 * ── WHY THE CLIENT'S OWN STRINGS ARE MAPPED TOO ─────────────────────────────
 * The app does not send BCP-47. `ZaffyLocale` in
 * `apps/mobile/src/integrations/ai/zaffy.ts` is `'en-IN' | 'hi' | 'hinglish'`,
 * so two of the three languages arrived here as strings the cache had never
 * heard of — and both failed differently and silently:
 *
 *   1. `answers['hinglish']` is `undefined`, so every Hinglish customer got the
 *      **English** canned answer from `faq.ts` and `identity.ts`. The `?? en`
 *      fallback hid it perfectly: correct-looking copy, wrong language.
 *   2. `zaffy_answer_cache.language` has a check constraint on
 *      `('en','hi','mwr','hi-Latn','mr')`, so `en-IN` and `hinglish` rows were
 *      rejected at INSERT. Every cache write is wrapped in a best-effort catch,
 *      so the only symptom was a `zaffy_cache_store_failed` log line — the cache
 *      filled for Hindi and stayed empty for English and Hinglish.
 *
 * The mapping therefore happens here, on the server, for every tag a real
 * client can produce. Anything unrecognised is returned unchanged rather than
 * guessed at: a new locale must be added deliberately, with its copy.
 */
export function normaliseLanguageTag(tag: string | null | undefined): string {
  if (!tag) return 'en';
  const t = tag.trim();
  if (t === 'hi' || t === 'hi-IN' || t === 'hindi') return 'hi';
  if (t === 'hi-Latn' || t === 'hinglish' || t === 'hi-Latn-IN' || t === 'hinglish-IN')
    return 'hi-Latn';
  if (t === 'mr' || t === 'mr-IN' || t === 'marwari' || t === 'mwr-IN') return 'mwr';
  // `en` first, then every English variant the app or an older client may send.
  if (t === 'en' || t.startsWith('en-') || t.startsWith('en_')) return 'en';
  return t;
}

/**
 * Which answers may be shared between customers.
 *
 * `customer` only, and even then the caller adds more conditions: no history,
 * no tool trace, no proposals, signed-in. Merchants and admins see role-scoped
 * data (their own store, the ops board) that must never be shared, and riders
 * see one delivery at a time.
 */
export function cacheableRole(role: string): role is CacheRole {
  return role === 'customer';
}

/**
 * FNV-1a over the normalised question, run twice with different seeds.
 *
 * Two 32-bit lanes are concatenated into a 16-hex-digit key. That is not a
 * cryptographic hash and does not need to be: the key only has to make an
 * accidental collision between two *real* Zaffy questions vanishingly unlikely,
 * and a collision here is caught by the language/role columns in the unique
 * index anyway. Using crypto.subtle would be async for no benefit.
 */
export function cacheHash(question: string, locale: string, role: string): string {
  const normalised = `${normaliseQuestion(question)}|${normaliseLanguageTag(locale)}|${role}`;
  let h1 = 0x811c9dc5;
  for (let i = 0; i < normalised.length; i++) {
    h1 ^= normalised.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  let h2 = 0x9e3779b9;
  for (let i = normalised.length - 1; i >= 0; i--) {
    h2 ^= normalised.charCodeAt(i);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/**
 * Lowercase, strip punctuation, collapse whitespace, trim.
 *
 * "Delivery charge?" and "  delivery   charge  " are the same question to a
 * customer, so they must be the same row to the cache. Punctuation used to be
 * left alone on purpose, on the argument that stripping it risks merging two
 * different asks — but the merge it actually performs is the one that matters
 * here ("cod?" / "cod", "₹199 ka?" / "199 ka"), and the matchers in `faq.ts`
 * and `identity.ts` already normalise this way. Two normalisers that disagree
 * is how a question gets answered by the FAQ and then misses the cache on the
 * very next ask.
 *
 * Scripts are untouched: Devanagari and Latin both survive, so a Hindi question
 * never collapses into a Hinglish one.
 */
export function normaliseQuestion(question: string): string {
  return question
    .toLowerCase()
    .replace(/[?!.,;:"'`()[\]{}\-–—/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface CacheWriteInput {
  answer: string;
  question: string;
  toolTraceLength: number;
  proposalCount: number;
  providerUsed: string;
}

/**
 * May this reply be stored for the next customer who asks the same thing?
 *
 * The rules, in order of how badly they bite if broken:
 *
 *   - a reply that came out of a **tool loop** was grounded on *this* user's
 *     order/cart/stock row. Storing it would serve their data to a stranger.
 *   - a reply that carries an **action proposal** is mid-transaction; replaying
 *     it offers someone else's order for confirmation.
 *   - a degraded / empty reply (no provider) is the outage message, not an
 *     answer. Caching it would pin the outage for the whole TTL.
 */
export function isCacheableReply(input: CacheWriteInput): boolean {
  if (input.toolTraceLength > 0) return false;
  if (input.proposalCount > 0) return false;
  if (!input.providerUsed || input.providerUsed === 'none') return false;
  const answer = input.answer?.trim() ?? '';
  if (answer.length === 0 || answer.length > 2000) return false;
  return true;
}
