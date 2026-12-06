/**
 * Profile-name editing: the 2-free-changes-then-30-day-cooldown flow.
 *
 * This lived inline in `AccountComplianceScreen` next to the wallet, the legal
 * modals, the persona switcher and the delete-account flow — four unrelated
 * concerns in one 1,970-line file. The name flow is self-contained: it owns six
 * pieces of state and exactly one async command, and nothing else in the screen
 * reads them except the edit modal it drives.
 *
 * Pulling it out also puts the cooldown rules in one place that can be read
 * without scrolling past 1,500 lines of JSX. The server is still the authority
 * (the RPC enforces the limit); this only mirrors what it returns.
 */
import { useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

export type ProfileNameState = {
  /** Draft text bound to the modal's input. */
  draft: string;
  setDraft: (next: string) => void;
  /** Inline validation / server rejection shown under the input. */
  error: string | null;
  /** How many of the two free changes have been used. */
  changesUsed: number;
  /** ISO timestamp of the next permitted change, or null when not cooling down. */
  nextChangeAt: string | null;
  saving: boolean;
  modalOpen: boolean;
  open: () => void;
  close: () => void;
  /** Commits the draft. Returns the trimmed name on success, null on failure. */
  save: () => Promise<string | null>;
  /** Seeds the counters from the profile row after it loads. */
  hydrate: (changesUsed: number, nextChangeAt: string | null) => void;
};

type Params = {
  userId: string | null;
  currentName: string;
  initialChangesUsed: number;
  initialNextChangeAt: string | null;
  /** Called after a successful save so the caller can update its own profile copy. */
  onSaved: (fullName: string) => void;
  /** Screen-level error channel, cleared when a save starts. */
  setScreenError?: (message: string | null) => void;
};

const MIN_NAME = 2;
const MAX_NAME = 60;

/** Parses the server's "agla naam change DD Mon YYYY" date out of a 047 RPC error. */
function cooldownDateFrom(message: string): string | null {
  const m = message.match(/agla naam change ([0-9]{2} [A-Za-z]+ [0-9]{4})/);
  return m ? m[1] : null;
}

function formatCooldown(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
}

export function useProfileName({
  userId,
  currentName,
  initialChangesUsed,
  initialNextChangeAt,
  onSaved,
  setScreenError,
}: Params): ProfileNameState {
  const [draft, setDraft] = useState(currentName);
  const [error, setError] = useState<string | null>(null);
  const [changesUsed, setChangesUsed] = useState(initialChangesUsed);
  const [nextChangeAt, setNextChangeAt] = useState<string | null>(initialNextChangeAt);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  /*
   * These three are NOT `useCallback`s on purpose. They only call setters, so
   * they are stable by construction; wrapping them made `exhaustive-deps` treat
   * `nameEditor.hydrate` at the call site as an unnecessary dependency while the
   * enclosing loader was still flagged for `nameEditor` itself. Plain functions
   * keep the rule quiet and the behaviour identical (no re-render churn: they
   * are called from effects and handlers, never passed as props).
   */
  const open = () => {
    setDraft(currentName);
    setError(null);
    setModalOpen(true);
  };

  const close = () => setModalOpen(false);

  const hydrate = (used: number, nextAt: string | null) => {
    setChangesUsed(used);
    setNextChangeAt(nextAt);
  };

  const save = async (): Promise<string | null> => {
    const trimmed = draft.trim();
    if (trimmed.length < MIN_NAME || trimmed.length > MAX_NAME) return null;

    setSaving(true);
    setScreenError?.(null);
    setError(null);
    try {
      if (isSupabaseConfigured() && userId !== null) {
        // 039: server-enforced — 2 free changes, then a 30-day cooldown.
        const { data, error: rpcError } = await supabase.rpc('update_my_profile_name', {
          p_full_name: trimmed,
        });
        if (rpcError) {
          /*
           * Translate the cooldown rejection into a dated, actionable message.
           * The 047 RPC embeds the authoritative date; the cached `nextChangeAt`
           * is only a fallback for when the message carries no date.
           */
          if (/limit|30-day/i.test(rpcError.message)) {
            const serverDate = cooldownDateFrom(rpcError.message);
            if (serverDate) {
              setError(`You cannot change your name yet — next change after ${serverDate}.`);
            } else if (nextChangeAt) {
              setError(
                `You cannot change your name yet — next change after ${formatCooldown(nextChangeAt)}.`,
              );
            } else {
              setError('Name change limit reached — a name can be changed once every 30 days.');
            }
          } else {
            setError(rpcError.message);
          }
          return null;
        }

        const res = (data ?? {}) as {
          changes_used?: number;
          next_change_at?: string | null;
        };
        setChangesUsed(res.changes_used ?? changesUsed + 1);
        // The server returns next_change_at when the cooldown arms itself.
        setNextChangeAt(res.next_change_at ?? null);
      }

      onSaved(trimmed);
      setModalOpen(false);
      return trimmed;
    } catch {
      setError('Could not save. Please try again.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  return {
    draft,
    setDraft,
    error,
    changesUsed,
    nextChangeAt,
    saving,
    modalOpen,
    open,
    close,
    save,
    hydrate,
  };
}
