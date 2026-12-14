/**
 * The flags the app knows about, and the rule for reading them.
 *
 * Split from `featureFlags.ts` because that file imports Supabase, and a Node test
 * cannot resolve the app's `@/` alias — so the vocabulary and the "absence means
 * on" rule live here where `node --test` can pin them, and the I/O lives beside it.
 *
 * ## The rule
 *
 * `125_zone_feature_flags.sql`: a flag with no row is **enabled**. A launch that
 * silently disables everything because a row is missing is worse than the failure
 * the switch exists to prevent. The client applies the same rule to a missing key
 * and to a failed read.
 *
 * ## Names
 *
 * `area.feature`, so an operator reading the admin table sees what a switch
 * belongs to. A flag the app does not list here cannot be honoured — the client
 * has to know what to switch — so this list is the contract between the SQL table
 * and the app.
 */

export const FLAGS = {
  /** Cash on delivery. The doc's own example: a payment path that breaks. */
  codPayments: 'payments.cod',
  /** Ask-Zaffy assistant entry points. */
  zaffyChat: 'zaffy.chat',
  /** Substitution consent at checkout (engine is live; consent sheet is not). */
  substitutions: 'orders.substitutions',
  /** Flash-sale rails. */
  flashSales: 'catalog.flash_sales',
} as const;

export type FeatureFlag = (typeof FLAGS)[keyof typeof FLAGS];

export const ALL_FLAGS: readonly FeatureFlag[] = Object.values(FLAGS);

/** Resolved switch state. Missing key = on. */
export type FlagMap = Readonly<Partial<Record<FeatureFlag, boolean>>>;

/** True unless the map explicitly says otherwise. */
export function isOn(flags: FlagMap, flag: FeatureFlag): boolean {
  return flags[flag] !== false;
}

/** Flags used before anything has loaded: everything on. */
export const FLAGS_ON: FlagMap = Object.freeze({});
