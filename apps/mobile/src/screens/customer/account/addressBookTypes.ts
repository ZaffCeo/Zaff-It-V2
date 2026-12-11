/**
 * Shapes shared by the address book list and its add-address form.
 *
 * These lived inside `AddressBookScreen.tsx` until Pass 25. They moved here when
 * the form did, because both files now need to agree on what a saved address and
 * a geocoder hit look like — and a type declared in one of them would have forced
 * the other to import from a screen, which is the dependency structure rule 6
 * exists to prevent.
 */

/*
 * `SavedAddress` now lives in `features/address/addressTypes.ts`: the home header
 * reads the same table, and a feature may not import from a screen. Re-exported so
 * every existing import of this file keeps working.
 */
export type { SavedAddress } from '@/features/address/addressTypes';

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
