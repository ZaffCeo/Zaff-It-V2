/**
 * One place that turns a stored path into a URL.
 *
 * The rule (from the first catalogue playbook, and the reason R2 can replace Supabase
 * Storage with one environment variable): **a database column never holds a domain**.
 * `reuse/<id>/1.webp` is stored; the host comes from here.
 *
 * If the variable is missing the path is returned unchanged, which fails visibly as a
 * broken image rather than silently pointing at somebody's old bucket.
 */
const CDN_BASE = (
  process.env.EXPO_PUBLIC_ASSET_CDN_URL ??
  process.env.EXPO_PUBLIC_MEDIA_BASE_URL ??
  ''
).replace(/\/+$/, '');

export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.replace(/^\/+/, '');
  return CDN_BASE ? `${CDN_BASE}/${clean}` : clean;
}

/** A listing's first picture, or null when the seller has not added one. */
export function firstAsset(paths: readonly string[] | null | undefined): string | null {
  if (!paths || paths.length === 0) return null;
  return assetUrl(paths[0]);
}
