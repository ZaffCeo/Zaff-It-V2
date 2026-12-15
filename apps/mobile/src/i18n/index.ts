/**
 * Translation registry — one language in the bundle, the others on request.
 *
 * ## What this replaced, and why
 *
 * This module used to import all four locale files statically:
 *
 *     import { en } from './locales/en';
 *     import { hi } from './locales/hi';
 *     import { mwr } from './locales/mwr';
 *     import { hiLatn } from './locales/hi-Latn';
 *
 * Every visitor therefore parsed **~400 KB of translated copy in three
 * languages they cannot read** before the first screen could paint — measured
 * from the source map at 177 KB (hi), 166 KB (mwr) and 60 KB (hi-Latn) inside a
 * 6.6 MB entry chunk. A session uses exactly one of them.
 *
 * English stays eager: it is the master copy and the fallback every missing key
 * resolves to, so it can never be the thing that is missing.
 *
 * ## The contract
 *
 * * `getTranslation(language)` is **synchronous** and returns a complete
 *   dictionary: the loaded one, or English. Call sites are unchanged — this
 *   module, not 200 screens, decides what is in memory.
 * * `loadLanguage(language)` fetches a locale's chunk once and caches the
 *   promise, so ten callers cost one download.
 * * `isLanguageLoaded(language)` lets the boot gate know whether it can paint.
 *
 * ## Why a gate is needed at all
 *
 * A Hindi customer must not see an English splash for the time it takes to
 * download Hindi. `LocaleGate` blocks the first render (on the app's cream
 * ground, not white) until the device's language is in memory, and the fetch
 * starts at mount — in parallel with the rest of the boot, which is slower than
 * it is on every device this app targets.
 *
 * Language *switches* do not go through the gate: the pickers await
 * `loadLanguage` before committing the choice, so the screen never flickers
 * through English on the way to Marwari.
 */
import { en } from './locales/en';
import { registerPhrases, type PhraseBundle } from './phrases';
import type { AppLanguage, TranslationDictionary } from './types';

export * from './types';

/**
 * Locales that are not in the entry chunk, each behind its own `import()`.
 *
 * A record rather than a switch so the type checker forces a loader for every
 * language added to `AppLanguage` — the failure this prevents is a language that
 * ships in the picker and renders English because nobody wired its chunk.
 */
const LOADERS: Record<Exclude<AppLanguage, 'en'>, () => Promise<TranslationDictionary>> = {
  hi: () => import('./locales/hi').then((m) => m.hi),
  mwr: () => import('./locales/mwr').then((m) => m.mwr),
  'hi-Latn': () => import('./locales/hi-Latn').then((m) => m.hiLatn),
};

/**
 * The phrase tables for the same languages — the source-string translations
 * (`'Out of Stock'` → Hindi), split per language by
 * `scripts/gen-phrase-bundles.mjs`.
 *
 * Loaded together with the dictionary on purpose: a screen with Hindi labels and
 * English phrases is a half-translated screen, and would be visible for as long
 * as the second chunk took.
 */
const PHRASE_LOADERS: Record<Exclude<AppLanguage, 'en'>, () => Promise<PhraseBundle>> = {
  hi: () => import('./phrases/generated/hi').then((m) => m.PHRASES),
  mwr: () => import('./phrases/generated/mwr').then((m) => m.PHRASES),
  'hi-Latn': () => import('./phrases/generated/hi-Latn').then((m) => m.PHRASES),
};

/**
 * A registry over one baseline dictionary and a loader per other language.
 *
 * Extracted from the module body so the caching and fallback rules can be tested
 * directly: `jest` cannot run a native `import()` without
 * `--experimental-vm-modules`, and a test that stubs the *registry* would only
 * assert that the stub works. This way the real rules run against the real
 * dictionaries, wired by the factory instead of by a chunk loader.
 */
export interface LanguageRegistry {
  isLanguageLoaded: (language: AppLanguage) => boolean;
  loadLanguage: (language: AppLanguage) => Promise<void>;
  getTranslation: (language: AppLanguage) => TranslationDictionary;
  loadedLanguages: () => AppLanguage[];
}

export function createLanguageRegistry(
  baseline: TranslationDictionary,
  loaders: Record<Exclude<AppLanguage, 'en'>, () => Promise<TranslationDictionary>>,
  phraseLoaders?: Record<Exclude<AppLanguage, 'en'>, () => Promise<PhraseBundle>>,
): LanguageRegistry {
  /** The dictionaries currently in memory. The baseline is always present. */
  const loaded: Partial<Record<AppLanguage, TranslationDictionary>> = { en: baseline };
  /** In-flight loads, so concurrent callers share one download. */
  const inFlight: Partial<Record<AppLanguage, Promise<void>>> = {};

  const isLanguageLoaded = (language: AppLanguage): boolean =>
    language === 'en' || loaded[language] !== undefined;

  /**
   * Load a locale's dictionary, once.
   *
   * Never rejects: a failed chunk (offline, flaky network at exactly that moment)
   * leaves the baseline in place, which is a readable app rather than a blank one.
   * A failure is not cached as a failure, so a retry can try again.
   */
  const loadLanguage = (language: AppLanguage): Promise<void> => {
    if (language === 'en' || loaded[language]) return Promise.resolve();
    inFlight[language] ??= Promise.all([
      loaders[language](),
      phraseLoaders ? phraseLoaders[language]() : Promise.resolve(null),
    ])
      .then(([dictionary, phrases]) => {
        // Phrases first: `isLanguageLoaded` must not turn true for a language
        // whose source-string translations are still missing.
        if (phrases) registerPhrases(language, phrases);
        loaded[language] = dictionary;
      })
      .catch(() => {
        // Deliberately swallowed: the fallback is already correct. Clearing the
        // in-flight entry lets a second tap (or a reconnect) try again.
        delete inFlight[language];
      });
    return inFlight[language]!;
  };

  /**
   * The dictionary for a language, complete or not.
   *
   * Synchronous by design — this is called during render. When the language is not
   * in memory yet it returns the baseline, which is why every caller that *sets* a
   * language awaits `loadLanguage` first.
   */
  const getTranslation = (language: AppLanguage): TranslationDictionary =>
    loaded[language] ?? baseline;

  const loadedLanguages = (): AppLanguage[] =>
    (Object.keys(loaded) as AppLanguage[]).filter((l) => loaded[l] !== undefined);

  return { isLanguageLoaded, loadLanguage, getTranslation, loadedLanguages };
}

const registry = createLanguageRegistry(en, LOADERS, PHRASE_LOADERS);

export const isLanguageLoaded = registry.isLanguageLoaded;
export const loadLanguage = registry.loadLanguage;
export const getTranslation = registry.getTranslation;
export const loadedLanguages = registry.loadedLanguages;
