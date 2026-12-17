/**
 * The delivery-promise pill, per language.
 *
 * The founder's four art files (en / hi / hinglish / marwari) are photographs of a promise:
 * "Delivering in 25-30 mins", and the whole point of shipping four of them is that a customer
 * who reads Hindi must not be told the promise in English.
 *
 * This file is **generated** by `tools/eta-pills/prepare.py`, which also removes the black
 * backdrop, crops the empty margins and writes the webp assets. Until those four files exist,
 * the map is empty and `DeliveryPromiseBanner` draws the text pill it always drew — no art is
 * invented here, and no build depends on a file that is not in the repository.
 */
import type { ImageSourcePropType } from 'react-native';

export type EtaLanguage = 'en' | 'hi' | 'hinglish' | 'marwari';

export const ETA_PILL_BY_LANG: Partial<Record<EtaLanguage, ImageSourcePropType>> = {};

/**
 * The repo's locale codes are `en`, `hi`, `hi-Latn` and `mwr`; the art is named after what
 * the languages are, not after how the app spells them. Both spellings are accepted so a
 * caller never has to know which one this file expects.
 */
export const etaPillFor = (language: string): ImageSourcePropType | null => {
  const key = (
    {
      en: 'en',
      hi: 'hi',
      'hi-Latn': 'hinglish',
      hinglish: 'hinglish',
      mwr: 'marwari',
      marwari: 'marwari',
    } as const
  )[language as string] as EtaLanguage | undefined;

  return (key && ETA_PILL_BY_LANG[key]) || null;
};
