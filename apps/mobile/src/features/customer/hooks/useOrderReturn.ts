/**
 * Return-request flow for one order.
 *
 * Extracted from `OrdersAndSupportScreen`. The screen carried two complete
 * sub-flows inline — return requests and support tickets — each with its own
 * modal, its own six-to-nine pieces of state and its own RPC. Together they were
 * roughly 530 of the screen's 1,878 lines and had nothing to do with the order
 * list around them.
 *
 * The server is the authority: `request_order_return` (048) validates the window
 * and enforces one open request per order. This hook only mirrors the result and
 * turns the server's message into something the customer sees.
 */
import { useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

export type ReturnReason =
  'damaged' | 'wrong_item' | 'missing_item' | 'quality' | 'not_as_described' | 'late' | 'other';

/**
 * The reasons the modal renders. Labels are customer-facing copy and are
 * unchanged from before the extraction.
 *
 * This list must stay in step with `request_order_return` (052), whose
 * validation is `v_reason NOT IN (...)`. Drop one here and the server still
 * accepts it; add one here that the server does not know and the request fails
 * at submit time with "Invalid return reason".
 */
export const RETURN_REASONS: Array<{ id: ReturnReason; label: string }> = [
  { id: 'damaged', label: 'Damaged / broken' },
  { id: 'wrong_item', label: 'Wrong item' },
  { id: 'missing_item', label: 'Item missing' },
  { id: 'quality', label: 'Poor quality' },
  { id: 'not_as_described', label: 'Not as described' },
  { id: 'late', label: 'Very late' },
  { id: 'other', label: 'Other' },
];

/**
 * The order the modal is open for. Just enough of `OrderRecord` to render the
 * modal's summary line — deliberately not the whole record, so the hook does not
 * depend on the screen's order type.
 */
export type ReturnTargetOrder = {
  id: string;
  order_number: string;
  total_paise?: number;
  created_at?: string;
};

export type ReturnTarget = ReturnTargetOrder | null;

export type OrderReturnState = {
  /** The order the modal is open for, or null when closed. */
  order: ReturnTarget;
  openFor: (order: ReturnTargetOrder) => void;
  close: () => void;
  modalOpen: boolean;
  reason: ReturnReason;
  setReason: (next: ReturnReason) => void;
  description: string;
  setDescription: (next: string) => void;
  error: string | null;
  submitting: boolean;
  submit: () => Promise<void>;
};

type Params = {
  userId: string | null;
  /** Records the request locally so the badge updates without a refetch. */
  onRequested: (orderId: string) => void;
  /** Screen-level notice used for the success message. */
  onNotice: (message: string) => void;
};

export function useOrderReturn({ userId, onRequested, onNotice }: Params): OrderReturnState {
  const [order, setOrder] = useState<ReturnTarget>(null);
  const [reason, setReason] = useState<ReturnReason>('damaged');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const openFor = (next: ReturnTargetOrder) => {
    setOrder(next);
    setReason('damaged');
    setDescription('');
    setError(null);
  };

  const close = () => setOrder(null);

  const submit = async () => {
    if (order === null) return;
    setSubmitting(true);
    setError(null);
    try {
      if (isSupabaseConfigured() && userId !== null) {
        const { data, error: rpcError } = await supabase.rpc('request_order_return', {
          p_order_id: order.id,
          p_reason: reason,
          p_description: description.trim() || null,
        });
        if (rpcError) {
          // 048 RPC messages are already user-facing Hinglish — surface them.
          setError(rpcError.message);
          return;
        }
        const res = (data ?? {}) as { ok?: boolean };
        if (!res.ok) {
          setError('Return request failed. Please try again.');
          return;
        }
      }
      onRequested(order.id);
      onNotice(
        `Return request bhej diya — ${order.order_number}. Merchant/admin jald decide karega.`,
      );
      setOrder(null);
      setDescription('');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return {
    order,
    openFor,
    close,
    modalOpen: order !== null,
    reason,
    setReason,
    description,
    setDescription,
    error,
    submitting,
    submit,
  };
}
