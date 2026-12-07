/**
 * State for the COD appeal sheet.
 *
 * Lives with the other customer hooks rather than in the screen because the
 * screen is already over its structure budget, and because the rule it encodes
 * deserves to be readable on its own:
 *
 * **an appeal is a request for review, not a self-service unlock.**
 *
 * A successful submission therefore does NOT re-enable Cash on Delivery. The
 * restriction stands until an admin calls `resolve_review`, which is admin-only
 * in the database. If this hook ever flipped a local `codAvailable` flag on
 * submit, the appeal would be theatre — and the customer would learn that
 * pressing the button is the way back in, which is worse than no appeal at all.
 */
import { useCallback, useState } from 'react';

import type { AppealResult } from './useShieldCodStatus';

export interface CodAppealState {
  visible: boolean;
  message: string;
  feedback: string | null;
  sending: boolean;
  open: () => void;
  close: () => void;
  changeMessage: (value: string) => void;
  submit: () => Promise<void>;
}

export function useCodAppeal(
  fileAppeal: (orderId: string | null, message: string) => Promise<AppealResult>,
): CodAppealState {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const open = useCallback(() => {
    setVisible(true);
    setFeedback(null);
  }, []);

  const close = useCallback(() => {
    setVisible(false);
    setFeedback(null);
  }, []);

  const changeMessage = useCallback((value: string) => {
    setMessage(value);
    setFeedback(null);
  }, []);

  const submit = useCallback(async () => {
    setSending(true);
    setFeedback(null);
    try {
      const result = await fileAppeal(null, message);
      setFeedback(result.message);
      if (result.ok) {
        setMessage('');
      }
    } finally {
      setSending(false);
    }
  }, [fileAppeal, message]);

  return { visible, message, feedback, sending, open, close, changeMessage, submit };
}

export default useCodAppeal;
