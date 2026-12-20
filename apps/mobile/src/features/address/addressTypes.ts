/**
 * A delivery address as the app sees it — one shape, one home.
 *
 * This lived in `screens/customer/account/addressBookTypes.ts`, which was fine
 * until the home header needed to read the same rows: a *feature* importing a
 * screen is the one dependency direction the structure rules forbid (data must not
 * depend on the view), and duplicating the interface would have let the two drift
 * the first time a column was added.
 *
 * So the type moved here, and the screen's own file re-exports it. Existing imports
 * keep working, the header and the address book cannot disagree, and the arrow now
 * points the way it should: screen → feature.
 */

/** A row of `public.addresses`, with the columns the app reads. */
export interface SavedAddress {
  id: string;
  label: 'Home' | 'Work' | 'Other';
  recipient_name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  is_default: boolean;
  /** How the customer wants the parcel handed over (migration 200). */
  handover_preference?: HandoverPreference | null;
  /** The customer's own note for the rider, or null. */
  delivery_instructions?: string | null;
}

/** The three values `addresses_handover_preference_ck` allows. */
export type HandoverPreference = 'hand_to_me' | 'leave_at_gate' | 'call_on_arrival';
