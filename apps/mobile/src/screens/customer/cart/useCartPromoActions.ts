/**
 * Promo apply/remove + address-book press for the cart screen.
 *
 * Extracted from `CartCheckoutScreen` under the structure budget
 * (scripts/check-structure.mjs) — the screen owns state, these own the
 * actions. The wording, the threshold and the saving all come from
 * `cartPromo`, which is what actually applies the discount locally;
 * retyping them here is how the feedback ends up disagreeing with the bill.
 */
import { useCallback, useRef } from 'react';
import {
  computeLocalCartTotalsPaise,
  useAppStore,
  type CartItem,
  type MakranaZoneInfo,
} from '@/store/useAppStore';
import { isSupabaseConfigured, SUPABASE_FUNCTIONS_URL, supabase } from '@/core/api/supabase';
import { getTranslation } from '@/i18n';
import {
  formatCouponRpcFeedback,
  promoFeedback as promoFeedbackFor,
  type ValidateCouponRpcResult,
} from './cartPromo';

export interface CartPreviewResponse {
  subtotal_paise?: number;
  delivery_fee_paise?: number;
  handling_fee_paise?: number;
  discount_paise?: number;
  grand_total_paise?: number;
  launch_coupon?: string | null;
  wallet?: { balance_coins?: number; usable_coins?: number; usable_paise?: number };
  items?: Array<{
    product_id: string;
    name: string;
    quantity: number;
    unit_price_paise: number;
    mrp_paise: number;
    in_stock: boolean;
    available_to_sell: number;
    max_qty_per_order: number;
  }>;
  promo_error?: string;
  error?: { message?: string; code?: string };
}

export async function postCheckoutCartPreview(
  token: string,
  payload: {
    store_id: string;
    address_id: string | null;
    coupon_code: string | null;
    use_wallet: boolean;
    items: Array<{ product_id: string; quantity: number }>;
  },
): Promise<{ ok: boolean; json: CartPreviewResponse }> {
  const response = await fetch(`${SUPABASE_FUNCTIONS_URL}/cart-preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = (await response.json()) as CartPreviewResponse;
  return { ok: response.ok, json };
}

export function useCartPromoActions(deps: {
  promoInput: string;
  cartItems: CartItem[];
  zone: MakranaZoneInfo;
  setPromoInput: (value: string) => void;
  setPromoCode: (code: string | null) => void;
  setPromoFeedback: (value: string | null) => void;
}) {
  const { promoInput, cartItems, zone, setPromoInput, setPromoCode, setPromoFeedback } = deps;
  const seqRef = useRef(0);

  const handleApplyPromo = useCallback(() => {
    const cleaned = promoInput.trim().toUpperCase();
    const seq = ++seqRef.current;
    if (cleaned.length === 0) {
      setPromoCode(null);
      setPromoFeedback(null);
      return;
    }
    setPromoCode(cleaned);
    const base = computeLocalCartTotalsPaise(cartItems, zone);
    if (!isSupabaseConfigured()) {
      setPromoFeedback(promoFeedbackFor({ code: cleaned, subtotalPaise: base.subtotalPaise }));
      return;
    }
    setPromoFeedback(promoFeedbackFor({ code: cleaned }));
    const state = useAppStore.getState();
    if (!state.userId) return;
    const t = getTranslation(state.language);
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('validate_coupon', {
          p_code: cleaned,
          p_order_paise: Math.max(1, base.subtotalPaise),
        });
        if (seq !== seqRef.current || error || !data) return;
        const outcome = formatCouponRpcFeedback(data as ValidateCouponRpcResult, cleaned, t);
        if (!outcome.valid) {
          setPromoCode(null);
        }
        setPromoFeedback(outcome.message);
      } catch {
        /* preview call on CartCheckoutScreen retries server validation */
      }
    })();
  }, [promoInput, cartItems, zone, setPromoCode, setPromoFeedback]);

  const handleRemovePromo = useCallback(() => {
    seqRef.current += 1;
    setPromoInput('');
    setPromoCode(null);
    setPromoFeedback(null);
  }, [setPromoInput, setPromoCode, setPromoFeedback]);

  return { handleApplyPromo, handleRemovePromo };
}

/**
 * AddressBook lives in the PARENT customer stack (this screen is a tab) —
 * the old tab-level route check always failed and fell back to a hard-coded
 * address id (AUDIT H16). Navigate via the parent stack.
 */
export function useAddressBookPress(
  navigation: { getParent: () => { navigate: (name: never) => void } | null | undefined },
  setErrorMsg: (message: string | null) => void,
) {
  return useCallback(() => {
    const parent = navigation.getParent() as { navigate: (name: never) => void } | undefined;
    if (parent?.navigate) {
      parent.navigate('AddressBook' as never);
      return;
    }
    setErrorMsg('Address book unavailable. Restart the app and try again.');
  }, [navigation, setErrorMsg]);
}
