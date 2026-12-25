/**
 * What must be true before a new address is saved.
 *
 * The form only checked `line1`; a malformed phone or pincode went straight into
 * the `addresses` insert and surfaced later at delivery. Returns the first field
 * that fails so the screen can show one clear message, and stays pure so a node
 * test can pin it.
 */
export type AddressDraftError = 'line1' | 'phone' | 'pincode';

const PHONE_RE = /^\d{10}$/;
const PINCODE_RE = /^\d{6}$/;

export function validateAddressDraft(draft: {
  line1: string;
  phone?: string;
  pincode?: string;
}): AddressDraftError | null {
  if (draft.line1.trim().length < 4) return 'line1';

  const phone = (draft.phone ?? '').trim();
  if (phone.length > 0 && !PHONE_RE.test(phone)) return 'phone';

  const pincode = (draft.pincode ?? '').trim();
  if (pincode.length > 0 && !PINCODE_RE.test(pincode)) return 'pincode';

  return null;
}
