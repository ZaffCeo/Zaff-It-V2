/**
 * Turning a pasted shopping list into the lines worth looking up.
 *
 * Lives apart from `useParchi` on purpose: the hook pulls in React, Expo and
 * Supabase, so anything defined beside it can only be tested by booting a
 * renderer. These rules are the part most likely to break with real input, so
 * they are a plain function with no imports at all.
 *
 * The rules, each of which was previously implicit in a chain of
 * `.split()/.map()/.filter()/.slice()` inside a 2,000-line component:
 *
 *  - WhatsApp lists arrive newline-separated, but people mix in commas and
 *    semicolons in the same message;
 *  - one-character tokens are noise (a stray "2", a "-") and can never match;
 *  - the search RPC is called once per line, so the count must be bounded.
 */

/** How many lines a single list may carry — keeps the RPC fan-out bounded. */
export const PARCHI_MAX_ITEMS = 12;

export function splitParchiTokens(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2)
    .slice(0, PARCHI_MAX_ITEMS);
}
