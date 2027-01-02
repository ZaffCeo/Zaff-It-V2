import type Ionicons from '@expo/vector-icons/Ionicons';
import type { TranslationDictionary } from '@/i18n';
import type { ZaffyPendingMemory, ZaffyProposal } from '@/integrations/ai/zaffy';
import type { CustomerStackParamList } from '@/navigation/types';

export const NAVIGABLE: Record<
  string,
  { screen: keyof CustomerStackParamList; params?: Record<string, unknown>; label: string }
> = {
  home: { screen: 'CustomerTabs', params: { screen: 'HomeTab' }, label: 'Home' },
  search: { screen: 'UniversalSearch', label: 'Search' },
  basket: { screen: 'CustomerTabs', params: { screen: 'CartTab' }, label: 'Basket' },
  orders: { screen: 'CustomerTabs', params: { screen: 'TrackingTab' }, label: 'Orders' },
  wallet: { screen: 'Wallet', label: 'Wallet' },
  services: { screen: 'Services', label: 'Services' },
  request_item: { screen: 'RequestIt', label: 'RequestIt' },
  reuse: { screen: 'ReUse', label: 'ReUse' },
};

export interface ChatBubble {
  id: string;
  kind: 'user' | 'assistant' | 'tool' | 'error' | 'system' | 'memory';
  text: string;
  tools?: Array<{ tool: string; ok: boolean; write: boolean }>;
  proposals?: ZaffyProposal[];
  degraded?: boolean;
  memory?: ZaffyPendingMemory;
  memoryResolved?: 'approved' | 'deleted';
}

export const PERSONALITY_ICON: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  merchant: 'storefront-outline',
  complaints: 'heart-outline',
  serious: 'heart-outline',
  payments: 'card-outline',
  professional: 'bag-handle-outline',
};

export function personalityLabel(personality: string, t: TranslationDictionary): string {
  switch (personality) {
    case 'merchant':
      return t.zaffyModeMerchant;
    case 'complaints':
    case 'serious':
      return t.zaffyModeCare;
    case 'payments':
      return t.zaffyModePayments;
    case 'professional':
      return t.zaffyModeShopping;
    default:
      return t.zaffyModeChat;
  }
}

export function proposalTitle(p: ZaffyProposal, t: TranslationDictionary): string {
  switch (p.action_type) {
    case 'place_order': {
      const pm = String((p.action_payload as { payment_method?: string }).payment_method ?? 'cod');
      return pm === 'razorpay' ? t.zaffyActionPlaceOnline : t.zaffyActionPlaceCod;
    }
    case 'update_product_price':
      return t.zaffyActionProductPrice;
    case 'update_stock':
      return t.zaffyActionStock;
    case 'update_shop_availability':
      return t.zaffyActionShopOpen;
    case 'bulk_update_stock':
      return t.zaffyActionStockBulk;
    default:
      return t.zaffyActionConfirm;
  }
}
