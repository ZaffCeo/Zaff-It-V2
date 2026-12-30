/**
 * One property photo, picked, uploaded, and returned as a public URL.
 *
 * The upload goes through `r2-presign-upload` with the `property_photo` purpose rather
 * than straight into a bucket: the bucket has no write policy for customers (by design,
 * see 175), and the presigner is where the caller's role is checked and the object key
 * is put under their own user id.
 *
 * Decoding is the same small loop `RequestItScreen` uses — React Native has no
 * guaranteed `atob`, and pulling a polyfill in for one photo is a dependency for
 * nothing.
 *
 * A picked photo that fails to upload returns `null` and the sheet says so; silently
 * posting a listing without the picture the owner chose would be the worse outcome.
 */
import * as ImagePicker from 'expo-image-picker';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { confirmPermissionDisclosure } from '@/shared/utils/permissionDisclosure';
import { useAppStore } from '@/store/useAppStore';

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

export type PhotoOutcome =
  { status: 'picked'; url: string } | { status: 'cancelled' } | { status: 'failed' };

export async function pickAndUploadPropertyPhoto(): Promise<PhotoOutcome> {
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
    /* The presigner requires the exact byte size and signs it into the URL: R2 refuses
     * a PUT whose body is any other length. Without `size_bytes` the request failed
     * validation before an upload URL was ever handed out. */
    const { data, error } = await supabase.functions.invoke('r2-presign-upload', {
      body: {
        purpose: 'property_photo',
        content_type: `image/${ext}`,
        file_ext: ext,
        size_bytes: bytes.byteLength,
      },
    });
    const presign = data as {
      upload_url?: string;
      object_key?: string;
      public_url?: string;
    } | null;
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

    /* The presigner only hand back a public URL when the bucket has a public base
     * configured; a private bucket is a deployment problem, not the owner's, and the
     * listing still goes up without the picture. */
    const url = presign.public_url ?? null;
    return url ? { status: 'picked', url } : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}
