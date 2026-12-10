/**
 * Storage adapter — one interface, two providers, no third.
 *
 * ── WHY THIS FILE EXISTS ───────────────────────────────────────────────────
 * The v1.1 archive's gateway hard-coded three providers in an `if/else` inside
 * the request handler. That is the opposite of the "centralised adapter" its own
 * spec demanded: adding a provider meant editing the auth path, and the branches
 * drifted (one used `provider`, another `storage_provider`).
 *
 * Here a provider is an object with five methods. The gateway asks for an
 * adapter by name — which comes from the database row (`media_assets
 * .storage_provider`), not from the request — and never asks which one it got.
 *
 * ── THE TWO PROVIDERS, AND WHY ONLY TWO ────────────────────────────────────
 *   r2               public media only (`media_assets_provider_matches_visibility`)
 *   supabase_private private media only
 *
 * Tigris is deliberately absent. It is an adapter to add when R2's limits are
 * actually reached (see `docs/ZISE_CUTOUT_DECISION.md` §4.1) — not a third
 * bucket to add speculatively, and not a place for private medical files.
 */

export type ProviderName = 'r2' | 'supabase_private';

export interface PresignedUpload {
  /** Where the client PUTs the bytes. */
  url: string;
  method: 'PUT';
  /** Headers the client must send verbatim; R2 signs `content-type`. */
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export interface ObjectHead {
  exists: boolean;
  byteSize: number | null;
  contentType: string | null;
}

export interface StorageAdapter {
  readonly name: ProviderName;
  readonly bucket: string;
  /** Short-lived upload target for exactly this key. */
  presignUpload(params: {
    objectKey: string;
    contentType: string;
    expiresInSeconds: number;
  }): Promise<PresignedUpload>;
  /** What is actually there, according to the provider (never the client). */
  head(objectKey: string): Promise<ObjectHead>;
  /** Short-lived read URL. Private providers only ever reach this path. */
  signedRead(params: { objectKey: string; expiresInSeconds: number }): Promise<string>;
  /** Public CDN URL, or null when the provider has no public face. */
  publicUrl(objectKey: string): string | null;
  /** Remove an object (used by the sweeper for expired reservations). */
  remove(objectKey: string): Promise<void>;
}

/* ══════════════════════════════════════════════════════════════════════════
 * SigV4 — enough of it for R2, and no more
 * ══════════════════════════════════════════════════════════════════════════ */

const toHex = (buf: ArrayBuffer): string =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

async function hmacSha256(key: Uint8Array | string, data: string): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const rawKey = typeof key === 'string' ? enc.encode(key) : Uint8Array.from(key);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return crypto.subtle.sign('HMAC', cryptoKey, enc.encode(data));
}

async function sha256Hex(data: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)));
}

interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string | null;
}

const R2_HOST = (accountId: string) => `${accountId}.r2.cloudflarestorage.com`;

const canonicalUri = (bucket: string, objectKey: string) =>
  `/${bucket}/${objectKey.split('/').map(encodeURIComponent).join('/')}`;

/**
 * Sign an R2 request.
 *
 * `queryParams` are signed as-is (already sorted by the caller); the signature is
 * appended at the end so callers can use the URL directly. `UNSIGNED-PAYLOAD` is
 * correct for PUT with a presigned URL — the client hashes nothing, and R2 does
 * not require it on the presigned path.
 */
async function signR2(params: {
  config: R2Config;
  method: 'PUT' | 'GET' | 'HEAD' | 'DELETE';
  objectKey: string;
  contentType?: string;
  expiresInSeconds: number;
}): Promise<string> {
  const { config } = params;
  const host = R2_HOST(config.accountId);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/auto/s3/aws4_request`;

  const signedHeaderNames = params.contentType ? 'content-type;host' : 'host';
  const query = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(params.expiresInSeconds),
    'X-Amz-SignedHeaders': signedHeaderNames,
  });
  query.sort();

  const canonicalHeaders = params.contentType
    ? `content-type:${params.contentType}\nhost:${host}\n`
    : `host:${host}\n`;

  const canonicalRequest = [
    params.method,
    canonicalUri(config.bucket, params.objectKey),
    query.toString(),
    canonicalHeaders,
    signedHeaderNames,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest)].join(
    '\n',
  );

  const kDate = new Uint8Array(await hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp));
  const kRegion = new Uint8Array(await hmacSha256(kDate, 'auto'));
  const kService = new Uint8Array(await hmacSha256(kRegion, 's3'));
  const kSigning = new Uint8Array(await hmacSha256(kService, 'aws4_request'));
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  return `https://${host}${canonicalUri(config.bucket, params.objectKey)}?${query.toString()}&X-Amz-Signature=${signature}`;
}

export function r2Adapter(config: R2Config): StorageAdapter {
  return {
    name: 'r2',
    bucket: config.bucket,

    async presignUpload({ objectKey, contentType, expiresInSeconds }) {
      return {
        url: await signR2({
          config,
          method: 'PUT',
          objectKey,
          contentType,
          expiresInSeconds,
        }),
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        expiresInSeconds,
      };
    },

    async head(objectKey) {
      /*
       * A HEAD is a privileged read, so it is signed the same way a GET is. R2
       * answers 404 for a missing key; anything else in the 2xx range means the
       * object is there and `content-length` is authoritative — which is the
       * whole point of asking the provider instead of the client.
       */
      const url = await signR2({ config, method: 'HEAD', objectKey, expiresInSeconds: 60 });
      const res = await fetch(url, { method: 'HEAD' });
      if (res.status === 404) return { exists: false, byteSize: null, contentType: null };
      if (!res.ok) throw new Error(`r2 head failed: ${res.status}`);
      const length = res.headers.get('content-length');
      return {
        exists: true,
        byteSize: length === null ? null : Number(length),
        contentType: res.headers.get('content-type'),
      };
    },

    async signedRead({ objectKey, expiresInSeconds }) {
      return await signR2({ config, method: 'GET', objectKey, expiresInSeconds });
    },

    publicUrl(objectKey) {
      if (!config.publicBaseUrl) return null;
      return `${config.publicBaseUrl.replace(/\/$/, '')}/${objectKey}`;
    },

    async remove(objectKey) {
      const url = await signR2({ config, method: 'DELETE', objectKey, expiresInSeconds: 60 });
      await fetch(url, { method: 'DELETE' });
    },
  };
}

/**
 * Supabase Storage, private only.
 *
 * The interesting property: `head()` uses the *service-role* client, so the size
 * it reports cannot be influenced by the caller, and the object it checks is not
 * reachable by the caller without a signed URL.
 */
export function supabasePrivateAdapter(params: {
  // deno-lint-ignore no-explicit-any
  serviceClient: any;
  bucket: string;
}): StorageAdapter {
  const { serviceClient, bucket } = params;

  return {
    name: 'supabase_private',
    bucket,

    async presignUpload({ objectKey, expiresInSeconds }) {
      const { data, error } = await serviceClient.storage
        .from(bucket)
        .createSignedUploadUrl(objectKey, { upsert: false });
      if (error || !data?.signedUrl) {
        throw new Error(`supabase signed upload failed: ${error?.message ?? 'no url'}`);
      }
      return {
        url: data.signedUrl,
        method: 'PUT',
        headers: {},
        expiresInSeconds,
      };
    },

    async head(objectKey) {
      /*
       * `list` with a prefix, then an exact match. Storage has no HEAD endpoint
       * from the JS client, and listing one folder is cheap and exact — a
       * `metadata.size` here is the provider's own number.
       */
      const slash = objectKey.lastIndexOf('/');
      const folder = slash === -1 ? '' : objectKey.slice(0, slash);
      const name = slash === -1 ? objectKey : objectKey.slice(slash + 1);
      const { data, error } = await serviceClient.storage.from(bucket).list(folder, {
        search: name,
        limit: 100,
      });
      if (error) throw new Error(`supabase head failed: ${error.message}`);
      const hit = (data ?? []).find((o: { name: string }) => o.name === name);
      if (!hit) return { exists: false, byteSize: null, contentType: null };
      return {
        exists: true,
        byteSize: typeof hit.metadata?.size === 'number' ? hit.metadata.size : null,
        contentType:
          typeof hit.metadata?.mimetype === 'string' ? hit.metadata.mimetype : null,
      };
    },

    async signedRead({ objectKey, expiresInSeconds }) {
      const { data, error } = await serviceClient.storage
        .from(bucket)
        .createSignedUrl(objectKey, expiresInSeconds);
      if (error || !data?.signedUrl) {
        throw new Error(`supabase signed read failed: ${error?.message ?? 'no url'}`);
      }
      return data.signedUrl;
    },

    /* A private bucket has no public face. Returning null is the whole rule. */
    publicUrl() {
      return null;
    },

    async remove(objectKey) {
      await serviceClient.storage.from(bucket).remove([objectKey]);
    },
  };
}
