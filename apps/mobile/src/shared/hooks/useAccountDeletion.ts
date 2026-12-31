/**
 * Shared account deletion hook used across Customer, Seller, and Rider apps.
 *
 * Fixes the session leak where `auth-delete-account` deleted the backend user while
 * leaving an active Supabase refresh session + local basket/Zustand state on device,
 * and surfaces HTTP 409 active-order/delivery messages cleanly.
 */
import { useCallback, useState } from 'react';
import { isSupabaseConfigured, SUPABASE_FUNCTIONS_URL, supabase } from '@/core/api/supabase';
import { unregisterPushToken } from '@/integrations/notifications/push';
import { getPolicyCopy } from '@/i18n/policyCopy';
import { useAppStore } from '@/store/useAppStore';

export interface AccountDeletionState {
  modalOpen: boolean;
  deleting: boolean;
  deleteDone: boolean;
  errorMsg: string | null;
  openModal: () => void;
  closeModal: () => void;
  confirmDelete: () => Promise<void>;
}

export function useAccountDeletion(): AccountDeletionState {
  const language = useAppStore((s) => s.language);
  const signOutReset = useAppStore((s) => s.signOutReset);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDone, setDeleteDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openModal = useCallback(() => {
    setErrorMsg(null);
    setModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    if (!deleting) setModalOpen(false);
  }, [deleting]);

  const confirmDelete = useCallback(async () => {
    const pCopy = getPolicyCopy(language);
    setErrorMsg(null);

    if (!isSupabaseConfigured()) {
      signOutReset();
      setDeleteDone(true);
      setModalOpen(false);
      return;
    }

    setDeleting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? '';
      if (!token) {
        signOutReset();
        setDeleteDone(true);
        setModalOpen(false);
        return;
      }

      const response = await fetch(`${SUPABASE_FUNCTIONS_URL}/auth-delete-account`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        if (response.status === 409) {
          setErrorMsg(pCopy.deleteAccountActiveOrderError);
        } else {
          setErrorMsg(pCopy.deleteAccountFallbackError);
        }
        return;
      }

      await unregisterPushToken().catch(() => null);
      await supabase.auth.signOut().catch(() => null);
      setDeleteDone(true);
      setModalOpen(false);
      signOutReset();
    } catch {
      setErrorMsg(pCopy.deleteAccountFallbackError);
    } finally {
      setDeleting(false);
    }
  }, [language, signOutReset]);

  return {
    modalOpen,
    deleting,
    deleteDone,
    errorMsg,
    openModal,
    closeModal,
    confirmDelete,
  };
}
