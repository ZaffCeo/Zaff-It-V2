/**
 * HTML escaping for strings that are interpolated into markup we build
 * ourselves (today: the printable tax invoice in OrdersAndSupportScreen).
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * This logic used to live inline in OrdersAndSupportScreen.tsx and read:
 *
 *     v.replace(/&/g, '&')          // <-- no-op: '&' replaced with '&'
 *      .replace(/</g, '&lt;')
 *      .replace(/>/g, '&gt;')
 *      .replace(/"/g, '&quot;');
 *
 * The first rule did nothing, so a raw `&` survived into the invoice HTML.
 * Browsers parse `&lt;script&gt;` as "&" + "lt;script&gt;" only when the
 * ampersand itself is escaped; with it unescaped, entity text and any
 * `&…;`-shaped payload can be re-interpreted. `'` was not escaped either,
 * which matters the moment anyone adds a single-quoted attribute.
 *
 * ORDER MATTERS: the ampersand must be replaced FIRST, otherwise the `&` we
 * introduce for `&lt;` would be escaped a second time and the user would see
 * "&amp;lt;" instead of "&lt;".
 *
 * Keep this dependency-free — it is imported by a `node --test` suite and by
 * the web invoice path, so it must not pull in React Native.
 */

const HTML_ESCAPES: ReadonlyArray<readonly [RegExp, string]> = [
  [/&/g, '&amp;'],
  [/</g, '&lt;'],
  [/>/g, '&gt;'],
  [/"/g, '&quot;'],
  [/'/g, '&#39;'],
];

/**
 * Escape a value for safe interpolation into HTML text or a quoted attribute.
 * Non-string input (null/undefined/numbers from the API) is coerced, so a
 * missing field can never become the literal text "undefined" silently
 * bypassing the escape.
 */
export const escapeHtml = (value: unknown): string => {
  let out = value === null || value === undefined ? '' : String(value);
  for (const [pattern, replacement] of HTML_ESCAPES) {
    out = out.replace(pattern, replacement);
  }
  return out;
};

/** Alias kept for the call sites that already spell it `escHtml`. */
export const escHtml = escapeHtml;
