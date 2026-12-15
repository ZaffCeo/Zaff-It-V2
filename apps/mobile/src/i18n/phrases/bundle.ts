/**
 * The shape a generated phrase bundle has — one language, two tables.
 *
 * Split out from `index.ts` so the generated files can import it without pulling
 * the runtime lookup code into their chunk, and so `i18n/index.ts` can hold a
 * bundle in its registry without knowing how lookups work.
 */
export interface PhraseBundle {
  /** Source English → this language, for `translateText`. */
  catalog: Record<string, string>;
  /** Source English pattern (`{count} item(s) • {total}`) → this language. */
  templates: Record<string, string>;
}

/** A language that has not been loaded yet. */
export const EMPTY_BUNDLE: PhraseBundle = { catalog: {}, templates: {} };
