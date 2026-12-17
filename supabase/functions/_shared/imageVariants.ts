/**
 * The size contract for every product / ReUse image we store.
 *
 * ## Why this file exists
 *
 * The R2 pipeline was already here — `storageAdapter.ts` talks to R2 and to
 * Supabase Storage behind one interface, and `r2-presign-upload` hands out signed
 * PUTs. What was missing was the part that decides **how many files one photo is**.
 *
 * Without it, every upload is one 3 MB phone photo and every list row decodes all of
 * it to draw a 44 pt tile — the exact waste the perf research names as the biggest
 * cause of dropped frames and memory pressure on cheap Android.
 *
 * ## The contract
 *
 * One photo becomes three WebP files, written by the **client** (Expo ships
 * `expo-image-manipulator`, so this costs no worker, no paid image service, and no
 * server CPU):
 *
 *   p/<scope>/<id>/hero.webp    800 px  product page, gallery, zoom
 *   p/<scope>/<id>/card.webp    400 px  grid and rail cards, search results
 *   p/<scope>/<id>/thumb.webp   160 px  cart rows, order lines, tiny avatars
 *
 * The original is never uploaded. 800 px is the product page's real need
 * (`pageWidth` at 2× on a 400 pt screen), so nothing above it earns its bytes.
 *
 * ## Rules that keep it honest
 *
 * - **Format is WebP only.** Every platform this app runs on supports it, and a
 *   JPEG fallback doubles storage to serve nobody.
 * - **Keys are content-independent.** Re-uploading a photo overwrites the same three
 *   keys, so a URL never changes and no cache is ever stale by more than one edit.
 * - **A missing variant is a bug, not a fallback.** Callers get `null` and fall back
 *   to bundled art or an emoji tile — never to the hero file at 160 px.
 */

/** The three sizes, in the order a screen asks for them. */
export const IMAGE_VARIANTS = {
  thumb: 160,
  card: 400,
  hero: 800,
} as const;

export type ImageVariant = keyof typeof IMAGE_VARIANTS;

export const VARIANT_NAMES = Object.keys(IMAGE_VARIANTS) as ImageVariant[];

/** What we accept at the presign step. Rejects anything the app cannot render. */
export const ALLOWED_CONTENT_TYPES = ['image/webp'] as const;

/** A phone photo before resize is ~3–5 MB; after resize at q80, < 220 KB. */
export const MAX_UPLOAD_BYTES = 2_000_000;

/** Anything smaller than this at 800 px wide will look soft on a 3× screen. */
export const MIN_SOURCE_EDGE_PX = 800;

export function isAllowedContentType(value: string | null | undefined): boolean {
  return !!value && (ALLOWED_CONTENT_TYPES as readonly string[]).includes(value.toLowerCase());
}

/**
 * The key for one variant. `baseKey` is what the caller already uses for the
 * object, without an extension: `p/products/<uuid>` or `p/reuse/<uuid>`.
 */
export function variantKey(baseKey: string, variant: ImageVariant): string {
  return `${baseKey.replace(/\.(webp|jpe?g|png)$/i, '')}/${variant}.webp`;
}

/** All three keys for one photo — what the client uploads in order. */
export function variantKeys(baseKey: string): Record<ImageVariant, string> {
  return {
    thumb: variantKey(baseKey, 'thumb'),
    card: variantKey(baseKey, 'card'),
    hero: variantKey(baseKey, 'hero'),
  };
}

/**
 * The public read URL for a variant.
 *
 * `publicBase` is the R2 custom domain (`R2_PUBLIC_BASE_URL`). Cloudflare serves it
 * from its edge, so egress from R2 is zero and the phone gets it from the nearest
 * PoP — which is the whole reason R2 was chosen over S3.
 */
export function publicVariantUrl(
  publicBase: string,
  baseKey: string,
  variant: ImageVariant,
): string {
  const base = publicBase.replace(/\/+$/, '');
  return `${base}/${variantKey(baseKey, variant)}`;
}

/**
 * Which variant a layout width needs.
 *
 * Screens pass *points*; the multiplier is the device's pixel ratio, capped at 3
 * because nothing above that is visible. Ask for the smallest variant that still
 * covers it — a 44 pt row asking for `hero` is how a list of twenty items starts
 * decoding 16 MB.
 */
export function variantForWidth(pointsWide: number, pixelRatio = 2): ImageVariant {
  const needed = pointsWide * Math.min(Math.max(pixelRatio, 1), 3);
  if (needed <= IMAGE_VARIANTS.thumb) return 'thumb';
  if (needed <= IMAGE_VARIANTS.card) return 'card';
  return 'hero';
}
