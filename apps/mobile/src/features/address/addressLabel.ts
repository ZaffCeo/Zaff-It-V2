/**
 * How an address becomes one line of text, in one place.
 *
 * The same address is printed in three places — the address book's list, the header
 * bar and the header's dropdown — and they must agree, because the customer reads
 * the bar and then looks for the same words in the menu. The function used to live
 * inside `AddressBookScreen.tsx`, which meant the header could not have it without
 * importing a screen; it is a pure string function, so it belongs here.
 *
 * ## Truncation is a design decision, not a `numberOfLines`
 *
 * `numberOfLines={1}` cuts mid-word ("Home • Station Road, Nea…"), which reads as a
 * rendering fault. A bar 390dp wide has room for roughly 34 characters at 13.5dp
 * bold, so `shortAddressLabel` trims to a **word** boundary and appends an ellipsis
 * of its own. The full label is still what a screen reader announces.
 */

/** The parts of an address the label needs. Keeps this usable without the full row. */
export interface AddressLabelParts {
  label: string;
  line1: string;
  city: string;
  pincode?: string | null;
}

/**
 * "Home • Station Road, Makrana 341505" — the full, untruncated line.
 *
 * ## Every part is optional, including the middle one
 *
 * This used to build the head by interpolation — `` `${label} • ${line1}` `` — and trim
 * the ends. That is fine until `line1` is empty, which is a real row: the address form
 * accepts a label and a city, and the GPS path writes a label with coordinates in it.
 * The output was **"Home •, Makrana"** — a bullet with nothing after it and a comma
 * hanging off the bullet — printed in the header bar *and* at the top of the address
 * menu. Filtering the parts and joining the survivors means one rule for all of them:
 * a separator only exists when there is something on both sides of it.
 */
export function formatAddressLabel(addr: AddressLabelParts): string {
  const parts = (value: string | null | undefined) => (value ?? '').trim();
  const head = [parts(addr.label), parts(addr.line1)].filter(Boolean).join(' • ');
  const tail = [parts(addr.city), parts(addr.pincode ?? '')].filter(Boolean).join(' ');
  return [head, tail].filter(Boolean).join(', ');
}

/**
 * The bar's version: the same words, cut at a word boundary.
 *
 * `maxChars` is characters, not pixels — measuring text needs the layout engine and
 * that would make this untestable. 34 is what fits at the bar's type size on a
 * 320dp phone with the speed badge present.
 */
export function shortAddressLabel(addr: AddressLabelParts, maxChars = 30): string {
  const full = formatAddressLabel(addr);
  if (full.length <= maxChars) return full;

  const cut = full.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  const body = (lastSpace > maxChars * 0.5 ? cut.slice(0, lastSpace) : cut).replace(/[,\s]+$/, '');
  return `${body}…`;
}

/** Which glyph a saved address's label gets. Unknown labels get a pin, not a guess. */
export function addressIcon(label: string): 'home' | 'work' | 'pin' {
  const value = label.trim().toLowerCase();
  if (value.startsWith('home')) return 'home';
  if (value.startsWith('work') || value.startsWith('office')) return 'work';
  return 'pin';
}
