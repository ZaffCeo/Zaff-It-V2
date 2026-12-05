/**
 * Devanagari classification — pure functions, zero dependencies.
 *
 * Lives apart from `indicFont.ts` so the rules can be unit-tested under plain
 * Node (`node --test`) without pulling React Native into the test process.
 *
 * Character classification is done on code points rather than with a regex:
 * Devanagari ranges plus zero-width joiners are precisely the input eslint's
 * `no-misleading-character-class` rule rejects inside a character class.
 */

const DEVANAGARI_START = 0x0900;
const DEVANAGARI_END = 0x097f;
const DEVANAGARI_EXT_START = 0xa8e0;
const DEVANAGARI_EXT_END = 0xa8ff;
const ZWNJ = 0x200c;
const ZWJ = 0x200d;

/** Characters that may sit inside an otherwise-Devanagari string. */
const NEUTRAL_CODES = new Set<number>([
  0x20, // space
  0x09, // tab
  0x0a, // newline
  0x0964, // danda ।
  0x0965, // double danda ॥
  0x2e, // .
  0x2c, // ,
  0x21, // !
  0x3f, // ?
  0x3a, // :
  0x3b, // ;
  0x27, // '
  0x22, // "
  0x28, // (
  0x29, // )
  0x2d, // -
  0x2f, // /
  0x25, // %
  0x2013, // en dash
  0x2014, // em dash
  0x2026, // ellipsis
]);

export function isDevanagariCode(code: number): boolean {
  return (
    (code >= DEVANAGARI_START && code <= DEVANAGARI_END) ||
    (code >= DEVANAGARI_EXT_START && code <= DEVANAGARI_EXT_END)
  );
}

/** True when the string contains at least one Devanagari code point. */
export function hasDevanagari(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (isDevanagariCode(text.charCodeAt(i))) return true;
  }
  return false;
}

/**
 * True when every character is Devanagari or neutral punctuation — i.e. the
 * bundled face is guaranteed to have a glyph for all of it. Mixed strings
 * ("₹500 में", "थारी Zaff-ID") are intentionally excluded: the bundled face has
 * no Latin digits, currency signs or letters, so setting it would render tofu.
 */
export function isDevanagariOnly(text: string): boolean {
  let sawDevanagari = false;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (isDevanagariCode(code)) {
      sawDevanagari = true;
      continue;
    }
    if (code === ZWNJ || code === ZWJ) continue;
    if (NEUTRAL_CODES.has(code)) continue;
    return false;
  }
  return sawDevanagari;
}
