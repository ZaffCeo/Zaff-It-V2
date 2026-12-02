import { en } from './en';
import { hi } from './hi';
import { mr } from './mr';
import { hiLatn } from './hi-Latn';
import type { AppLanguage, TranslationDictionary } from './types';

export * from './types';

export const TRANSLATIONS: Record<AppLanguage, TranslationDictionary> = {
  en,
  hi,
  mr,
  'hi-Latn': hiLatn,
};

export function getTranslation(language: AppLanguage): TranslationDictionary {
  return TRANSLATIONS[language] ?? TRANSLATIONS.en;
}
