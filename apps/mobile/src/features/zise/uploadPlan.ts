/**
 * What to do with a photo before uploading it.
 *
 * Pure on purpose. Every decision here — resize target, quality, when to refuse
 * a photo outright — is arithmetic that runs on a phone in a shop, and the worst
 * place to discover it is wrong is a merchant staring at "upload failed".
 *
 * ── THE THREE NUMBERS ──────────────────────────────────────────────────────
 *   MAX_LONG_EDGE  1600 px. A product card renders at 320, the detail screen at
 *                  640, zoom at 1080. 1600 leaves headroom for a future 2x zoom
 *                  without shipping a 12 MP phone photo.
 *   QUALITY        0.82 JPEG. Visually indistinguishable from 0.9 on a pack shot
 *                  and ~30% smaller; below 0.75 the label text starts to smear,
 *                  which is exactly what a customer reads.
 *   MIN_LONG_EDGE  480 px. Under this, the card shows a blurry box no CDN can
 *                  rescue — better to ask for a new photo than to accept one we
 *                  will be judged on.
 *
 * ── WHY WE CONVERT ─────────────────────────────────────────────────────────
 * HEIC and PNG both arrive from phones. HEIC is not in the gateway's accepted
 * MIME list (iOS Safari cannot render it either, and the web build matters), and
 * a screenshot-PNG product photo is 5–10 MB of flat colour. Both are converted
 * to JPEG on device, which is also the step that strips EXIF — including the GPS
 * tag that would otherwise publish a merchant's home coordinates.
 */
import { PURPOSE_RULES, ZISE_MIME_TYPES, type ZiseFailure } from '@zaff-it/shared/zise';

export const MAX_LONG_EDGE = 1600;
export const MIN_LONG_EDGE = 480;
export const UPLOAD_QUALITY = 0.82;
/** Beyond this a phone photo is suspicious — reject rather than spend minutes hashing it. */
export const MAX_SOURCE_BYTES = 40 * 1024 * 1024;

export interface PickedAsset {
  uri: string;
  width: number;
  height: number;
  /** Bytes as reported by the picker, if known. */
  byteSize?: number | null;
  /** As reported by the picker; may be `image/heic`, `image/png`, … */
  mimeType?: string | null;
}

export type PhotoPurpose =
  | 'product_image'
  | 'shop_logo'
  | 'shop_banner'
  | 'merchant_kyc'
  | 'rider_shift_selfie'
  | 'customer_request_photo';

export interface UploadPlan {
  purpose: PhotoPurpose;
  /** Target width for the manipulator. Never upscales. */
  targetWidth: number;
  /** Long edge after resize, for the record. */
  longEdgeAfter: number;
  quality: number;
  mimeType: 'image/jpeg';
  ext: 'jpg';
  /** True when the source was already small enough and is uploaded unchanged in size. */
  noResize: boolean;
  /** What we will hash and declare. The real number comes back from the file system. */
  declaredBytes: number | null;
}

export interface PlanRejected {
  ok: false;
  code: 'TOO_SMALL' | 'TOO_LARGE' | 'UNREADABLE';
  message: string;
}

/**
 * The English source text for each refusal.
 *
 * Kept as a keyed table rather than inline strings because these are exactly the
 * sentences that must exist in the i18n catalogue: `<Text>` looks its children up
 * by English source, so a refusal rendered in Hindi works only if the string here
 * is byte-identical to the catalogue row. One table makes that checkable.
 */
const MESSAGES = {
  UNREADABLE: 'Could not read that photo. Try a different one.',
  TOO_SMALL: 'That photo is too small. Take another one closer to the product.',
  TOO_LARGE: 'That file is too large to process. Take a new photo with the camera.',
} as const;

export type PlanResult = { ok: true; plan: UploadPlan } | PlanRejected;

/** Aspect-correct resize target that never enlarges. */
export function targetWidthFor(width: number, height: number): number {
  const longEdge = Math.max(width, height);
  if (longEdge <= MAX_LONG_EDGE) return width;
  return Math.round((width * MAX_LONG_EDGE) / longEdge);
}

export function planPhoto(asset: PickedAsset, purpose: PhotoPurpose = 'product_image'): PlanResult {
  if (!Number.isFinite(asset.width) || !Number.isFinite(asset.height) || asset.width <= 0) {
    return { ok: false, code: 'UNREADABLE', message: MESSAGES.UNREADABLE };
  }

  const longEdge = Math.max(asset.width, asset.height);
  if (longEdge < MIN_LONG_EDGE) {
    return { ok: false, code: 'TOO_SMALL', message: MESSAGES.TOO_SMALL };
  }

  if (
    asset.byteSize !== null &&
    asset.byteSize !== undefined &&
    asset.byteSize > MAX_SOURCE_BYTES
  ) {
    return { ok: false, code: 'TOO_LARGE', message: MESSAGES.TOO_LARGE };
  }

  const targetWidth = targetWidthFor(asset.width, asset.height);
  const longEdgeAfter = Math.min(longEdge, MAX_LONG_EDGE);

  return {
    ok: true,
    plan: {
      purpose,
      targetWidth,
      longEdgeAfter,
      quality: UPLOAD_QUALITY,
      mimeType: 'image/jpeg',
      ext: 'jpg',
      noResize: targetWidth === asset.width,
      declaredBytes: null,
    },
  };
}

/**
 * The ceiling for a purpose, from the ONE table that also drives the gateway.
 * A second copy of these numbers in the app is how the client comes to accept a
 * file the server refuses.
 */
export function purposeLimitBytes(purpose: PhotoPurpose): number {
  return PURPOSE_RULES[purpose].maxBytes;
}

/** Is this a MIME the contract accepts at all? HEIC is expected to fail here. */
export function isAcceptedSourceMime(mimeType: string | null | undefined): boolean {
  if (!mimeType) return true; // unknown: let the manipulator tell us
  return (ZISE_MIME_TYPES as readonly string[]).includes(mimeType);
}

/** Map a gateway/DB failure onto something a merchant can act on. */
export function merchantMessageFor(failure: ZiseFailure): string {
  switch (failure.code) {
    case 'TOO_LARGE':
      return 'That photo is too big. Try again — we resize it on the phone before uploading.';
    case 'MIME_NOT_ALLOWED':
      return 'That file type is not supported. Use a normal camera photo.';
    case 'QUOTA_EXCEEDED':
      return 'Your storage is full. Remove a few old photos and try again.';
    case 'PURPOSE_NOT_ALLOWED':
      return 'Your account is not allowed to upload this kind of image.';
    case 'UPLOAD_MISMATCH':
    case 'UPLOAD_MISSING':
      return 'The upload did not arrive complete. Please try once more.';
    case 'EXPIRED':
      return 'The upload took too long and expired. Try again.';
    default:
      return failure.message;
  }
}
