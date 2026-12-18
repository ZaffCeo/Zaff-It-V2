/**
 * Wiring behind the payment sheet: which rail did the customer pick, and is the
 * sheet open.
 *
 * It lives here rather than inline in the checkout screen for one blunt reason —
 * that screen is already over its line budget, and a payment decision is exactly
 * the kind of logic that deserves a name and a test of its own.
 *
 * The chosen method is kept in a ref *and* pushed to state: the place-order flow
 * starts in the same tick as the choice, so the flow must read the new value, not
 * the render it was created in. The ref is what makes that safe.
 */
import { useCallback, useRef, useState } from 'react';
import type { PaymentMethod } from './PaymentSelector';
import type { PaymentChoice } from './PaymentMethodsPage';
import { prefillForChoice } from './paymentPrefill';
import type { RazorpayPrefill } from '@/integrations/razorpay/checkout';

export function usePaymentSheetChoice(onChooseMethod: (method: PaymentMethod) => void) {
  const [open, setOpen] = useState(false);
  const pendingMethodRef = useRef<PaymentMethod | null>(null);
  /* The rail the customer chose, in Razorpay's vocabulary. Read by the place-order flow
   * in the same tick, for the same reason the method is a ref. */
  const pendingPrefillRef = useRef<RazorpayPrefill | undefined>(undefined);

  const openSheet = useCallback(() => setOpen(true), []);
  const closeSheet = useCallback(() => setOpen(false), []);

  const choose = useCallback(
    (choice: PaymentChoice) => {
      const method: PaymentMethod = choice.method === 'cod' ? 'cod' : 'razorpay';
      pendingMethodRef.current = method;
      pendingPrefillRef.current = prefillForChoice(choice);
      setOpen(false);
      onChooseMethod(method);
    },
    [onChooseMethod],
  );

  return { open, pendingMethodRef, pendingPrefillRef, openSheet, closeSheet, choose };
}
