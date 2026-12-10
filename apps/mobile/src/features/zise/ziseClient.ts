/**
 * The app's side of the media gateway.
 *
 * Three steps, and the order is the point:
 *
 *   prepare  resize and re-encode on the phone, then hash the bytes we are
 *            actually going to send (not the ones the picker handed us)
 *   init     ask the server for permission and a signed URL
 *   confirm  tell the server it can look at the object and decide whether it is
 *            really what we said
 *
 * Nothing here trusts the picker: the size and type that reach the gateway are
 * measured from the file on disk after re-encoding.
 *
 * ── WHY THE LEGACY FILE-SYSTEM MODULE ──────────────────────────────────────
 * `expo-file-system` in SDK 58 ships a new object-oriented API, and the binary
 * upload primitive (`uploadAsync` with `BINARY_CONTENT`) plus `readAsStringAsync`
 * are still on the `legacy` entry point. Importing from the new API and calling
 * these would type-check in one Expo version and break in the next; the legacy
 * path is the stable one for binary PUTs today, and this comment exists so the
 * next reader does not "modernise" it into a bug.
 */
import { supabase } from '@/core/api/supabase';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import type { ZiseFailure } from '@zaff-it/shared/zise';

import { UPLOAD_QUALITY, type PhotoPurpose, type UploadPlan } from './uploadPlan';

export interface PreparedPhoto {
  uri: string;
  byteSize: number;
  sha256: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
}

export interface InitResult {
  asset_id: string;
  session_id: string;
  object_key: string;
  upload: { url: string; method: 'PUT'; headers: Record<string, string> };
  expires_at: string | null;
}

export type ZiseClientError =
  { kind: 'gateway'; failure: ZiseFailure } | { kind: 'network'; message: string };

function asFailure(payload: unknown): ZiseFailure {
  const body = payload as { error?: { code?: string; message?: string } } | undefined;
  return {
    ok: false,
    code: (body?.error?.code ?? 'INTERNAL_ERROR') as ZiseFailure['code'],
    message: body?.error?.message ?? 'Storage request failed.',
  };
}

/**
 * Resize + re-encode, then measure what we ended up with.
 *
 * The re-encode is what strips EXIF (including GPS) — it is not only about size.
 */
export async function preparePhoto(pickedUri: string, plan: UploadPlan): Promise<PreparedPhoto> {
  const context = ImageManipulator.manipulate(pickedUri);
  if (!plan.noResize) context.resize({ width: plan.targetWidth });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({
    compress: UPLOAD_QUALITY,
    format: SaveFormat.JPEG,
  });

  const info = await FileSystem.getInfoAsync(saved.uri);
  if (!info.exists || typeof info.size !== 'number' || info.size <= 0) {
    throw new Error('Could not read the prepared photo from disk.');
  }

  const base64 = await FileSystem.readAsStringAsync(saved.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const sha256 = await sha256OfBase64(base64);

  return {
    uri: saved.uri,
    byteSize: info.size,
    sha256,
    width: saved.width,
    height: saved.height,
    mimeType: 'image/jpeg',
  };
}

/**
 * SHA-256 of a base64 payload without a native hashing bridge call per chunk.
 *
 * `Crypto.digest` wants a Uint8Array, so the base64 is decoded here. This is why
 * the photo is resized to ≤1600 px *before* hashing: hashing a 12 MP JPEG in JS
 * is the single slowest thing this flow could do, and it would run on the shop
 * floor's phone.
 */
export async function sha256OfBase64(base64: string): Promise<string> {
  const binary = globalThis.atob ? globalThis.atob(base64) : decodeBase64Fallback(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Hermes has no `atob`; this is the same decode without the global. */
function decodeBase64Fallback(base64: string): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const ch of base64.replace(/=+$/, '')) {
    const value = chars.indexOf(ch);
    if (value === -1) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

/* ══════════════════════════════════════════════════════════════════════════
 * Gateway calls
 * ══════════════════════════════════════════════════════════════════════════ */

async function invoke(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke('zise-media-gateway', { body });
  if (error) {
    /*
     * `functions.invoke` puts a non-2xx body in `error.context`; the gateway's
     * structured failure is in there. Falling back to the generic message keeps
     * a flaky network from looking like a validation bug.
     */
    const context = (error as { context?: { body?: unknown } }).context;
    throw { kind: 'gateway', failure: asFailure(context?.body) } satisfies ZiseClientError;
  }
  return (data ?? {}) as Record<string, unknown>;
}

export async function initUpload(params: {
  purpose: PhotoPurpose;
  byteSize: number;
  sha256: string;
  entityType?: string;
  entityId?: string;
  idempotencyKey?: string;
}): Promise<InitResult> {
  const data = await invoke({
    action: 'init',
    purpose: params.purpose,
    mime_type: 'image/jpeg',
    byte_size: params.byteSize,
    sha256: params.sha256,
    entity_type: params.entityType ?? null,
    entity_id: params.entityId ?? null,
    idempotency_key: params.idempotencyKey ?? null,
  });
  return data as unknown as InitResult;
}

/**
 * PUT the bytes straight at the storage provider.
 *
 * `BINARY_CONTENT` is what makes this a raw upload instead of a multipart form —
 * R2's signature covers the body, so a form envelope would invalidate it.
 */
export async function uploadBytes(upload: InitResult['upload'], fileUri: string): Promise<void> {
  const result = await FileSystem.uploadAsync(upload.url, fileUri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: upload.headers,
  });
  if (result.status < 200 || result.status >= 300) {
    throw {
      kind: 'network',
      message: `Storage rejected the upload (HTTP ${result.status}).`,
    } satisfies ZiseClientError;
  }
}

export async function confirmUpload(assetId: string): Promise<{
  status: string;
  checksum_verified: boolean;
  public_url: string | null;
}> {
  const data = await invoke({ action: 'confirm', asset_id: assetId });
  return data as unknown as {
    status: string;
    checksum_verified: boolean;
    public_url: string | null;
  };
}

export async function abortUpload(assetId: string): Promise<void> {
  try {
    await invoke({ action: 'abort', asset_id: assetId });
  } catch {
    // Best effort: an abandoned reservation is swept, and failing to clean up
    // must never turn into an error the merchant has to dismiss.
  }
}

export async function readAsset(assetId: string): Promise<{ url: string; kind: string }> {
  const data = await invoke({ action: 'read', asset_id: assetId });
  return data as unknown as { url: string; kind: string };
}
