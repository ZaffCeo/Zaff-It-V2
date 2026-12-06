/**
 * Shapes shared by the address book list and its add-address form.
 *
 * These lived inside `AddressBookScreen.tsx` until Pass 25. They moved here when
 * the form did, because both files now need to agree on what a saved address and
 * a geocoder hit look like — and a type declared in one of them would have forced
 * the other to import from a screen, which is the dependency structure rule 6
 * exists to prevent.
 */

/** A delivery address as stored in the `addresses` table. */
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
  delivery_instructions?: string | null;
}

/**
 * One result from the `geocode-makrana` edge function.
 *
 * `type` is `'store'` for a match that is one of our own verified shops and an
 * OSM class otherwise; the list draws a shopfront icon for the former and a pin
 * for the latter.
 */
export interface GeoResult {
  name: string;
  full: string;
  lat: number;
  lng: number;
  type: string;
}
