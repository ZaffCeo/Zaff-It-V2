/**
 * Explore seed data — Makrana + Borawar.
 *
 * ## Why this file is data and not a backend query (yet)
 *
 * The Explore verticals (Move, Pros, Meds, the business directory) do not have
 * tables yet. The alternative to seed data was a "coming soon" tile on four of the
 * most useful things the app can do for this town, and the founder chose the other
 * way: **show the shape of the product with honest labels**, and let a customer see
 * what will be bookable.
 *
 * Two rules keep that from becoming a lie:
 *
 *   1. Nothing here has a rating, a review count, or a "1,200+ served" number. The
 *      product spec forbids fabricated social proof and a town of 60,000 people
 *      will spot a fake review in a week.
 *   2. Every screen that renders this data carries a visible seal saying it is
 *      sample data and bookings are not live yet. See `SampleDataNote`.
 *
 * `EXPLORE_IS_SEED_DATA` is the single switch the real implementation flips. When
 * the RPCs land, this file stays as the offline/empty state and the flag decides
 * whether the badge shows.
 *
 * ## Copy
 *
 * Customer-facing strings come from the dictionary (`t`) — see `ExploreCopy`. The
 * builders below take `t` so a language switch re-renders them, and the literal
 * strings that remain are proper nouns: what the signboard in Makrana actually says.
 */

import type { getTranslation } from '@/i18n';

import type {
  EcosystemCard,
  KarigarProfile,
  LocalBusinessCard,
  PharmacyProfile,
  QuickUtility,
  ServiceCategory,
  VehicleOption,
  ZoneSpec,
} from './exploreTypes.ts';

/**
 * Flip to `false` in the same commit that lands the Explore RPCs.
 *
 * One constant rather than a per-screen prop: a half-migrated Explore where Move is
 * live and Meds still says "sample" is exactly the kind of inconsistency that makes
 * a customer distrust the badge everywhere it *is* telling the truth.
 */
export const EXPLORE_IS_SEED_DATA = true;

/**
 * The dictionary, as Explore's data layer receives it.
 *
 * Every customer-facing string in this file comes from here rather than from a
 * literal, because a vehicle title is copy, and copy that lives in a data file is
 * copy nobody translates. The call sites build these lists with `t`, so a
 * language switch re-renders them instead of leaving a Hindi screen with English
 * chips.
 */
export type ExploreCopy = ReturnType<typeof getTranslation>;

export function zones(t: ExploreCopy): ZoneSpec[] {
  return [
    { id: 'all', label: t.explore2ZoneAll, radiusKm: 8 },
    { id: 'station_rd', label: t.explore2ZoneStation, radiusKm: 4 },
    { id: 'marble_mandi', label: t.explore2ZoneMandi, radiusKm: 5 },
    { id: 'gunawati', label: t.explore2ZoneGunawati, radiusKm: 5 },
    { id: 'borawar', label: t.explore2ZoneBorawar, radiusKm: 7 },
  ];
}

/** Label for a zone id, translated. Used anywhere a zone is named on its own. */
export function zoneLabel(t: ExploreCopy, id: ZoneSpec['id']): string {
  switch (id) {
    case 'all':
      return t.explore2ZoneAll;
    case 'station_rd':
      return t.explore2ZoneStation;
    case 'marble_mandi':
      return t.explore2ZoneMandi;
    case 'gunawati':
      return t.explore2ZoneGunawati;
    case 'borawar':
      return t.explore2ZoneBorawar;
    default: {
      const never: never = id;
      return String(never);
    }
  }
}

// ── Zaff Move ────────────────────────────────────────────────────────────────

/**
 * The rate card, in whole rupees.
 *
 * `fromInr` is the honest floor: a City Bike *starts* at ₹25 and the range in
 * `moveQuote` is what the customer is actually shown. Quoting a single number for a
 * route that crosses the bypass would be a promise the meter cannot keep.
 *
 * The numbers are the v3 rate card (ZAFF-IT Explore master spec §3.3): "Base ₹25
 * (2 km), ₹7/km" means the first two kilometres are inside the base and only the
 * distance beyond them is charged. `baseKmIncluded` carries that so `moveQuote`
 * bills the same way the card reads.
 *
 * Pharmacy delivery is the one promise the repo states in absolute terms (25–30
 * minutes, every locale). The seed rows come from the dictionary rather than each
 * card inventing its own window — a listing that says 20 minutes makes the promise
 * a lottery.
 *
 * `capacityLabel` and `etaLabel` are units, not sentences — "750 kg" and "12–18 min"
 * read the same in every language on purpose.
 */
export function vehicles(t: ExploreCopy): VehicleOption[] {
  return [
    {
      id: 'city_bike',
      title: t.explore2MoveCityBike,
      subtitle: t.explore2MoveCityBikeSub,
      fromInr: 25,
      baseKmIncluded: 2,
      capacityLabel: '20 kg',
      etaLabel: '4–7 min',
      isHeavyLogistics: false,
      glyph: 'bike',
    },
    {
      id: 'auto_sawari',
      title: t.explore2MoveAuto,
      subtitle: t.explore2MoveAutoSub,
      fromInr: 40,
      baseKmIncluded: 2,
      capacityLabel: '3 riders',
      etaLabel: '5–9 min',
      isHeavyLogistics: false,
      glyph: 'auto',
    },
    {
      id: 'chhota_hathi',
      title: t.explore2MoveChhotaHathi,
      subtitle: t.explore2MoveChhotaHathiSub,
      fromInr: 180,
      baseKmIncluded: 3,
      capacityLabel: '750–1,000 kg',
      etaLabel: '12–18 min',
      isHeavyLogistics: false,
      glyph: 'truck',
    },
    {
      id: 'parcel',
      title: t.explore2MoveParcel,
      subtitle: t.explore2MoveParcelSub,
      fromInr: 29,
      baseKmIncluded: 2,
      capacityLabel: '15 kg',
      etaLabel: '10–15 min',
      isHeavyLogistics: false,
      glyph: 'parcel',
    },
    {
      id: 'hydra_crane',
      title: t.explore2MoveCrane,
      subtitle: t.explore2MoveCraneSub,
      fromInr: 1200,
      baseKmIncluded: 3,
      capacityLabel: '1–10 ton',
      etaLabel: '30–45 min',
      isHeavyLogistics: true,
      glyph: 'crane',
    },
  ];
}

// ── Zaff Pros ────────────────────────────────────────────────────────────────

export function serviceCategories(t: ExploreCopy): ServiceCategory[] {
  return [
    {
      id: 'ac_repair',
      title: t.explore2ProsAc,
      fromInr: 249,
      visitInr: 99,
      feeTemplate: t.explore2ProsFeeAc,
      insured: true,
    },
    {
      id: 'electrician',
      title: t.explore2ProsElectrician,
      fromInr: 149,
      visitInr: 49,
      feeTemplate: t.explore2ProsFeeElectrician,
      insured: true,
    },
    {
      id: 'plumber',
      title: t.explore2ProsPlumber,
      fromInr: 149,
      visitInr: 49,
      feeTemplate: t.explore2ProsFeePlumber,
      insured: true,
    },
    {
      id: 'wifi_fiber',
      title: t.explore2ProsWifi,
      fromInr: 199,
      visitInr: 0,
      feeTemplate: t.explore2ProsFeeWifi,
      insured: true,
    },
    {
      id: 'ro_purifier',
      title: t.explore2ProsRo,
      fromInr: 199,
      visitInr: 99,
      feeTemplate: t.explore2ProsFeeRo,
      insured: true,
    },
    {
      id: 'carpenter',
      title: t.explore2ProsCarpenter,
      fromInr: 199,
      visitInr: 99,
      feeTemplate: t.explore2ProsFeeCarpenter,
      insured: true,
    },
    {
      id: 'marble_machinery',
      title: t.explore2ProsMachine,
      fromInr: 499,
      visitInr: 149,
      feeTemplate: t.explore2ProsFeeMachine,
      insured: true,
    },
  ];
}

/**
 * The karigars.
 *
 * Names are role labels, not people: `AC & Cooling • Makrana Bypass` describes a real
 * kind of business without attaching a made-up person, a made-up face and a made-up
 * distance to it. The founder's reference design showed one named technician with a
 * photo; that is one card in the design, and inventing six more would be the exact
 * thing the spec forbids.
 */
export function karigars(t: ExploreCopy): KarigarProfile[] {
  return [
    {
      id: 'kar_ac_bypass',
      name: t.explore2KarAcName,
      kind: 'ac_repair',
      roleLabel: t.explore2KarAcRole,
      handlesLabel: t.explore2KarAcHandles,
      zone: 'station_rd',
      zoneLabel: zoneLabel(t, 'station_rd'),
      distanceKm: 1.2,
      verified: true,
      insured: true,
      visitFeeInr: 99,
      etaLabel: t.explore2EtaSameDay,
      availableNow: true,
      openState: { kind: 'open', label: t.explore2OpenToday },
    },
    {
      id: 'kar_elec_station',
      name: t.explore2KarElecName,
      kind: 'electrician',
      roleLabel: t.explore2KarElecRole,
      handlesLabel: t.explore2KarElecHandles,
      zone: 'station_rd',
      zoneLabel: zoneLabel(t, 'station_rd'),
      distanceKm: 0.8,
      verified: true,
      insured: true,
      visitFeeInr: 49,
      etaLabel: t.explore2Eta20to30,
      availableNow: true,
      openState: { kind: 'open', label: t.explore2AvailableNowShort },
    },
    {
      id: 'kar_plumb_borawar',
      name: t.explore2KarPlumbName,
      kind: 'plumber',
      roleLabel: t.explore2KarPlumbRole,
      handlesLabel: t.explore2KarPlumbHandles,
      zone: 'borawar',
      zoneLabel: zoneLabel(t, 'borawar'),
      distanceKm: 2.1,
      verified: true,
      insured: true,
      visitFeeInr: 49,
      etaLabel: t.explore2EtaToday,
      availableNow: false,
      openState: { kind: 'closed', label: t.explore2BusyNow, reopens: t.explore2Reopens4 },
    },
    {
      id: 'kar_machine_mandi',
      name: t.explore2KarMachineName,
      kind: 'marble_machinery',
      roleLabel: t.explore2KarMachineRole,
      handlesLabel: t.explore2KarMachineHandles,
      zone: 'marble_mandi',
      zoneLabel: zoneLabel(t, 'marble_mandi'),
      distanceKm: 1.6,
      verified: true,
      insured: true,
      visitFeeInr: 149,
      etaLabel: t.explore2EtaSameDay,
      availableNow: true,
      openState: { kind: 'open', label: t.explore2AvailableNowShort },
    },
    {
      id: 'kar_ro_gunawati',
      name: t.explore2KarRoName,
      kind: 'ro_purifier',
      roleLabel: t.explore2KarRoRole,
      handlesLabel: t.explore2KarRoHandles,
      zone: 'gunawati',
      zoneLabel: zoneLabel(t, 'gunawati'),
      distanceKm: 3.4,
      verified: true,
      insured: true,
      visitFeeInr: 99,
      etaLabel: t.explore2EtaTomorrow,
      availableNow: false,
      openState: {
        kind: 'closed',
        label: t.explore2ClosedToday,
        reopens: t.explore2ReopensTomorrow,
      },
    },
    {
      id: 'kar_carp_station',
      name: t.explore2KarCarpenterName,
      kind: 'carpenter',
      roleLabel: t.explore2KarCarpenterRole,
      handlesLabel: t.explore2KarCarpenterHandles,
      zone: 'station_rd',
      zoneLabel: zoneLabel(t, 'station_rd'),
      distanceKm: 1.1,
      verified: true,
      insured: true,
      visitFeeInr: 99,
      etaLabel: t.explore2EtaToday,
      availableNow: true,
      openState: { kind: 'open', label: t.explore2AvailableNowShort },
    },
  ];
}

// ── Zaff Meds ────────────────────────────────────────────────────────────────

export function pharmacies(t: ExploreCopy): PharmacyProfile[] {
  return [
    {
      id: 'ph_station',
      name: t.explore2PhStationName,
      zone: 'station_rd',
      zoneLabel: zoneLabel(t, 'station_rd'),
      distanceKm: 0.9,
      verified: true,
      insured: false,
      licenseLabel: t.explore2Licensed,
      supportsRxUpload: true,
      deliveryEtaLabel: t.explore2Eta25to30,
      keepsColdChain: true,
      openState: { kind: 'open', label: t.explore2OpenNowShort },
    },
    {
      id: 'ph_borawar',
      name: t.explore2PhBorawarName,
      zone: 'borawar',
      zoneLabel: zoneLabel(t, 'borawar'),
      distanceKm: 1.6,
      verified: true,
      insured: false,
      licenseLabel: t.explore2Licensed,
      supportsRxUpload: true,
      deliveryEtaLabel: t.explore2Eta25to30,
      keepsColdChain: false,
      openState: { kind: 'open', label: t.explore2OpenNowShort },
    },
    {
      id: 'ph_mandi',
      name: t.explore2PhMandiName,
      zone: 'marble_mandi',
      zoneLabel: zoneLabel(t, 'marble_mandi'),
      distanceKm: 1.9,
      verified: true,
      insured: false,
      licenseLabel: t.explore2Licensed,
      supportsRxUpload: false,
      deliveryEtaLabel: t.explore2Eta25to30,
      keepsColdChain: false,
      openState: { kind: 'closed', label: t.explore2ClosedNow, reopens: t.explore2Reopens4 },
    },
  ];
}

// ── Hub cards ────────────────────────────────────────────────────────────────

export function ecosystem(t: ExploreCopy): EcosystemCard[] {
  return [
    {
      id: 'move',
      title: t.explore2MoveTitle,
      subtitle: t.explore2EcoMoveSub,
      route: 'ZaffMove',
      glyph: 'auto',
      stateLabel: t.explore2EcoMoveState,
    },
    {
      id: 'pros',
      title: t.explore2ProsTitle,
      subtitle: t.explore2EcoProsSub,
      route: 'ZaffPros',
      glyph: 'tools',
      stateLabel: t.explore2EcoProsState,
    },
    {
      id: 'meds',
      title: t.explore2MedsTitle,
      subtitle: t.explore2EcoMedsSub,
      route: 'ZaffMeds',
      glyph: 'meds',
      stateLabel: t.explore2EcoMedsState,
    },
  ];
}

export function quickUtilities(t: ExploreCopy): QuickUtility[] {
  return [
    {
      id: 'send_parcel',
      title: t.explore2UtilParcel,
      subtitle: t.explore2UtilParcelSub,
      route: 'ZaffMove',
    },
    {
      id: 'print_xerox',
      title: t.explore2UtilPrint,
      subtitle: t.explore2UtilPrintSub,
      route: 'RequestIt',
    },
    {
      id: 'request_parchi',
      title: t.explore2UtilRequest,
      subtitle: t.explore2UtilRequestSub,
      route: 'RequestIt',
    },
  ];
}

export function localBusinesses(t: ExploreCopy): LocalBusinessCard[] {
  return [
    {
      id: 'biz_hardware',
      shopName: t.explore2BizHardwareName,
      categoryLabel: t.explore2BizHardwareCat,
      zone: 'marble_mandi',
      zoneLabel: zoneLabel(t, 'marble_mandi'),
      verified: true,
      openState: { kind: 'open', label: t.explore2BizHardwareHours },
      outletCount: 11,
    },
    {
      id: 'biz_print',
      shopName: t.explore2BizPrintName,
      categoryLabel: t.explore2BizPrintCat,
      zone: 'station_rd',
      zoneLabel: zoneLabel(t, 'station_rd'),
      verified: true,
      openState: { kind: 'open', label: t.explore2BizPrintHours },
      outletCount: 4,
    },
    {
      id: 'biz_pump',
      shopName: t.explore2BizPumpName,
      categoryLabel: t.explore2BizPumpCat,
      zone: 'gunawati',
      zoneLabel: zoneLabel(t, 'gunawati'),
      verified: true,
      openState: { kind: 'open', label: t.explore2BizPumpHours },
      outletCount: 6,
    },
    {
      id: 'biz_elec',
      shopName: t.explore2BizElecName,
      categoryLabel: t.explore2BizElecCat,
      zone: 'borawar',
      zoneLabel: zoneLabel(t, 'borawar'),
      verified: true,
      openState: { kind: 'open', label: t.explore2BizElecHours },
      outletCount: 9,
    },
  ];
}
