import { en } from './locales/en';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { hiLatn } from './locales/hi-Latn';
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
