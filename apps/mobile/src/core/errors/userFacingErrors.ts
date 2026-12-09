/**
 * One place for the sentence a customer reads when something fails.
 *
 * ## Why this file exists
 *
 * A sweep of the client found **21 call sites writing their own offline copy**,
 * in **12 different wordings**, and most of them named infrastructure:
 *
 *   "Ad campaigns need the Zaff-It backend. Check your connection and try again."
 *   "Khata needs the Zaff-It backend. Check your connection."
 *   "Backend is not configured. Set EXPO_PUBLIC_SUPABASE_URL."
 *   "Backend not configured. Supabase is required for live approvals."
 *   "Backend unavailable. Please check your internet connection."
 *
 * Not one of those words means anything to a shopkeeper in Makrana. "Backend"
 * is our word. "EXPO_PUBLIC_SUPABASE_URL" is a variable in a file they will
 * never open, and printing its name on the login screen — where a *customer*
 * meets it — is the worst possible place to debug a deploy. And the twelve
 * wordings meant the same failure could read two ways on two screens in the
 * same session, which reads as two different bugs.
 *
 * ## The rule this encodes
 *
 * A customer-facing message answers three questions and nothing else:
 *
 *   1. What just happened?      → "We could not reach Zaff-It."
 *   2. Was it my fault?         → no. The network is the network.
 *   3. What do I do now?        → "Check your connection and try again."
 *
 * Infrastructure detail belongs in the console (`console.warn` with the raw
 * error), never in the UI. The one exception is a **development** build, where
 * a missing env var is a real problem for whoever is building the app — see
 * `configErrorMessage`.
 *
 * ## What is deliberately NOT here
 *
 * Error text that is *specific and actionable* stays at its call site, because
 * collapsing it into a generic line would lose information the customer needs:
 * "This product is out of stock", "Your code expired, send a new one". This
 * module is only for the family of failures that all boil down to "the service
 * did not answer".
 */

/** True in a dev build — where env-var names are useful and in prod are noise. */
function isDevBuild(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_ENV !== 'production';
}

/**
 * The single "the service did not answer" sentence.
 *
 * Deliberately does not name the service. `scope` used to be used to build
 * "Khata needs the Zaff-It backend" / "Invites need the Zaff-It backend" and
 * the dozen variants of that — but the customer cannot act on the difference,
 * and twelve strings is twelve chances for them to drift apart. If a screen
 * needs to say *what* it was trying to do, it should put that in the title
 * above this line, not fold it into the sentence.
 */
export const OFFLINE_MESSAGE = 'We could not reach Zaff-It. Check your connection and try again.';

/**
 * For a screen that knows the customer is offline before it even tries —
 * the happy-path variant, no failure implied.
 */
export const OFFLINE_HINT = 'You are offline. Check your connection and try again.';

/**
 * A missing build secret, at runtime.
 *
 * In a **development** build this is a builder's problem and naming the
 * variable is the fastest path to a fix, so it says so. In a production build
 * the same condition is a deploy mistake that the *customer* cannot fix, so it
 * degrades to the same offline sentence — the raw name is logged instead.
 *
 * `component` is a noun phrase, e.g. `'Sign-in'` → "Sign-in is not set up in
 * this build yet." Kept specifically so an internal build says which thing was
 * misconfigured; in production it is ignored.
 */
export function configErrorMessage(component: string, envVar?: string): string {
  if (isDevBuild()) {
    return envVar
      ? `${component}: not configured. Set ${envVar}.`
      : `${component}: not configured in this build.`;
  }
  console.warn(`[config] ${component} is not configured${envVar ? ` (${envVar})` : ''}.`);
  return OFFLINE_MESSAGE;
}

/**
 * Wrap a thrown value so a screen never has to print `error.message` raw.
 *
 * Supabase, fetch and Postgres all produce messages that are useful to us and
 * alarming to a customer (`JWT expired`, `new row violates row-level security
 * policy`, `Failed to fetch`). This returns the offline sentence and logs the
 * original. Use it in the `catch` of any load function whose failure the
 * customer is going to see.
 *
 * If the screen has a more specific thing to say — validation, "this store is
 * closed" — it should say that instead and not call this.
 */
export function loadFailureMessage(error: unknown, context?: string): string {
  console.warn(`[load]${context ? ` ${context}:` : ''}`, error);
  return OFFLINE_MESSAGE;
}

/**
 * Technical markers that should never reach a customer's eyes.
 *
 * Every one of these was found in a `error.message` this app rendered: they are
 * what Postgres, Supabase Auth, the edge functions or `fetch` actually say.
 * Matching them is how `humanizeError` decides whether the raw text is safe to
 * show or has to be replaced.
 */
const JARGON = [
  /row[- ]level security/i,
  /rls/i,
  /jwt/i,
  /permission denied/i,
  /violates .*constraint/i,
  /duplicate key value/i,
  /foreign key/i,
  /relation .* does not exist/i,
  /column .* does not exist/i,
  /function .* does not exist/i,
  /pgrst/i,
  /postgrest/i,
  /schema cache/i,
  /supabase/i,
  /invalid api key/i,
  /anon key/i,
  /service[_ ]role/i,
  /failed to fetch/i,
  /networkerr/i,
  /fetch failed/i,
  /load failed/i,
  /typeerror/i,
  /econnrefused/i,
  /enotfound/i,
  /etimedout/i,
  /http\s?[45]\d\d/i,
  /\bstatus\s?[45]\d\d/i,
  /non-2xx/i,
  /webhook/i,
  /edge function/i,
  /stack trace/i,
  /null\b.*\bundefined|undefined\b.*\bnull/i,
];

/**
 * Decide whether a server's error text is fit for a customer to read.
 *
 * ## Why not just always replace it
 *
 * Because some server messages are *better* than anything generic could be:
 * "This store is closed right now", "Only 2 left in stock", "Your code has
 * expired, send a new one". Throwing those away to show "Something went wrong"
 * would make the app worse, not cleaner.
 *
 * ## Why not just always show it
 *
 * Because other messages are ours, not theirs: `new row violates row-level
 * security policy for table "orders"` tells the customer nothing and tells an
 * attacker something. Same for `JWT expired`, `Failed to fetch`, and any stack
 * fragment.
 *
 * So: keep the text if it reads like a sentence for a human, replace it if it
 * carries a technical marker. The raw text is always logged either way, so
 * support keeps the detail the customer does not get.
 *
 * `fallback` defaults to `OFFLINE_MESSAGE`; pass a screen-specific sentence
 * where one exists ("Could not place your order").
 */
export function humanizeError(error: unknown, fallback: string = OFFLINE_MESSAGE): string {
  const raw =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';

  const text = raw.trim();
  if (text.length === 0) return fallback;

  const looksTechnical = JARGON.some((re) => re.test(text));
  // A wall of text is a stack trace or a serialized object, not a sentence.
  if (looksTechnical || text.length > 200) {
    console.warn('[load] suppressed technical message:', text);
    return fallback;
  }
  return text;
}
