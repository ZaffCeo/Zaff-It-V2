/**
 * The one place a review error becomes customer copy.
 *
 * This used to be a chain in the modal with `: state.error` as the last branch,
 * which meant a Supabase/PostgREST message — "new row violates row-level security
 * policy for table reviews", "duplicate key value violates unique constraint" —
 * was printed verbatim: English, technical, and untranslatable. Codes are a closed
 * set here, and anything unrecognised is a save failure, not a raw string.
 */
import type { TranslationDictionary } from '@/i18n/types';

export function reviewErrorCopy(code: string | null, t: TranslationDictionary): string | null {
  if (!code) return null;
  if (code === 'empty') return t.rvNeedStars;
  if (code === 'signin') return t.rvSignIn;
  if (code === 'offline') return t.rvOffline;
  return t.rvFailed;
}
