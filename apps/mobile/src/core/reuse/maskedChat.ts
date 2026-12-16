/**
 * Masked chat, as a pure function.
 *
 * The design's rule is "phone numbers, links and QR images are masked until the deal is
 * locked", and the reason is not modesty — it is that two strangers who exchange a phone
 * number have left the app, and everything Zaff-It promises (a handshake PIN, a Safe Pay
 * Hold, a record of what was agreed) stops existing the moment they do.
 *
 * ## Why this runs before the insert, not after the read
 *
 * `reuse_chat_messages.body` stores the *masked* text. If masking happened on the way
 * out, the raw message would sit in the table forever, and the next feature that reads
 * the table (a support tool, an export, a search index) would leak it. Masking on the
 * way in means an unmasked message never exists.
 *
 * ## What it does not do
 *
 * It does not catch every way a person can spell a number ("nine eight seven..." or a
 * photo of a business card). It is a speed bump with a test, not a proof — the honest
 * framing for the UI is "numbers and links are hidden until you both confirm", not
 * "you cannot share your number".
 */

/** What a masked run is replaced with. Deliberately not "***" — it reads like an error. */
export const MASK = '[hidden]';

const PHONE = /(?:\+?91[\s-]?)?(?:0)?[6-9]\d{9}\b|(?:\+?91[\s-]?)?(?:0)?[6-9]\d{4}[\s-]\d{5}/g;
const GROUPED_PHONE = /\b\d{3}[\s-]?\d{3}[\s-]?\d{4}\b/g;
const URL =
  /\b(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+\.(?:com|in|net|org|co|io|me|app|shop|store)\b[^\s]*/gi;
const EMAIL = /\b[\w.+-]+@[\w-]+\.[\w.]{2,}\b/g;
/** UPI handles are a payment address: `name@okhdfcbank`, `98765@ybl`. */
const UPI = /\b[\w.-]{2,}@(?:ok[a-z]+|ybl|paytm|apl|ibl|axl|upi)\b/gi;
/** "QR", "scan this", "upi id" — the words people use when they are about to leave. */
const QR_PROMPT = /\b(?:qr|scan\s+(?:this|the)\s+code|upi\s+id|upi\s+number)\b/gi;

export type MaskResult = { body: string; masked: number };

/**
 * Replace every way out of the app with `[hidden]`.
 *
 * Order matters, and the first version got it wrong: email has to run *before* URL,
 * because `ramesh.k@gmail.com` also contains the bare domain `gmail.com`, and masking
 * the domain first leaves `ramesh.k@[hidden]` — half a leak is still a leak. Then URL,
 * then UPI (a handle has no dot, so the domain rule cannot catch it), then the two
 * phone shapes, then the QR words. Each replacement is counted so the UI can say "we
 * hid 2 things in this message" instead of silently mangling what someone typed.
 */
export function maskMessage(input: string): MaskResult {
  let masked = 0;
  const swap = (pattern: RegExp, value: string): string =>
    value.replace(pattern, () => {
      masked += 1;
      return MASK;
    });

  let body = input;
  body = swap(EMAIL, body);
  body = swap(URL, body);
  body = swap(UPI, body);
  body = swap(PHONE, body);
  body = swap(GROUPED_PHONE, body);
  body = swap(QR_PROMPT, body);

  /* Two masks in a row read as a typo: "call me on [hidden] [hidden]" came from one
   * number written with a country code. Collapse them and keep the count honest. */
  body = body.replace(/\[hidden\](?:[\s,.-]*\[hidden\])+/g, MASK);

  return { body: body.trim(), masked };
}

/** True when the message would reach the other side with nothing hidden. */
export function isClean(input: string): boolean {
  return maskMessage(input).masked === 0;
}
