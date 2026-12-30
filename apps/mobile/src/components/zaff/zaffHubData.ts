import type Ionicons from '@expo/vector-icons/Ionicons';
import type { TranslationKey } from '@/i18n/types';
import type { CustomerStackParamList } from '@/navigation/types';

export type ZaffHubIonicon = keyof typeof Ionicons.glyphMap;

export type ZaffHubDestination =
  | { kind: 'route'; route: 'ShopByCategory'; params: CustomerStackParamList['ShopByCategory'] }
  | { kind: 'route'; route: 'CategoryDeepDive'; params: CustomerStackParamList['CategoryDeepDive'] }
  | { kind: 'route'; route: 'UniversalSearch'; params: CustomerStackParamList['UniversalSearch'] }
  | { kind: 'route'; route: 'RequestIt'; params: CustomerStackParamList['RequestIt'] }
  | { kind: 'route'; route: 'ZaffPros'; params: CustomerStackParamList['ZaffPros'] }
  | { kind: 'route'; route: 'ZaffMove' }
  | { kind: 'route'; route: 'ZaffMeds' }
  | { kind: 'route'; route: 'Services' }
  | { kind: 'route'; route: 'Food' }
  | { kind: 'route'; route: 'ReUse' }
  | { kind: 'route'; route: 'Property' }
  | { kind: 'route'; route: 'Invite' }
  | { kind: 'route'; route: 'ZaffyChat'; params: CustomerStackParamList['ZaffyChat'] }
  | { kind: 'partner' }
  | { kind: 'account' };

export interface ZaffHubQuickChip {
  id: string;
  icon: ZaffHubIonicon;
  labelKey: TranslationKey;
  highlight?: boolean;
  destination: ZaffHubDestination;
}

export type ZaffHubTileTone = 'neutral' | 'mint' | 'amber' | 'gold';

export interface ZaffHubServiceTile {
  id: string;
  icon: ZaffHubIonicon;
  titleKey: TranslationKey;
  subKey: TranslationKey;
  tone: ZaffHubTileTone;
  destination: ZaffHubDestination;
}

export const ZAFF_HUB_INVITE_REWARD_PAISE = 5000;

export const ZAFF_HUB_QUICK_CHIPS: readonly ZaffHubQuickChip[] = [
  {
    id: 'print',
    icon: 'print-outline',
    labelKey: 'zaffHubChipPrint',
    highlight: true,
    destination: {
      kind: 'route',
      route: 'RequestIt',
      params: { initialRequest: 'Xerox / Printout' },
    },
  },
  {
    id: 'electrician',
    icon: 'flash-outline',
    labelKey: 'zaffHubChipElectrician',
    destination: { kind: 'route', route: 'ZaffPros', params: { kind: 'electrician' } },
  },
  {
    id: 'plumber',
    icon: 'construct-outline',
    labelKey: 'zaffHubChipPlumber',
    destination: { kind: 'route', route: 'ZaffPros', params: { kind: 'plumber' } },
  },
  {
    id: 'milk',
    icon: 'cafe-outline',
    labelKey: 'zaffHubChipMilk',
    destination: { kind: 'route', route: 'UniversalSearch', params: { initialQuery: 'Milk' } },
  },
  {
    id: 'ac_repair',
    icon: 'snow-outline',
    labelKey: 'zaffHubChipAcRepair',
    destination: { kind: 'route', route: 'ZaffPros', params: { kind: 'ac_repair' } },
  },
  {
    id: 'medicine',
    icon: 'medical-outline',
    labelKey: 'zaffHubChipMedicine',
    destination: { kind: 'route', route: 'ZaffMeds' },
  },
  {
    id: 'water',
    icon: 'water-outline',
    labelKey: 'zaffHubChipWaterCan',
    destination: { kind: 'route', route: 'UniversalSearch', params: { initialQuery: 'Water' } },
  },
  {
    id: 'gas_key',
    icon: 'flame-outline',
    labelKey: 'zaffHubChipGasKey',
    destination: {
      kind: 'route',
      route: 'RequestIt',
      params: { initialRequest: 'Gas / Key' },
    },
  },
] as const;

export const ZAFF_HUB_SERVICES: readonly ZaffHubServiceTile[] = [
  {
    id: 'grocery',
    icon: 'basket-outline',
    titleKey: 'zaffHubSvcGrocery',
    subKey: 'zaffHubSvcGrocerySub',
    tone: 'mint',
    destination: { kind: 'route', route: 'CategoryDeepDive', params: { category: 'Groceries' } },
  },
  {
    id: 'food',
    icon: 'restaurant-outline',
    titleKey: 'zaffHubSvcFood',
    subKey: 'zaffHubSvcFoodSub',
    tone: 'amber',
    destination: { kind: 'route', route: 'Food' },
  },
  {
    id: 'move',
    icon: 'car-outline',
    titleKey: 'zaffHubSvcMove',
    subKey: 'zaffHubSvcMoveSub',
    tone: 'neutral',
    destination: { kind: 'route', route: 'ZaffMove' },
  },
  {
    id: 'services',
    icon: 'construct-outline',
    titleKey: 'zaffHubSvcServices',
    subKey: 'zaffHubSvcServicesSub',
    tone: 'neutral',
    destination: { kind: 'route', route: 'Services' },
  },
  {
    id: 'reuse',
    icon: 'refresh-outline',
    titleKey: 'zaffHubSvcReUse',
    subKey: 'zaffHubSvcReUseSub',
    tone: 'mint',
    destination: { kind: 'route', route: 'ReUse' },
  },
  {
    id: 'property',
    icon: 'home-outline',
    titleKey: 'zaffHubSvcProperty',
    subKey: 'zaffHubSvcPropertySub',
    tone: 'neutral',
    destination: { kind: 'route', route: 'Property' },
  },
  {
    id: 'resha',
    icon: 'diamond-outline',
    titleKey: 'zaffHubSvcResha',
    subKey: 'zaffHubSvcReshaSub',
    tone: 'amber',
    destination: { kind: 'route', route: 'CategoryDeepDive', params: { category: 'Burqa' } },
  },
  {
    id: 'zaff_co',
    icon: 'shirt-outline',
    titleKey: 'zaffHubSvcZaffCo',
    subKey: 'zaffHubSvcZaffCoSub',
    tone: 'neutral',
    destination: { kind: 'route', route: 'ShopByCategory', params: { tier: 'same-day' } },
  },
  {
    id: 'partner',
    icon: 'storefront-outline',
    titleKey: 'zaffHubSvcPartner',
    subKey: 'zaffHubSvcPartnerSub',
    tone: 'gold',
    destination: { kind: 'partner' },
  },
] as const;
