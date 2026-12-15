/**
 * Phrase lookup — the runtime half of the translation system.
 *
 * ## What changed and why
 *
 * This module used to import all eight translator files and build the whole
 * catalogue — every language — at module scope. That put **~320 KB** of Hindi,
 * Marwari and Hinglish copy into the entry chunk for every visitor, of which a
 * session reads one language. The data now lives in `catalog.ts` (translator
 * facing, not bundled) and is split per language into
 * `generated/<language>.ts` by `scripts/gen-phrase-bundles.mjs`. The app loads
 * one of those when the language is chosen — the same call that loads the locale
 * dictionary, so `LocaleGate` covers both and no screen ever renders a
 * half-translated frame.
 *
 * ## Why the lookup stayed synchronous
 *
 * `translateText` is called from render, in `LocalizedText`, for every string on
 * every screen. Making it async would mean a Suspense boundary per text node. So
 * it stays synchronous and answers with the **English source** when a bundle is
 * not resident: readable, and impossible before `LocaleGate` lets the tree
 * paint.
 *
 * ## The fallbacks, in order
 *
 * 1. A key that is missing → the English source string (never a blank).
 * 2. A Marwari entry the translator left identical to Hindi is data, not a bug
 *    to paper over here; `i18n-parity.test.ts` catches that class of mistake.
 * 3. `translateTemplate` fills `{named}` slots after translating, so a number is
 *    never reworded.
 */
import type { AppLanguage } from '../types';
import type { PhraseBundle } from './bundle';
import { EMPTY_BUNDLE } from './bundle';

export type { PhraseBundle } from './bundle';

/** Bundles in memory, one per loaded language. English needs none. */
const bundles: Partial<Record<AppLanguage, PhraseBundle>> = {};

/**
 * Hand a generated bundle to the runtime.
 *
 * Called by the language registry in `i18n/index.ts` immediately before it marks
 * the language resident, so "loaded" means "can translate", not "has a
 * dictionary but no phrases".
 */
export function registerPhrases(language: AppLanguage, bundle: PhraseBundle): void {
  if (language === 'en') return;
  bundles[language] = bundle;
}

/** Are this language's phrases in memory? English always is (it is the source). */
export function hasPhrases(language: AppLanguage): boolean {
  return language === 'en' || bundles[language] !== undefined;
}

/** Test seam: forget every bundle. Never called by the app. */
export function forgetPhrases(): void {
  for (const language of Object.keys(bundles) as AppLanguage[]) delete bundles[language];
}

const normalise = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Translate one rendered string. `en` is the source language, so it is a no-op. */
export function translateText(text: string, language: AppLanguage): string {
  if (language === 'en') return text;
  const bundle = bundles[language] ?? EMPTY_BUNDLE;
  const translated = bundle.catalog[normalise(text)];
  return translated ?? text;
}

/**
 * Translate a sentence with `{named}` slots, then fill them.
 *
 * The lookup is on the *unfilled* source: `{count} item(s) • {total}` is one
 * entry, not one per count.
 */
export function translateTemplate(
  source: string,
  language: AppLanguage,
  vars: Record<string, string | number>,
): string {
  const fill = (value: string) =>
    value.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
  // English is the source language: fill the template and stop. Falling through
  // to a translation rendered "30 min" on an English screen once.
  if (language === 'en') return fill(source);
  const bundle = bundles[language] ?? EMPTY_BUNDLE;
  return fill(bundle.templates[normalise(source)] ?? source);
}
