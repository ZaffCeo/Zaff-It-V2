/**
 * Explore — the types the hub, Move, Pros and Meds share.
 *
 * Kept in one file because the four screens are one feature and the whole point of
 * these types is that a zone filter, a verification badge and an opening state mean
 * the *same thing* on all four. A `VerifiedProvider` and a `MedicalStore` that
 * disagree about what "open now" means is how a pharmacy ends up advertising
 * delivery at 11pm.
 *
 * ## The honesty rules these types encode
 *
 * The product spec is explicit: no fabricated star ratings, no invented review
 * counts. That is not a UI preference, it is a trust policy for a town where
 * everyone knows the karigar's name — so the types have nowhere to *put* a rating.
 * What they carry instead are the signals a customer can check:
 *
 *   - `verified` — the partner was background-checked (a boolean, not a score),
 *   - `insured` — the visit carries the ₹ cover the badge claims,
 *   - `zones` — where the partner actually works, so a Borawar plumber is not
 *     offered to a Marble Mandi customer at a 2 km ETA,
 *   - `openState` — open, or closed with the hour it reopens.
 *
 * Nothing here is money. Every price in this feature is an *estimate* shown to a
 * customer before a booking exists, and the booking flow re-quotes on the server.
 * Storing them as integer rupees (not paise) is deliberate: the numbers are
 * displayed, never summed, and `₹25` reads better in a seed file than `2500`.
 */

/** The five zones Explore scopes to. `all` is a filter, not a place. */
export type ExploreZone = 'all' | 'station_rd' | 'marble_mandi' | 'gunawati' | 'borawar';

/** Every zone that is a real place, i.e. everything except the `all` filter. */
export type PlaceZone = Exclude<ExploreZone, 'all'>;

export interface ZoneSpec {
  id: ExploreZone;
  label: string;
  /** Radius the zone is served within, in km. Shown as the honest reach. */
  radiusKm: number;
}

/** A reusable subject: a karigar, a pharmacy, a shop. */
export interface ExplorePartner {
  id: string;
  name: string;
  zone: PlaceZone;
  zoneLabel: string;
  /** Distance from the customer's last known location, or `null` when unknown. */
  distanceKm: number | null;
  verified: boolean;
  insured: boolean;
  openState: ExploreOpenState;
}

/**
 * Open, or closed *with the reason and the hour*.
 *
 * A closed shop that only renders "Closed" makes the customer guess whether to come
 * back in ten minutes or tomorrow. The seed data carries the reopen label for the
 * same reason the app shows a delivery cutoff rather than a clock.
 */
export type ExploreOpenState =
  { kind: 'open'; label: string } | { kind: 'closed'; label: string; reopens: string };

// ── Zaff Move ────────────────────────────────────────────────────────────────

export type VehicleId = 'city_bike' | 'auto_sawari' | 'chhota_hathi' | 'parcel' | 'hydra_crane';

export interface VehicleOption {
  id: VehicleId;
  title: string;
  subtitle: string;
  /** Displayed estimate in whole rupees, before the server re-quotes. */
  fromInr: number;
  /**
   * Kilometres already covered by `fromInr`.
   *
   * The v3 rate card is quoted as "₹25 (2 km)" — the base fare *includes* the first
   * two kilometres, and only the distance beyond that is charged per km. Without this
   * field a 2 km bike trip would bill the base and the distance, which is the same
   * double-charge every fare dispute in a small town starts from.
   */
  baseKmIncluded: number;
  capacityLabel: string;
  etaLabel: string;
  /**
   * Heavy logistics is not a bigger bike. Marble Slabs & Hydra Crane needs a
   * weight, a crane and a site contact, so it is a separate request rather than a
   * vehicle in the same carousel — the flag is what the hub uses to say so.
   */
  isHeavyLogistics: boolean;
  glyph: VehicleGlyph;
}

/** Glyph names the UI maps to icons, so the data layer stays icon-library-free. */
export type VehicleGlyph = 'bike' | 'auto' | 'truck' | 'parcel' | 'crane';

export interface MoveQuoteInput {
  vehicle: VehicleId;
  pickupZone: PlaceZone;
  dropZone: PlaceZone;
  /** Distance the map measured, in km. Used for the distance line only. */
  distanceKm: number;
}

/**
 * What the estimate card is allowed to say.
 *
 * The band is a *range* because a meter cannot know traffic on the Marble Mandi
 * bypass. `requiresRfq` is true for the hydra crane: that job is quoted by a human
 * and a customer must not be shown a confident number for it.
 */
export interface MoveQuote {
  vehicle: VehicleId;
  /**
   * The band, **in paise**.
   *
   * The repo's money rule is integer paise, never floats, and every other amount in
   * the app is a `Paise` — a quote that spoke rupees would be the one number a
   * future sum could silently mix units on. `formatINR` takes paise, so the screen
   * passes these through untouched.
   */
  farePaise: { min: number; max: number };
  etaLabel: string;
  requiresRfq: boolean;
  /** Why the number is what it is — one line, shown under the range. */
  basisLabel: string;
}

// ── Zaff Pros ────────────────────────────────────────────────────────────────

export type ServiceKind =
  | 'ac_repair'
  | 'electrician'
  | 'plumber'
  | 'wifi_fiber'
  | 'ro_purifier'
  | 'carpenter'
  | 'marble_machinery';

export interface ServiceCategory {
  id: ServiceKind;
  title: string;
  fromInr: number;
  /** Visit fee, in whole rupees — displayed through `formatINR`, never concatenated. */
  visitInr: number;
  /**
   * The fee sentence with `{visit}` and `{from}` placeholders.
   *
   * The numbers are interpolated at render time from `formatINR`, because a rupee
   * string built by hand is exactly what `money-formatting.test.ts` forbids — and it
   * forbids it for a reason: `₹` plus a raw number skips the Indian digit grouping
   * and turns a 4-digit fee into a different-looking number in every locale.
   */
  feeTemplate: string;
  insured: boolean;
}

export interface KarigarProfile extends ExplorePartner {
  kind: ServiceKind;
  roleLabel: string;
  visitFeeInr: number;
  etaLabel: string;
  availableNow: boolean;
  /** What the karigar actually fixes, in the customer's words. */
  handlesLabel: string;
}

// ── Zaff Meds ────────────────────────────────────────────────────────────────

export interface PharmacyProfile extends ExplorePartner {
  licenseLabel: string;
  supportsRxUpload: boolean;
  deliveryEtaLabel: string;
  keepsColdChain: boolean;
}

// ── The hub's own small models ───────────────────────────────────────────────

export interface EcosystemCard {
  id: 'move' | 'pros' | 'meds';
  title: string;
  subtitle: string;
  /** Where the card goes. Every card here is open — a shut door is not a card. */
  route: 'ZaffMove' | 'ZaffPros' | 'ZaffMeds';
  glyph: 'auto' | 'tools' | 'meds';
  /** Per-card line about what is actually available today. */
  stateLabel: string;
}

export interface QuickUtility {
  id: 'send_parcel' | 'print_xerox' | 'request_parchi';
  title: string;
  /** The price is in the title for Send Parcel, so it is not repeated here. */
  subtitle: string;
  route: 'ZaffMove' | 'RequestIt';
}

export interface LocalBusinessCard {
  id: string;
  shopName: string;
  categoryLabel: string;
  zone: PlaceZone;
  zoneLabel: string;
  verified: boolean;
  openState: ExploreOpenState;
  /** How many listings this shop has on Zaff — the number a directory card shows. */
  outletCount: number;
}
