/**
 * Photos on a ReUse listing: the three-photo cap, and one upload.
 *
 * ## Why a listing needs a photo at all
 *
 * A second-hand chair is bought with the eyes. Without a photograph the grid and the
 * item sheet fall back to a drawn tile, so every listing a neighbour posts looks like
 * the same placeholder — and "why is this one real?" has no answer on the card.
 *
 * ## What is stored
 *
 * The object key (`reuse/<uid>/<date>/<uuid>.jpg`), never a domain. `reuse_listings.
 * image_paths` is the column 179 designed for exactly this and the cards already read
 * it through `firstAsset` → `assetUrl`, which joins the host from one env variable.
 *
 * ## Why the cap lives here
 *
 * The table's check allows at most three (`reuse_image_paths_len`, 179). The sheet
 * enforces the same number before a fourth upload starts, so the seller sees the
 * button disappear instead of reading a database error after the photo is already in
 * the bucket.
 */
import * as ImagePicker from 'expo-image-picker';
import { assetUrl } from '@zaff-it/shared/media';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { confirmPermissionDisclosure } from '@/shared/utils/permissionDisclosure';
import { useAppStore } from '@/store/useAppStore';

/* The cap and the three array helpers are pure, so they live in `reuseModel` beside
 * the rest of the listing rules and can be tested without an uploader. Re-exported
 * here so the post sheet has one import for the whole photo concern. */
export { REUSE_PHOTO_MAX, addReusePhoto, canAddReusePhoto, removeReusePhoto } from './reuseModel';

/** The URL a stored path is shown from; null for a row with no photo. */
export function reusePhotoUrl(path: string | null | undefined): string | null {
  return assetUrl(path);
}

export type ReusePhotoOutcome =
  { status: 'picked'; path: string } | { status: 'cancelled' } | { status: 'failed' };

/* React Native has no guaranteed `atob`, so the base64 → bytes loop is local (the
 * same small loop `usePropertyPhoto` and `RequestItScreen` carry). */
function decodeBase64(input: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = input.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const value = chars.indexOf(clean[i]);
    if (value < 0) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[index] = (buffer >> bits) & 0xff;
      index += 1;
    }
  }
  return out.subarray(0, index);
}

/**
 * Pick one picture and put it in R2 under the seller's own prefix.
 *
 * The upload goes through `r2-presign-upload` with the `reuse_photo` purpose: the
 * bucket has no write policy for customers (by design), and the presigner is where
 * the caller's role is checked and the key is put under their own user id. The exact
 * byte count is declared up front because the presigned URL signs it — R2 refuses a
 * PUT whose body is any other size.
 */
export async function pickReusePhoto(): Promise<ReusePhotoOutcome> {
  if (!isSupabaseConfigured()) return { status: 'failed' };

  const existing = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (!existing.granted) {
    const ok = await confirmPermissionDisclosure('library', useAppStore.getState().language);
    if (!ok) return { status: 'cancelled' };
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return { status: 'cancelled' };
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.6,
    base64: true,
    exif: false,
  });
  if (picked.canceled || picked.assets.length === 0) return { status: 'cancelled' };

  const asset = picked.assets[0];
  if (!asset.base64) return { status: 'failed' };
  const ext = asset.uri.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
  const bytes = decodeBase64(asset.base64);
  if (bytes.byteLength === 0) return { status: 'failed' };

  try {
    const { data, error } = await supabase.functions.invoke('r2-presign-upload', {
      body: {
        purpose: 'reuse_photo',
        content_type: `image/${ext}`,
        file_ext: ext,
        size_bytes: bytes.byteLength,
      },
    });
    const presign = data as { upload_url?: string; object_key?: string } | null;
    if (error || !presign?.upload_url || !presign.object_key) return { status: 'failed' };

    const put = await fetch(presign.upload_url, {
      method: 'PUT',
      headers: {
        'Content-Type': `image/${ext}`,
        'Content-Length': String(bytes.byteLength),
      },
      body: bytes,
    });
    if (!put.ok) return { status: 'failed' };

    return { status: 'picked', path: presign.object_key };
  } catch {
    return { status: 'failed' };
  }
}
