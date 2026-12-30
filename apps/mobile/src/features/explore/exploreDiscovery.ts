/**
 * Pure discovery engine for Explore v3 — lens filtering, town pulse windows,
 * multi-vertical search matching, and viral invite copy generation.
 *
 * Kept React-free so Node tests can prove every discovery rule without mocking
 * the renderer.
 */

import { formatINR } from '@zaff-it/shared/money';
import type { ExploreCopy } from './exploreSeed.ts';

export type ExploreLens = 'all' | 'rides_parcel' | 'pros_repair' | 'food_care' | 'buy_sell_stay';

export type ExploreVerticalRoute =
  'ZaffMove' | 'ZaffPros' | 'ZaffMeds' | 'Food' | 'ReUse' | 'Property' | 'Laundry' | 'Services';

export type ExploreVerticalTone = 'gold' | 'mint' | 'amber' | 'cream';

export interface ExploreVerticalCard {
  id: string;
  route: ExploreVerticalRoute;
  lens: Exclude<ExploreLens, 'all'>;
  title: string;
  subtitle: string;
  badgeText: string;
  tone: ExploreVerticalTone;
  keywords: string;
  featured?: boolean;
}

export interface ExploreErrandAction {
  id: string;
  route: 'ZaffMove' | 'RequestIt' | 'ZaffMeds' | 'ZaffyChat';
  title: string;
  subtitle: string;
  keywords: string;
}

export type TownPulseWindow = 'morning' | 'midday' | 'evening' | 'night';

export interface TownPulseSummary {
  window: TownPulseWindow;
  headline: string;
  openCount: number;
}

export const EXPLORE_INVITE_REWARD_PAISE = 5000;

export function exploreLenses(t: ExploreCopy): Array<{ id: ExploreLens; label: string }> {
  return [
    { id: 'all', label: t.explore3LensAll },
    { id: 'rides_parcel', label: t.explore3LensRides },
    { id: 'pros_repair', label: t.explore3LensPros },
    { id: 'food_care', label: t.explore3LensFood },
    { id: 'buy_sell_stay', label: t.explore3LensMarket },
  ];
}

export function buildExploreVerticals(t: ExploreCopy, openKarigars: number): ExploreVerticalCard[] {
  const minMoveAmount = formatINR(2500, { trimZeros: true });
  return [
    {
      id: 'move',
      route: 'ZaffMove',
      lens: 'rides_parcel',
      title: t.explore2MoveTitle,
      subtitle: t.explore2EcoMoveSub,
      badgeText: t.explore3MoveFrom.replace('{amount}', minMoveAmount),
      tone: 'gold',
      featured: true,
      keywords: 'ride auto bike parcel crane courier move delivery sawari',
    },
    {
      id: 'food',
      route: 'Food',
      lens: 'food_care',
      title: t.explore3FoodTitle,
      subtitle: t.explore3FoodSub,
      badgeText: t.explore3FoodTag,
      tone: 'amber',
      keywords: 'food restaurant thali biryani snacks lunch dinner kitchen khana',
    },
    {
      id: 'pros',
      route: 'ZaffPros',
      lens: 'pros_repair',
      title: t.explore2ProsTitle,
      subtitle: t.explore2EcoProsSub,
      badgeText: t.explore3PulseOpenPill.replace('{n}', String(openKarigars)),
      tone: 'cream',
      keywords: 'karigar plumber electrician carpenter ac repair ro purifier mistri',
    },
    {
      id: 'meds',
      route: 'ZaffMeds',
      lens: 'food_care',
      title: t.explore2MedsTitle,
      subtitle: t.explore2EcoMedsSub,
      badgeText: t.explore2Licensed,
      tone: 'mint',
      keywords: 'medicine pharmacy rx tablet doctor health dawai medical store',
    },
    {
      id: 'reuse',
      route: 'ReUse',
      lens: 'buy_sell_stay',
      title: t.explore3ReuseTitle,
      subtitle: t.explore3ReuseSub,
      badgeText: t.explore3LensMarket,
      tone: 'amber',
      keywords: 'reuse secondhand used buy sell phone bike furniture preloved',
    },
    {
      id: 'property',
      route: 'Property',
      lens: 'buy_sell_stay',
      title: t.explore3PropertyTitle,
      subtitle: t.explore3PropertySub,
      badgeText: t.explore3LensMarket,
      tone: 'cream',
      keywords: 'property rent house room plot shop commercial pg kiraya',
    },
    {
      id: 'laundry',
      route: 'Laundry',
      lens: 'pros_repair',
      title: t.explore3LaundryTitle,
      subtitle: t.explore3LaundrySub,
      badgeText: t.explore2EtaToday,
      tone: 'mint',
      keywords: 'laundry wash press iron dryclean clothes dhobi kapde',
    },
    {
      id: 'services',
      route: 'Services',
      lens: 'pros_repair',
      title: t.explore3ServicesTitle,
      subtitle: t.explore3ServicesSub,
      badgeText: t.explore2Services,
      tone: 'cream',
      keywords: 'marble polish custom job quote contractor painter carpenter',
    },
  ];
}

export function buildExploreErrands(t: ExploreCopy): ExploreErrandAction[] {
  return [
    {
      id: 'parcel',
      route: 'ZaffMove',
      title: t.explore2UtilParcel,
      subtitle: t.explore2UtilParcelSub,
      keywords: 'parcel courier box delivery',
    },
    {
      id: 'print',
      route: 'RequestIt',
      title: t.explore2UtilPrint,
      subtitle: t.explore2UtilPrintSub,
      keywords: 'print xerox photocopy document pdf',
    },
    {
      id: 'parchi',
      route: 'RequestIt',
      title: t.explore2UtilRequest,
      subtitle: t.explore2UtilRequestSub,
      keywords: 'parchi handwritten list custom request anything',
    },
    {
      id: 'rx',
      route: 'ZaffMeds',
      title: t.explore2RxUpload,
      subtitle: t.explore2Eta25to30,
      keywords: 'prescription rx medicine tablet upload',
    },
    {
      id: 'zaffy',
      route: 'ZaffyChat',
      title: t.explore3ZaffyChip,
      subtitle: t.explore2Sub,
      keywords: 'zaffy ai help voice search chat',
    },
  ];
}

export function filterExploreVerticals(
  cards: readonly ExploreVerticalCard[],
  lens: ExploreLens,
  query: string,
): ExploreVerticalCard[] {
  const q = query.trim().toLowerCase();
  return cards.filter((c) => {
    if (lens !== 'all' && c.lens !== lens) return false;
    if (!q) return true;
    const text = `${c.title} ${c.subtitle} ${c.badgeText} ${c.keywords}`.toLowerCase();
    return text.includes(q);
  });
}

export function filterExploreErrands(
  items: readonly ExploreErrandAction[],
  query: string,
): ExploreErrandAction[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) =>
    `${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase().includes(q),
  );
}

export function resolveTownPulse(
  hourIst: number,
  openKarigars: number,
  openPharmacies: number,
  t: ExploreCopy,
): TownPulseSummary {
  const normalizedHour = ((Math.floor(hourIst) % 24) + 24) % 24;
  const openCount = Math.max(0, openKarigars) + Math.max(0, openPharmacies);

  if (normalizedHour >= 5 && normalizedHour < 11) {
    return { window: 'morning', headline: t.explore3PulseMorning, openCount };
  }
  if (normalizedHour >= 11 && normalizedHour < 17) {
    return { window: 'midday', headline: t.explore3PulseMidday, openCount };
  }
  if (normalizedHour >= 17 && normalizedHour < 22) {
    return { window: 'evening', headline: t.explore3PulseEvening, openCount };
  }
  return { window: 'night', headline: t.explore3PulseNight, openCount };
}

export function currentIstHour(now: Date = new Date()): number {
  const istMillis = now.getTime() + 330 * 60 * 1000;
  return new Date(istMillis).getUTCHours();
}

export function buildExploreShareMessage(t: ExploreCopy, code: string = 'MAKRANA50'): string {
  const amount = formatINR(EXPLORE_INVITE_REWARD_PAISE, { trimZeros: true });
  return t.explore3ViralShareMsg.replace('{code}', code).replace('{amount}', amount);
}
