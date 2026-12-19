/**
 * Says the newly chosen language out loud, in that language.
 *
 * ## Why this is a shared helper and not a line in the picker
 *
 * A language change re-renders every string on the screen and a screen reader announces
 * none of it. To a VoiceOver or TalkBack user the sheet simply closes — no confirmation
 * that the tap registered, and no way to tell whether the app is now in Marwari or still
 * in English. Speaking the language's own name ("मारवाड़ी") is the one confirmation that
 * works without assuming which language the user can read, because it is the same word in
 * every locale.
 *
 * Three pickers exist (the Account sheet, the splash chips, the login menu). Only the
 * Account one announced anything, so the two screens a first-time user meets — the ones
 * where choosing a language is the *first* thing that happens — were the silent ones.
 *
 * ## Why the guard
 *
 * `expo-haptics`-style hardware calls throw on web and in tests where the module is a
 * stub, and a failed announcement must never be the reason a language change looks
 * broken. The announcement is the last step of the change, not a precondition for it.
 */
import { AccessibilityInfo } from 'react-native';

import { LANGUAGE_LABELS, type AppLanguage } from './types';

export function announceLanguageChange(language: AppLanguage): void {
  try {
    AccessibilityInfo.announceForAccessibility(LANGUAGE_LABELS[language].native);
  } catch {
    // A screen reader that is not there cannot be told; nothing else to do.
  }
}

export default announceLanguageChange;
