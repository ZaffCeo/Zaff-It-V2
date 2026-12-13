/**
 * Which database is this bundle actually talking to?
 *
 * ## Why this file exists
 *
 * Expo loads `.env.production` for **every release build**, whatever
 * `EXPO_PUBLIC_ENV` says. That file holds the production Supabase URL, and the
 * preview profiles in `eas.json` do not override it — so a `customer-preview`
 * APK that is handed to a tester is, in fact, wired to production data.
 *
 * That was discovered in the EAS build log (`env: load .env.production`), not in
 * code, which is exactly why it survived this long: nothing in the app could
 * answer "am I pointed at production?".
 *
 * ## What this does
 *
 * A pure function from (environment, supabase URL) to an honest answer. The
 * build writes it into `extra`, so the answer is visible in `expo config` and in
 * the build record; the app can read it and say so on screen instead of quietly
 * writing test orders into the real ledger.
 *
 * It deliberately does **not** block the build: a preview build against
 * production is a legitimate pilot setup. It is only never silent.
 */

/** The production project. Editable, but never by accident — see the test. */
export const PRODUCTION_PROJECT_REF = 'mglypwlmwzktxnvlomke';

export type EnvironmentVerdict = {
  /** True when this bundle reads and writes the production database. */
  readonly pointsAtProduction: boolean;
  /** True when that fact deserves a warning, i.e. it is not a production build. */
  readonly warn: boolean;
  /** One line for the build log. Empty when there is nothing to say. */
  readonly message: string;
};

/**
 * Extracts the project ref from a Supabase URL.
 *
 * Accepts `https://<ref>.supabase.co` and the local stack's
 * `http://127.0.0.1:54321`, returning '' when neither shape matches — an
 * unrecognised URL must never be mistaken for production.
 */
export function projectRefFromUrl(url: string | undefined | null): string {
  if (!url) return '';
  const match = /^https?:\/\/([a-z0-9]{20})\.supabase\.co/i.exec(url.trim());
  return match?.[1] ?? '';
}

export function describeEnvironment(input: {
  readonly environment: string | undefined;
  readonly supabaseUrl: string | undefined;
}): EnvironmentVerdict {
  const ref = projectRefFromUrl(input.supabaseUrl);
  const pointsAtProduction = ref === PRODUCTION_PROJECT_REF;
  const isProductionBuild = input.environment === 'production';

  if (!pointsAtProduction) {
    return { pointsAtProduction: false, warn: false, message: '' };
  }
  if (isProductionBuild) {
    return { pointsAtProduction: true, warn: false, message: '' };
  }
  return {
    pointsAtProduction: true,
    warn: true,
    message:
      `This is a "${input.environment ?? 'unknown'}" build, but it points at the ` +
      'production database. Anything typed into it lands in real data.',
  };
}
