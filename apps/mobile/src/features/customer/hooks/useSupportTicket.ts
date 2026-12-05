/**
 * Support-ticket flow.
 *
 * The second of the two sub-flows that lived inline in
 * `OrdersAndSupportScreen` (see `useOrderReturn` for the first). It owns the
 * modal's open state, five form fields and the insert — nothing about the order
 * list.
 *
 * Validation is deliberately duplicated from the server's rule (subject >= 4,
 * description >= 8) so the customer gets the message before a round trip. The
 * insert itself is still the authority.
 */
import { useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

export type TicketCategory =
  | 'order_issue'
  | 'missing_item'
  | 'payment_refund'
  | 'delivery_delay'
  | 'other';

export const TICKET_CATEGORIES: Array<{ id: TicketCategory; label: string }> = [
  { id: 'order_issue', label: 'Order Issue' },
  { id: 'missing_item', label: 'Missing Item' },
  { id: 'payment_refund', label: 'Payment / Refund' },
  { id: 'delivery_delay', label: 'Delivery Delay' },
  { id: 'other', label: 'Other' },
];

const MIN_SUBJECT = 4;
const MIN_DESCRIPTION = 8;

export type SupportTicketState = {
  modalOpen: boolean;
  open: (orderId?: string | null, category?: TicketCategory) => void;
  close: () => void;
  orderId: string | null;
  category: TicketCategory;
  setCategory: (next: TicketCategory) => void;
  subject: string;
  setSubject: (next: string) => void;
  description: string;
  setDescription: (next: string) => void;
  submitting: boolean;
  submit: () => Promise<void>;
};

type Params = {
  userId: string | null;
  /** Screen-level error channel (shown as a banner). */
  setScreenError: (message: string | null) => void;
  /** Screen-level success notice. */
  onNotice: (message: string) => void;
};

export function useSupportTicket({
  userId,
  setScreenError,
  onNotice,
}: Params): SupportTicketState {
  const [open, setOpen] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [category, setCategory] = useState<TicketCategory>('order_issue');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  /**
   * Opening the modal does not clear the form.
   *
   * That looks like a bug and is not: the screen before the extraction opened
   * it the same way, and its fields survive close/reopen until a successful
   * submit clears them (see `submit`). Resetting on open would silently discard
   * whatever the customer had already typed if they backed out to check their
   * order — a behaviour change no one asked for. `preset` is only applied when
   * a caller passes one.
   */
  const openModal = (forOrderId: string | null = null, preset?: TicketCategory) => {
    setOrderId(forOrderId);
    if (preset) setCategory(preset);
    setOpen(true);
  };

  const close = () => setOpen(false);

  const submit = async () => {
    if (subject.trim().length < MIN_SUBJECT || description.trim().length < MIN_DESCRIPTION) {
      setScreenError('Please enter a subject and brief description for your ticket.');
      return;
    }
    setSubmitting(true);
    setScreenError(null);

    try {
      if (isSupabaseConfigured() && userId !== null) {
        const { error } = await supabase.from('support_tickets').insert({
          ticket_number: `TKT-SUP-${Date.now().toString(36).toUpperCase()}`,
          user_id: userId,
          order_id: orderId,
          category,
          subject: subject.trim(),
          description: description.trim(),
          priority: 'normal',
        });
        if (error) {
          setScreenError(error.message);
          return;
        }
      }

      onNotice('Support ticket submitted. Our Makrana desk will respond shortly.');
      setOpen(false);
      setSubject('');
      setDescription('');
      setOrderId(null);
    } catch {
      setScreenError('Failed to submit support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return {
    modalOpen: open,
    open: openModal,
    close,
    orderId,
    category,
    setCategory,
    subject,
    setSubject,
    description,
    setDescription,
    submitting,
    submit,
  };
}
