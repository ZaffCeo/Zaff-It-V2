/**
 * Promo apply/remove + address-book press for the cart screen.
 *
 * Extracted from `CartCheckoutScreen` under the structure budget
 * (scripts/check-structure.mjs) — the screen owns state, these own the
 * actions. The wording, the threshold and the saving all come from
 * `cartPromo`, which is what actually applies the discount locally;
 * retyping them here is how the feedback ends up disagreeing with the bill.
 */
import { useCallback } from 'react';
import {
  computeLocalCartTotalsPaise,
  type CartItem,
  type MakranaZoneInfo,
} from '@/store/useAppStore';
import { isSupabaseConfigured } from '@/core/api/supabase';
import { promoFeedback as promoFeedbackFor } from './cartPromo';

export function useCartPromoActions(deps: {
  promoInput: string;
  cartItems: CartItem[];
  zone: MakranaZoneInfo;
  setPromoInput: (value: string) => void;
  setPromoCode: (code: string | null) => void;
  setPromoFeedback: (value: string | null) => void;
}) {
  const { promoInput, cartItems, zone, setPromoInput, setPromoCode, setPromoFeedback } = deps;

  const handleApplyPromo = useCallback(() => {
    const cleaned = promoInput.trim().toUpperCase();
    if (cleaned.length === 0) {
      setPromoCode(null);
      setPromoFeedback(null);
      return;
    }
    setPromoCode(cleaned);
    if (!isSupabaseConfigured()) {
      const base = computeLocalCartTotalsPaise(cartItems, zone);
      setPromoFeedback(promoFeedbackFor({ code: cleaned, subtotalPaise: base.subtotalPaise }));
    } else {
      setPromoFeedback(promoFeedbackFor({ code: cleaned }));
    }
  }, [promoInput, cartItems, zone, setPromoCode, setPromoFeedback]);

  const handleRemovePromo = useCallback(() => {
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
