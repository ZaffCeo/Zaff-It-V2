/**
 * Expo app config — three products from one codebase.
 *
 * ## Why this replaced `app.json`
 *
 * `app.json` is static: one name, one package ID, one version code. That was
 * fine while the repository shipped a single omnibus app, but the plan is three
 * APKs (customer, seller, rider), and three apps cannot share a package ID —
 * Android treats the ID as the app's identity, so installing the seller build
 * would *replace* the customer app and destroy its data.
 *
 * `app.config.ts` is evaluated at build time and can read `APP_VARIANT`, so one
 * file produces three distinct, correct manifests.
 *
 * ## Version codes are per variant, and that is load-bearing
 *
 * `versionCode` must increase monotonically *per package*. A shared counter
 * would work by accident until one app skipped a release, and then Play would
 * reject it with "version code already used". Each variant therefore has its own
 * offset:
 *
 *     customer   1_000_000 +
 *     seller     2_000_000 +
 *     rider      3_000_000 +
 *
 * The base is a constant and the small part is the release number, so a variant
 * can ship hundreds of builds without ever colliding with a sibling. `EAS_BUILD`
 * sets `autoIncrement` for production store builds; the offset applies on top.
 *
 * ## What is deliberately NOT per variant
 *
 * `scheme` stays `zaffit` for all three. Deep links are served by the backend
 * (`zaffit://order/123`) and the device routs them to whichever app registered
 * the scheme — with three installed, Android asks. Changing the scheme per
 * variant would mean the backend had to know which app a link was for, and it
 * does not.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';

type Variant = 'customer' | 'seller' | 'rider';

const VARIANTS: Record<
  Variant,
  {
    name: string;
    /** Android applicationId / iOS bundleIdentifier suffix. */
    idSuffix: string;
    /** Base for this variant's versionCode, so siblings can never collide. */
    versionBase: number;
    /** Firebase/Expo project routing label; also the web document title. */
    label: string;
  }
> = {
  customer: {
    name: 'Zaff-It',
    /*
     * `.customer` rather than the bare `com.zafftechnology.zaffit`.
     *
     * The bare ID is what the omnibus app already uses, and it is installed on
     * real phones. Reusing it for the customer variant would be the cleanest
     * identity, but it would also mean the new build cannot be installed
     * side-by-side with the old one during migration — the tester would have to
     * uninstall first and lose their local data. A distinct ID lets both exist
     * until the switchover is done, at which point the old listing is retired.
     */
    idSuffix: '.customer',
    versionBase: 1_000_000,
    label: 'Zaff-It',
  },
  seller: {
    name: 'Zaff-It Seller',
    idSuffix: '.seller',
    versionBase: 2_000_000,
    label: 'Zaff-It Seller',
  },
  rider: {
    name: 'Zaff-It Rider',
    idSuffix: '.rider',
    versionBase: 3_000_000,
    label: 'Zaff-It Rider',
  },
  /*
   * `web` is not an APK. It exists so `npm run build` (the Cloudflare Worker's
   * export) can carry every role — the admin console lives there until
   * `apps/admin` ships. It borrows the customer identity because the only thing
   * that reads these fields on web is the manifest: no package id is ever
   * submitted, and wallet/Play credentials never touch this variant.
   */
  web: {
    name: 'Zaff-It',
    idSuffix: '.customer',
    versionBase: 1_000_000,
    label: 'Zaff-It',
  },
};

/**
 * One EAS project per variant, because Play listings, signing keys and update
 * channels are per project — and because a project's `slug` must match the
 * `slug` this config produces. A single hardcoded id shipped here once and made
 * every build fail with "slug does not match the projectId"; seller and rider
 * have no project yet, so they carry no id and EAS says so plainly instead of
 * silently building the customer app.
 */
const EAS_PROJECT_IDS: Record<string, string | undefined> = {
  customer: process.env.EAS_PROJECT_ID ?? '6a7cbdc1-8473-44fd-b337-7b7687fe6ffd',
  seller: process.env.EAS_PROJECT_ID_SELLER,
  rider: process.env.EAS_PROJECT_ID_RIDER,
  web: process.env.EAS_PROJECT_ID,
};

function resolveVariant(): Variant {
  const raw = (process.env.APP_VARIANT ?? '').trim().toLowerCase();
  if (raw === 'seller' || raw === 'merchant') return 'seller';
  if (raw === 'rider') return 'rider';
  if (raw === 'customer' || raw === '') return 'customer';
  if (raw === 'web') return 'web';
  /*
   * Fail the build. A typo (`APP_VARANT`) that fell back to 'customer' would
   * produce a customer APK under the seller's name — a duplicate identity that
   * Play rejects after the build has already cost ten minutes.
   */
  throw new Error(`Unknown APP_VARIANT '${raw}'. Expected customer | seller | rider | web.`);
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = resolveVariant();
  const v = VARIANTS[variant];
  const easProjectId = EAS_PROJECT_IDS[variant];
  const baseId = 'com.zafftechnology.zaffit';

  /*
   * Version code: base offset + the release number from `app.json`'s `version`
   * is wrong — `version` is a semver string for the store listing, not a build
   * counter. Expo reads the numeric part from `android.versionCode`, and EAS
   * `autoIncrement` bumps it remotely for store builds. Offsetting the base is
   * what keeps the three apps from ever sharing a number.
   */
  const explicitCode = Number(process.env.APP_VERSION_CODE ?? '0');
  const versionCode = v.versionBase + (Number.isFinite(explicitCode) ? explicitCode : 0);

  return {
    ...config,
    name: v.name,
    slug: `zaff-it-${variant}`,
    /*
     * The EAS account slug, and it is **lowercase on purpose**.
     *
     * The company is branded "ZaffmIND Technology" and the copy says so (see
     * i18n/locales/*). This string is not copy: it is the slug of the Expo
     * account that owns the project, and changing it detaches every build from
     * that account. A find-and-replace of the brand name walked into this once.
     */
    owner: 'zaffmind-technology',
    scheme: 'zaffit',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    newArchEnabled: true,
    /*
     * The native splash is a colour, not a picture.
     *
     * It exists for the ~300 ms between the launcher and the first JavaScript
     * frame, and the JavaScript splash that follows it is the founder's artwork,
     * whose top edge is this green. Painting the same green means the handoff is
     * invisible; the charcoal-and-gold plate it used to show announced a brand
     * moment the app then immediately contradicted. Android 12+ masks any splash
     * image into a circle and centers it, which would have cropped an illustration
     * anyway — a background colour is the only part of it that survives intact on
     * every version.
     */
    splash: {
      backgroundColor: '#629b32',
    },
    /*
     * OTA updates. Without `expo-updates`, every JS fix needs a fresh APK and a
     * Play review cycle; during a Makrana pilot that is two or three review
     * cycles a week. `appVersion` runtimeVersion means an OTA only reaches
     * clients whose native shell is compatible, so a JS bundle can never land
     * on an APK that lacks the native module it calls.
     */
    updates: {
      /**
       * The update URL is derived from the same project id the build uses. It was
       * a separate literal once, kept pointing at the old project after the id
       * moved, and EAS warned that updates were disabled because the URL and the
       * project disagreed. One id, one source.
       */
      ...(easProjectId ? { url: `https://u.expo.dev/${easProjectId}` } : {}),
      enabled: Boolean(easProjectId) && process.env.EXPO_PUBLIC_ENV !== 'development',
      fallbackToCacheTimeout: 3000,
    },
    runtimeVersion: { policy: 'appVersion' },
    ios: {
      supportsTablet: false,
      bundleIdentifier: `${baseId}${variant === 'customer' ? '.customer' : v.idSuffix}`,
      buildNumber: '1',
      infoPlist: {
        NSLocationWhenInUseUsageDescription:
          variant === 'rider'
            ? 'ZAFF-IT Rider uses your location to route you to pickups and drops in Makrana.'
            : 'ZAFF-IT uses your location to check delivery availability in Makrana and show nearby stores.',
        NSFaceIDUsageDescription:
          'ZAFF-IT uses Face ID to unlock the app and protect your wallet, orders and settlement details.',
        ...(variant === 'rider' ? { UIBackgroundModes: ['location', 'remote-notification'] } : {}),
      },
    },
    android: {
      package: `${baseId}${variant === 'customer' ? '.customer' : v.idSuffix}`,
      versionCode,
      /* Firebase config, only when the file is actually there. Naming a missing
       * file makes prebuild fail, and naming it unconditionally would make the
       * repo unbuildable for anyone without the founder's Firebase project —
       * which is also why `.gitignore` keeps the file out of the tree. Absent,
       * the build still works; Android push just has nothing to deliver through. */
      ...(existsSync(join(__dirname, 'google-services.json'))
        ? { googleServicesFile: './google-services.json' }
        : {}),
      /* Both compileSdkVersion and targetSdkVersion live in app.json under
       * expo-build-properties (which writes android/gradle.properties); top-level
       * android.targetSdkVersion triggers an Expo config schema error in SDK 58. */
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#121416',
      },
      permissions: [
        'android.permission.ACCESS_COARSE_LOCATION',
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.CAMERA',
        'android.permission.POST_NOTIFICATIONS',
        'android.permission.VIBRATE',
        'android.permission.INTERNET',
        ...(variant === 'rider'
          ? [
              'android.permission.FOREGROUND_SERVICE',
              'android.permission.FOREGROUND_SERVICE_LOCATION',
              'android.permission.ACCESS_BACKGROUND_LOCATION',
              'android.permission.WAKE_LOCK',
            ]
          : []),
      ],
      ...(variant === 'rider'
        ? {
            /* Play treats background location as a restricted permission: it must
             * be declared and justified, or the listing is rejected. */
            blockedPermissions: ['android.permission.RECORD_AUDIO'],
          }
        : {
            blockedPermissions: [
              'android.permission.RECORD_AUDIO',
              'android.permission.READ_EXTERNAL_STORAGE',
              'android.permission.WRITE_EXTERNAL_STORAGE',
            ],
          }),
    },
    extra: {
      ...(config.extra ?? {}),
      eas: easProjectId ? { projectId: easProjectId } : {},
      /** Read by `core/config/variant.ts` at bundle time, and by the build log. */
      appVariant: variant,
      appVariantLabel: v.label,
      legal: {
        privacyPolicyUrl: 'https://zaff-it-v2.ripplebitceo.workers.dev/privacy-policy',
        termsUrl: 'https://zaff-it-v2.ripplebitceo.workers.dev/terms',
        accountDeletionUrl: 'https://zaff-it-v2.ripplebitceo.workers.dev/account-deletion',
        refundPolicyUrl: 'https://zaff-it-v2.ripplebitceo.workers.dev/refund-policy',
        supportUrl: 'https://zaff-it-v2.ripplebitceo.workers.dev/support',
      },
    },
    plugins: [...(config.plugins ?? [])],
  };
};
