/**
 * Local + Supabase-backed store for UGC user blocks and cross-surface abuse reports.
 *
 * Play Store UGC compliance requires blocking a user to take immediate effect in the
 * UI (hiding their chat threads, listings, and reviews right away) while persisting the
 * block on the backend when signed in.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAppStore } from '@/store/useAppStore';

export type UgcSurface =
  | 'reuse_chat'
  | 'reuse_seller'
  | 'reuse_listing'
  | 'property_listing'
  | 'service_provider'
  | 'product_review';

export type UgcReportReason = 'scam' | 'abuse' | 'prohibited' | 'wrong_info' | 'other';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type UserBlocksState = {
  blockedUserIds: string[];
  blockUser: (targetUserId: string) => Promise<void>;
  unblockUser: (targetUserId: string) => Promise<void>;
  syncFromServer: () => Promise<void>;
  clearBlocks: () => void;
};

export const useUserBlocksStore = create<UserBlocksState>()(
  persist(
    (set, get) => ({
      blockedUserIds: [],
      blockUser: async (targetUserId: string) => {
        const cleanTarget = targetUserId.trim();
        const myId = useAppStore.getState().userId;
        if (!cleanTarget || cleanTarget === myId) return;
        const current = get().blockedUserIds;
        if (!current.includes(cleanTarget)) {
          set({ blockedUserIds: [...current, cleanTarget] });
        }
        if (isSupabaseConfigured() && myId && UUID_RE.test(myId) && UUID_RE.test(cleanTarget)) {
          try {
            await supabase
              .from('ugc_user_blocks')
              .upsert(
                { blocker_id: myId, blocked_user_id: cleanTarget },
                { onConflict: 'blocker_id,blocked_user_id' },
              );
          } catch {
            // Keep immediate local block active even offline
          }
        }
      },
      unblockUser: async (targetUserId: string) => {
        const cleanTarget = targetUserId.trim();
        const myId = useAppStore.getState().userId;
        set({
          blockedUserIds: get().blockedUserIds.filter((id) => id !== cleanTarget),
        });
        if (isSupabaseConfigured() && myId && UUID_RE.test(myId) && UUID_RE.test(cleanTarget)) {
          try {
            await supabase
              .from('ugc_user_blocks')
              .delete()
              .eq('blocker_id', myId)
              .eq('blocked_user_id', cleanTarget);
          } catch {
            // Best-effort server delete
          }
        }
      },
      syncFromServer: async () => {
        const myId = useAppStore.getState().userId;
        if (!isSupabaseConfigured() || !myId || !UUID_RE.test(myId)) return;
        try {
          const { data, error } = await supabase
            .from('ugc_user_blocks')
            .select('blocked_user_id')
            .eq('blocker_id', myId);
          if (error || !Array.isArray(data)) return;
          const serverIds = data
            .map((r) => (r as { blocked_user_id?: string }).blocked_user_id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0);
          const merged = Array.from(new Set([...get().blockedUserIds, ...serverIds]));
          set({ blockedUserIds: merged });
        } catch {
          // Offline safe
        }
      },
      clearBlocks: () => set({ blockedUserIds: [] }),
    }),
    {
      name: 'zaff-ugc-blocks-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ blockedUserIds: state.blockedUserIds }),
    },
  ),
);

export async function submitUgcReport(params: {
  surface: UgcSurface;
  targetRefId: string;
  targetUserId?: string | null;
  reason: UgcReportReason;
  note?: string | null;
}): Promise<{ ok: boolean }> {
  const myId = useAppStore.getState().userId;
  if (!isSupabaseConfigured() || !myId || !UUID_RE.test(myId)) {
    return { ok: false };
  }
  const targetUser =
    params.targetUserId && UUID_RE.test(params.targetUserId) ? params.targetUserId : null;
  const trimmedNote = params.note ? params.note.trim().slice(0, 300) : null;
  try {
    const { error } = await supabase.from('ugc_content_reports').insert({
      reporter_id: myId,
      target_user_id: targetUser,
      surface: params.surface,
      target_ref_id: params.targetRefId,
      reason: params.reason,
      note: trimmedNote,
    });
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}
