/**
 * Passkey management for the account screen: list, add, remove.
 *
 * Extracted from `AccountComplianceScreen`, which held five pieces of state and
 * three async handlers inline among the profile, wallet and compliance
 * sections. Passkeys are self-contained — they touch Supabase Auth and nothing
 * else on the screen — so they do not need to live in the middle of it.
 *
 * Remove is guarded by a confirm dialog; that stays here rather than in the
 * screen because the destructive-action wording belongs with the action.
 */
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';

import { friendlyPasskeyError } from './passkeyErrors';
import { configErrorMessage } from '@/core/errors/userFacingErrors';

export type PasskeyRecord = {
  id: string;
  friendly_name?: string;
  created_at: string;
  last_used_at?: string;
};

export type PasskeysHook = {
  passkeys: PasskeyRecord[];
  loading: boolean;
  /** True while a registration is in flight — drives the "Adding passkey…" label. */
  busy: boolean;
  /** The passkey currently being removed, so its row can show a spinner. */
  deletingId: string | null;
  /** Passkey queued for confirmation inside ConfirmSheet. */
  pendingDeleteId: string | null;
  message: string | null;
  register: () => Promise<void>;
  remove: (passkeyId: string) => void;
  cancelRemove: () => void;
  confirmRemove: () => Promise<void>;
  reload: () => Promise<void>;
};

export function usePasskeys({ userId }: { userId: string | null }): PasskeysHook {
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setPasskeys([]);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await withTimeout(supabase.auth.passkey.list());
      if (error) {
        setMessage(friendlyPasskeyError(error.message, error.code));
        return;
      }
      setPasskeys(Array.isArray(data) ? data : []);
    } catch (e) {
      setMessage(e instanceof Error ? friendlyPasskeyError(e.message) : 'Could not load passkeys.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const register = async () => {
    if (busy) return;
    setMessage(null);

    if (Platform.OS !== 'web') {
      setMessage('Passkeys are only supported in the web browser. Use OTP sign-in on this device.');
      return;
    }
    if (userId === null) {
      setMessage('Sign in first to add a passkey.');
      return;
    }
    if (!isSupabaseConfigured()) {
      setMessage(configErrorMessage('Passkeys'));
      return;
    }

    setBusy(true);
    try {
      const { error } = await withTimeout(supabase.auth.registerPasskey());
      if (error) {
        setMessage(friendlyPasskeyError(error.message, error.code));
        return;
      }
      setMessage('Passkey added. You can now sign in with fingerprint, face or PIN.');
    } catch (e) {
      setMessage(
        e instanceof Error ? friendlyPasskeyError(e.message) : 'Could not add passkey. Try again.',
      );
    } finally {
      setBusy(false);
    }
    if (isSupabaseConfigured()) {
      void reload();
    }
  };

  const remove = (passkeyId: string) => {
    if (deletingId !== null) return;
    setPendingDeleteId(passkeyId);
  };

  const cancelRemove = () => {
    if (deletingId !== null) return;
    setPendingDeleteId(null);
  };

  const confirmRemove = async () => {
    const passkeyId = pendingDeleteId;
    if (!passkeyId || deletingId !== null) return;
    setDeletingId(passkeyId);
    setPendingDeleteId(null);
    setMessage(null);
    try {
      const { error } = await withTimeout(supabase.auth.passkey.delete({ passkeyId }));
      if (error) {
        const code = 'code' in error ? String(error.code) : undefined;
        setMessage(friendlyPasskeyError(error.message, code));
        return;
      }
      setPasskeys((prev) => prev.filter((p) => p.id !== passkeyId));
      setMessage('Passkey removed.');
    } catch (e) {
      setMessage(
        e instanceof Error ? friendlyPasskeyError(e.message) : 'Could not remove passkey.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  return {
    passkeys,
    loading,
    busy,
    deletingId,
    pendingDeleteId,
    message,
    register,
    remove,
    cancelRemove,
    confirmRemove,
    reload,
  };
}
