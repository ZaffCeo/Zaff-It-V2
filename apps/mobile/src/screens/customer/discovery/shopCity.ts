/**
 * Does this shop serve the customer's city?
 *
 * A shelf filter, not a promise: checkout re-validates serviceability against
 * `service_zones` on the server, which is where a zone uuid actually lives.
 *
 * This exists because the product page used to compare `stores.service_zone_id`
 * (a uuid) with `zone.id` (a display key such as `zone_makrana_central`, or a
 * zone code like `MKN-CENTRAL` — see `ServicesScreen`'s own note on the field).
 * The two could never be equal, so every shop was filtered out of every product
 * page: the whole catalogue read "Out of stock" while the home rail for the same
 * product still offered ADD. `stores.city` is the one field both sides really
 * have, so it is the one the comparison uses.
 *
 * When either side is unknown the offer is kept: a first-run customer with no
 * address chosen must still be able to look at a banana.
 */
export function shopServesCity(
  storeCity: string | null | undefined,
  customerCity: string | null | undefined,
): boolean {
  if (!storeCity || !customerCity) return true;
  return storeCity.trim().toLowerCase() === customerCity.trim().toLowerCase();
}
