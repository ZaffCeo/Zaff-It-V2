/**
 * Object key → CDN URL, in one place.
 *
 * The database deliberately stores no URLs. A URL outlives the asset it points
 * at: purge the photo and the row still renders a 404 that no query can see.
 * `store_product_photos` therefore exposes `object_key`, and the base comes from
 * the deployment — one value, one place, and a client that cannot resolve it
 * falls back to bundled pack art instead of a broken tile.
 *
 * `EXPO_PUBLIC_MEDIA_BASE_URL` is the R2 public host (or the CDN in front of it),
 * documented in `.env.example` and `BACKEND_CONNECT.md` since the first presigned
 * upload. Unset is a supported state: the app still works, it just shows the
 * bundled art — which is also the fallback when a photo is purged.
 */
const RAW_BASE = process.env.EXPO_PUBLIC_MEDIA_BASE_URL ?? '';

/** Trailing slashes on one side and leading slashes on the other make `//`. */
export function mediaPublicUrl(objectKey: string | null | undefined): string | null {
  if (!objectKey) return null;
  const base = RAW_BASE.trim().replace(/\/+$/, '');
  if (!base) return null;
  return `${base}/${objectKey.replace(/^\/+/, '')}`;
}

/** For tests and for a settings screen that wants to say whether photos are on. */
export function isMediaCdnConfigured(): boolean {
  return RAW_BASE.trim().length > 0;
}
