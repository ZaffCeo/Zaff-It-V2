/**
 * The customer's language: local first, server best-effort.
 *
 * ## Why this is a hook and not a line in the Account screen
 *
 * Picking a language has two halves with different durability. The **local** half is
 * `useAppStore` (+ its persisted copy) and cannot fail — the app is in Hindi the moment
 * the chip is tapped, online or not. The **server** half writes
 * `profiles.preferred_language` and is what survives a reinstall, a new phone, or the
 * OTP flow on the founder's second handset.
 *
 * The server write used to be fired with its result discarded, so a refusal looked
 * exactly like a success until the customer opened the app somewhere else and found the
 * old language. The local choice still stands (it works), and the refusal is now logged
 * through `log.warn` → `app_events` so support sees it instead of guessing.
 *
 * It lives here rather than inline because `AccountComplianceScreen` sits on the
 * structure budget (`docs/CODE_STRUCTURE.md`), and because this is a preference, not a
 * screen concern: any future surface that offers a language switch should call this and
 * get the same durability.
 */
import { useCallback } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { log } from '@/core/logging/logger';
import type { AppLanguage } from '@/i18n';

export type LanguagePreference = {
  /** Switch the app now, and try to remember it on the server. Never throws. */
  change: (next: AppLanguage) => Promise<void>;
};

export function useLanguagePreference(): LanguagePreference {
  const userId = useAppStore((s) => s.userId);
  const setLanguage = useAppStore((s) => s.setLanguage);

  const change = useCallback(
    async (next: AppLanguage) => {
      setLanguage(next);
      if (!isSupabaseConfigured() || userId === null) return;
      const { error } = await supabase
        .from('profiles')
        .update({ preferred_language: next })
        .eq('id', userId);
      if (error) log.warn('[account] language preference not saved:', error.message);
    },
    [setLanguage, userId],
  );

  return { change };
}
