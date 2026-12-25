/**
 * ZISE media gateway — the only way a file enters or leaves the registry.
 *
 * ── WHAT THIS REPLACES, AND WHY ────────────────────────────────────────────
 * `r2-presign-upload` presigns a PUT and records nothing. Two consequences, both
 * real:
 *
 *   1. It returns a **public URL before the bytes exist**. Anything the client
 *      uploads is served from the CDN immediately, unverified, forever.
 *   2. Nothing knows who owns an object or what it is for, so nothing can delete
 *      it, bill it, or prove it belongs to the person who says it does.
 *
 * This function keeps the one part that was right — small, short-lived, direct
 * signed URLs so large files never pass through a function — and puts a registry
 * row in front of it.
 *
 * ── THE FOUR ACTIONS ───────────────────────────────────────────────────────
 *   init     authenticate → authorise by purpose → validate → quota → reserve an
 *            asset row (`quarantined`) + an upload session → return a signed PUT
 *   confirm  ask the *storage provider* what arrived; compare size and type (and
 *            a real checksum for small private objects) → `ready`
 *   read     public: a CDN URL for a `ready` asset only. private: a short signed
 *            URL, and only if the caller can already see the row under RLS
 *   abort    the client gave up; the reservation is released and the object (if
 *            any) removed
 *
 * ── WHAT IT DELIBERATELY DOES NOT DO ───────────────────────────────────────
 *   - It does not trust `content_type` from the client beyond using it as the
 *     *declared* value to compare against the provider's own answer.
 *   - It does not transform images. Derivative generation is a background job;
 *     putting it in the upload path is how an upload becomes a timeout.
 *   - It does not know what a "purpose" is — that vocabulary lives in one place
 *     (`_shared/zise.ts`, generated from `packages/shared/src/zise.ts`) and a
 *     test fails the build if the two drift.
 */
import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

import {
  PURPOSE_RULES,
  QUOTA_ALARM_BANDS,
  canInitPurpose,
  isZisePurpose,
  objectKeyFor,
  quotaBand,
  validateUploadInit,
  wouldExceedQuota,
  type ZiseFailure,
  type ZisePurpose,
} from '../_shared/zise.ts';
import {
  r2Adapter,
  supabasePrivateAdapter,
  type StorageAdapter,
} from '../_shared/storageAdapter.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UPLOAD_EXPIRY_SECONDS = 120;
const READ_EXPIRY_SECONDS = 300;
/** Above this, a private object is verified by size only — streaming bytes through a function is the thing we are avoiding. */
const CHECKSUM_MAX_BYTES = 8 * 1024 * 1024;

interface Json {
  [key: string]: unknown;
}

function json(status: number, body: Json): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function fail(status: number, code: string, message: string, requestId: string): Response {
  return json(status, { error: { code, message, request_id: requestId } });
}

function validationFailure(f: ZiseFailure, requestId: string): Response {
  const status = f.code === 'QUOTA_EXCEEDED' ? 413 : f.code === 'NOT_OWNER' ? 403 : 400;
  return fail(status, f.code, f.message, requestId);
}

/* ══════════════════════════════════════════════════════════════════════════
 * Environment
 * ══════════════════════════════════════════════════════════════════════════ */

interface Env {
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
  publicBucket: string;
  privateBucket: string;
  r2AccountId: string;
  r2AccessKeyId: string;
  r2SecretAccessKey: string;
  r2PublicBaseUrl: string | null;
  /** Per-owner ceiling. Internal policy, not a provider limit. */
  quotaBytes: number;
}

function readEnv(): Env | null {
  const e = Deno.env;
  const supabaseUrl = e.get('SUPABASE_URL');
  const anonKey = e.get('SUPABASE_ANON_KEY');
  const serviceKey = e.get('SUPABASE_SERVICE_ROLE_KEY');
  const r2AccountId = e.get('R2_ACCOUNT_ID');
  const r2AccessKeyId = e.get('R2_ACCESS_KEY_ID');
  const r2SecretAccessKey = e.get('R2_SECRET_ACCESS_KEY');
  const publicBucket = e.get('R2_BUCKET_NAME');
  const privateBucket = e.get('MEDIA_PRIVATE_BUCKET') ?? 'media-private';

  if (
    !supabaseUrl ||
    !anonKey ||
    !serviceKey ||
    !r2AccountId ||
    !r2AccessKeyId ||
    !r2SecretAccessKey ||
    !publicBucket
  ) {
    return null;
  }

  return {
    supabaseUrl,
    anonKey,
    serviceKey,
    publicBucket,
    privateBucket,
    r2AccountId,
    r2AccessKeyId,
    r2SecretAccessKey,
    r2PublicBaseUrl: e.get('R2_PUBLIC_BASE_URL') ?? null,
    // 512 MB default: small enough to notice, large enough for a shop's photos.
    quotaBytes: Number(e.get('MEDIA_QUOTA_BYTES') ?? 512 * 1024 * 1024),
  };
}

/* ══════════════════════════════════════════════════════════════════════════
 * init
 * ══════════════════════════════════════════════════════════════════════════ */

// deno-lint-ignore no-explicit-any
async function handleInit(env: Env, admin: any, userId: string, body: Json, requestId: string) {
  const validated = validateUploadInit({
    purpose: String(body.purpose ?? ''),
    mimeType: String(body.mime_type ?? ''),
    byteSize: Number(body.byte_size ?? 0),
    sha256: String(body.sha256 ?? ''),
    idempotencyKey: (body.idempotency_key as string | null | undefined) ?? null,
    entityType: (body.entity_type as string | null | undefined) ?? null,
    entityId: (body.entity_id as string | null | undefined) ?? null,
  });
  if (!validated.ok) return validationFailure(validated, requestId);

  const { data: roleRows, error: roleErr } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .eq('is_active', true);
  if (roleErr) return fail(500, 'INTERNAL_ERROR', 'Could not read roles', requestId);

  const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
  if (!canInitPurpose(validated.purpose, roles)) {
    return fail(403, 'PURPOSE_NOT_ALLOWED', `Role cannot upload ${validated.purpose}`, requestId);
  }

  /* ── Idempotency ──────────────────────────────────────────────────────────
   * A retried init must return the same reservation, not mint a second object.
   * The unique index is (owner, idempotency_key), so a concurrent duplicate is
   * resolved by the database: we look first, and if two requests race, the loser
   * gets a unique violation and re-reads.
   */
  if (validated.idempotencyKey) {
    const existing = await findSession(admin, userId, validated.idempotencyKey);
    if (existing) {
      const adapter = adapterFor(env, existing.provider);
      const upload = await adapter.presignUpload({
        objectKey: existing.objectKey,
        contentType: validated.mimeType,
        expiresInSeconds: UPLOAD_EXPIRY_SECONDS,
      });
      return json(200, {
        request_id: requestId,
        idempotent_replay: true,
        asset_id: existing.assetId,
        session_id: existing.sessionId,
        object_key: existing.objectKey,
        upload,
        expires_at: existing.sessionExpiresAt,
      });
    }
  }

  /* ── Quota ────────────────────────────────────────────────────────────────
   * One function computes this (`media_owner_usage`) so the gateway and the admin
   * screen cannot disagree about how full an account is.
   */
  const { data: usageRows, error: usageErr } = await admin.rpc('media_owner_usage', {
    p_owner: userId,
  });
  if (usageErr) return fail(500, 'INTERNAL_ERROR', 'Could not read usage', requestId);
  const usage = Array.isArray(usageRows) ? usageRows[0] : usageRows;
  const used = Number(usage?.live_bytes ?? 0);
  const inFlight = Number(usage?.in_flight_bytes ?? 0);

  /*
   * In-flight reservations are added to live bytes here rather than passed
   * separately: the contract takes one "live" number, and a reservation is live —
   * the bytes are already occupying storage the moment the PUT succeeds.
   */
  if (
    wouldExceedQuota({
      liveBytes: used + inFlight,
      incomingBytes: validated.byteSize,
      limitBytes: env.quotaBytes,
    })
  ) {
    return fail(
      413,
      'QUOTA_EXCEEDED',
      `Storage quota reached (${quotaBand(used + inFlight, env.quotaBytes)} at ` +
        `${Math.round(((used + inFlight) / env.quotaBytes) * 100)}% of ${env.quotaBytes} bytes). ` +
        `Internal thresholds are ${QUOTA_ALARM_BANDS.map((b) => `${b * 100}%`).join(', ')}.`,
      requestId,
    );
  }

  /* ── Reserve ─────────────────────────────────────────────────────────────── */
  const rule = PURPOSE_RULES[validated.purpose];
  const uuid = crypto.randomUUID();
  const ymd = new Date().toISOString().slice(0, 10);
  const objectKey = objectKeyFor({
    purpose: validated.purpose,
    ownerUserId: userId,
    ext: validated.ext,
    uuid,
    ymd,
  });
  const adapter = adapterFor(env, rule.provider);

  const { data: asset, error: assetErr } = await admin
    .from('media_assets')
    .insert({
      owner_user_id: userId,
      purpose: validated.purpose,
      namespace: rule.namespace,
      visibility: rule.visibility,
      storage_provider: rule.provider,
      bucket_name: adapter.bucket,
      object_key: objectKey,
      mime_type: validated.mimeType,
      byte_size: validated.byteSize,
      sha256_hash: validated.sha256,
      entity_type: validated.entityType,
      entity_id: validated.entityId,
      status: 'quarantined',
    })
    .select('id, status, expires_at')
    .single();
  if (assetErr || !asset) {
    return fail(
      500,
      'INTERNAL_ERROR',
      `Could not reserve the asset: ${assetErr?.message}`,
      requestId,
    );
  }

  const { data: session, error: sessionErr } = await admin
    .from('media_upload_sessions')
    .insert({
      asset_id: asset.id,
      owner_user_id: userId,
      idempotency_key: validated.idempotencyKey,
    })
    .select('id, expires_at')
    .single();

  if (sessionErr || !session) {
    /*
     * A unique violation here means a concurrent request with the same key won
     * the race. Its reservation is the one that survives; ours is withdrawn so a
     * retry cannot leave two quarantined rows for one upload.
     */
    await admin.from('media_assets').delete().eq('id', asset.id);
    if ((sessionErr?.code ?? '') === '23505' && validated.idempotencyKey) {
      const existing = await findSession(admin, userId, validated.idempotencyKey);
      if (existing) {
        return json(200, {
          request_id: requestId,
          idempotent_replay: true,
          asset_id: existing.assetId,
          session_id: existing.sessionId,
          object_key: existing.objectKey,
          expires_at: existing.sessionExpiresAt,
        });
      }
    }
    return fail(500, 'INTERNAL_ERROR', 'Could not open an upload session', requestId);
  }

  const upload = await adapter.presignUpload({
    objectKey,
    contentType: validated.mimeType,
    expiresInSeconds: UPLOAD_EXPIRY_SECONDS,
  });

  await admin.from('media_access_logs').insert({
    asset_id: asset.id,
    accessed_by_user_id: userId,
    action: 'upload_init',
  });

  return json(201, {
    request_id: requestId,
    asset_id: asset.id,
    session_id: session.id,
    object_key: objectKey,
    bucket: adapter.bucket,
    provider: rule.provider,
    upload,
    // Present only for a public purpose, and only as the *future* URL — an asset
    // in quarantine has none that works (see `publicUrlFor`).
    public_url: null,
    expires_at: session.expires_at,
    confirm_required: true,
  });
}

/* ══════════════════════════════════════════════════════════════════════════
 * confirm
 * ══════════════════════════════════════════════════════════════════════════ */

// deno-lint-ignore no-explicit-any
async function handleConfirm(env: Env, admin: any, userId: string, body: Json, requestId: string) {
  const assetId = String(body.asset_id ?? '');
  if (!assetId) return fail(400, 'VALIDATION_ERROR', 'asset_id is required', requestId);

  const { data: asset, error } = await admin
    .from('media_assets')
    .select(
      'id, owner_user_id, purpose, visibility, storage_provider, bucket_name, object_key, mime_type, byte_size, sha256_hash, status',
    )
    .eq('id', assetId)
    .maybeSingle();

  if (error) return fail(500, 'INTERNAL_ERROR', error.message, requestId);
  if (!asset) return fail(404, 'VALIDATION_ERROR', 'No such asset', requestId);
  if (asset.owner_user_id !== userId) {
    return fail(403, 'NOT_OWNER', 'This asset belongs to someone else', requestId);
  }
  if (asset.status !== 'quarantined') {
    // Already confirmed: answering truthfully is better than a second transition.
    return json(200, { request_id: requestId, asset_id: asset.id, status: asset.status });
  }

  if (!isZisePurpose(asset.purpose)) {
    return fail(500, 'INTERNAL_ERROR', 'Stored purpose is not in the contract', requestId);
  }

  /* ── Ask the provider, not the client ─────────────────────────────────────── */
  const adapter = adapterFor(env, asset.storage_provider as 'r2' | 'supabase_private');
  const head = await adapter.head(asset.object_key);

  if (!head.exists) {
    await admin
      .from('media_upload_sessions')
      .update({ status: 'aborted' })
      .eq('asset_id', asset.id);
    return fail(409, 'UPLOAD_MISSING', 'Nothing arrived at the storage provider', requestId);
  }

  if (head.byteSize !== null && head.byteSize !== Number(asset.byte_size)) {
    await admin
      .from('media_assets')
      .update({
        status: 'rejected',
        rejection_reason: `size mismatch: declared ${asset.byte_size}, stored ${head.byteSize}`,
      })
      .eq('id', asset.id);
    await admin
      .from('media_upload_sessions')
      .update({ status: 'aborted' })
      .eq('asset_id', asset.id);
    return fail(
      409,
      'UPLOAD_MISMATCH',
      `Declared ${asset.byte_size} bytes, provider has ${head.byteSize}`,
      requestId,
    );
  }

  if (head.contentType && !head.contentType.startsWith(asset.mime_type)) {
    await admin
      .from('media_assets')
      .update({
        status: 'rejected',
        rejection_reason: `type mismatch: declared ${asset.mime_type}, stored ${head.contentType}`,
      })
      .eq('id', asset.id);
    await admin
      .from('media_upload_sessions')
      .update({ status: 'aborted' })
      .eq('asset_id', asset.id);
    return fail(
      409,
      'UPLOAD_MISMATCH',
      `Declared ${asset.mime_type}, provider has ${head.contentType}`,
      requestId,
    );
  }

  /*
   * Checksum. A full hash means downloading the object; doing that for every
   * upload would put the bytes back through a function, which is the thing the
   * presigned path exists to avoid. So: verify exactly when it is cheap and the
   * file is private (KYC, prescriptions), and otherwise record that the declared
   * hash was not re-derived.
   */
  let checksumVerified = false;
  if (Number(asset.byte_size) <= CHECKSUM_MAX_BYTES) {
    try {
      const readUrl = await adapter.signedRead({
        objectKey: asset.object_key,
        expiresInSeconds: 60,
      });
      const res = await fetch(readUrl);
      if (res.ok) {
        const bytes = await res.arrayBuffer();
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
          '',
        );
        if (hex !== asset.sha256_hash) {
          await admin
            .from('media_assets')
            .update({ status: 'rejected', rejection_reason: 'checksum mismatch' })
            .eq('id', asset.id);
          await admin
            .from('media_upload_sessions')
            .update({ status: 'aborted' })
            .eq('asset_id', asset.id);
          return fail(
            409,
            'UPLOAD_MISMATCH',
            'Checksum does not match the declared sha256',
            requestId,
          );
        }
        checksumVerified = true;
      }
    } catch {
      /*
       * A failed re-read must not fail the upload. Size and type already came
       * from the provider; the checksum stays unverified, and `checksum_verified`
       * says so in the response rather than pretending otherwise.
       */
      checksumVerified = false;
    }
  }

  const { error: readyErr } = await admin
    .from('media_assets')
    .update({ status: 'ready', rejection_reason: null })
    .eq('id', asset.id)
    .eq('status', 'quarantined');
  if (readyErr) return fail(500, 'INTERNAL_ERROR', readyErr.message, requestId);

  await admin
    .from('media_upload_sessions')
    .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
    .eq('asset_id', asset.id)
    .eq('status', 'issued');

  await admin.from('media_access_logs').insert({
    asset_id: asset.id,
    accessed_by_user_id: userId,
    action: 'confirm',
  });

  return json(200, {
    request_id: requestId,
    asset_id: asset.id,
    status: 'ready',
    checksum_verified: checksumVerified,
    public_url: adapter.publicUrl(asset.object_key),
  });
}

/* ══════════════════════════════════════════════════════════════════════════
 * read
 * ══════════════════════════════════════════════════════════════════════════ */

// deno-lint-ignore no-explicit-any
async function handleRead(
  env: Env,
  admin: any,
  userClient: any,
  userId: string,
  body: Json,
  requestId: string,
) {
  const assetId = String(body.asset_id ?? '');
  if (!assetId) return fail(400, 'VALIDATION_ERROR', 'asset_id is required', requestId);

  /*
   * Read through the *user's* client, not the service role. RLS decides whether
   * this person may see this row at all — owner, admin, or the merchant/rider
   * attached to the order. Asking the service role and then re-implementing those
   * rules in TypeScript is how two copies of an authorisation rule appear and one
   * of them is wrong.
   */
  const { data: asset, error } = await userClient
    .from('media_assets')
    .select('id, owner_user_id, visibility, storage_provider, object_key, status, mime_type')
    .eq('id', assetId)
    .maybeSingle();

  if (error) return fail(500, 'INTERNAL_ERROR', error.message, requestId);
  if (!asset) return fail(403, 'NOT_OWNER', 'Not visible to this caller', requestId);

  if (asset.status !== 'ready') {
    return fail(409, 'UPLOAD_MISSING', `Asset is ${asset.status}`, requestId);
  }

  const adapter = adapterFor(env, asset.storage_provider as 'r2' | 'supabase_private');

  if (asset.visibility === 'public') {
    const url = adapter.publicUrl(asset.object_key);
    if (!url) return fail(500, 'INTERNAL_ERROR', 'Public asset has no CDN base URL', requestId);
    return json(200, {
      request_id: requestId,
      asset_id: asset.id,
      url,
      kind: 'public',
      expires_in: null,
    });
  }

  const url = await adapter.signedRead({
    objectKey: asset.object_key,
    expiresInSeconds: READ_EXPIRY_SECONDS,
  });

  // Signed reads of private media are the access that matters; log them.
  await admin.from('media_access_logs').insert({
    asset_id: asset.id,
    accessed_by_user_id: userId,
    action: 'signed_read',
  });

  return json(200, {
    request_id: requestId,
    asset_id: asset.id,
    url,
    kind: 'signed',
    expires_in: READ_EXPIRY_SECONDS,
    mime_type: asset.mime_type,
  });
}

/* ══════════════════════════════════════════════════════════════════════════
 * abort
 * ══════════════════════════════════════════════════════════════════════════ */

// deno-lint-ignore no-explicit-any
async function handleAbort(env: Env, admin: any, userId: string, body: Json, requestId: string) {
  const assetId = String(body.asset_id ?? '');
  if (!assetId) return fail(400, 'VALIDATION_ERROR', 'asset_id is required', requestId);

  const { data: asset } = await admin
    .from('media_assets')
    .select('id, owner_user_id, storage_provider, object_key, status')
    .eq('id', assetId)
    .maybeSingle();

  if (!asset) return fail(404, 'VALIDATION_ERROR', 'No such asset', requestId);
  if (asset.owner_user_id !== userId) return fail(403, 'NOT_OWNER', 'Not your asset', requestId);
  if (asset.status !== 'quarantined') {
    return fail(409, 'ALREADY_CONFIRMED', `Asset is ${asset.status}`, requestId);
  }

  const adapter = adapterFor(env, asset.storage_provider as 'r2' | 'supabase_private');
  try {
    await adapter.remove(asset.object_key);
  } catch {
    // Best-effort: the sweeper will catch an orphan whose object outlived the row.
  }

  await admin.from('media_upload_sessions').update({ status: 'aborted' }).eq('asset_id', asset.id);
  await admin.from('media_assets').delete().eq('id', asset.id).eq('status', 'quarantined');

  return json(200, { request_id: requestId, asset_id: assetId, status: 'aborted' });
}

/* ══════════════════════════════════════════════════════════════════════════
 * Plumbing
 * ══════════════════════════════════════════════════════════════════════════ */

function adapterFor(env: Env, provider: 'r2' | 'supabase_private'): StorageAdapter {
  if (provider === 'r2') {
    return r2Adapter({
      accountId: env.r2AccountId,
      bucket: env.publicBucket,
      accessKeyId: env.r2AccessKeyId,
      secretAccessKey: env.r2SecretAccessKey,
      publicBaseUrl: env.r2PublicBaseUrl,
    });
  }
  const admin = createClient(env.supabaseUrl, env.serviceKey);

  return supabasePrivateAdapter({ serviceClient: admin, bucket: env.privateBucket });
}

// deno-lint-ignore no-explicit-any
async function findSession(admin: any, userId: string, key: string) {
  const { data } = await admin
    .from('media_upload_sessions')
    .select('id, asset_id, status, expires_at, media_assets(object_key, storage_provider, status)')
    .eq('owner_user_id', userId)
    .eq('idempotency_key', key)
    .maybeSingle();

  if (!data) return null;
  const asset = Array.isArray(data.media_assets) ? data.media_assets[0] : data.media_assets;
  if (!asset || asset.status === 'purged' || asset.status === 'rejected') return null;

  return {
    sessionId: data.id as string,
    assetId: data.asset_id as string,
    objectKey: asset.object_key as string,
    provider: asset.storage_provider as 'r2' | 'supabase_private',
    sessionExpiresAt: data.expires_at as string,
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
  if (req.method !== 'POST') return fail(405, 'VALIDATION_ERROR', 'Method not allowed', requestId);

  const env = readEnv();
  if (!env) return fail(500, 'INTERNAL_ERROR', 'Server storage configuration missing', requestId);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return fail(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header', requestId);
  }

  const userClient = createClient(env.supabaseUrl, env.anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) {
    return fail(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }

  let body: Json;
  try {
    body = (await req.json()) as Json;
  } catch {
    return fail(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  const admin = createClient(env.supabaseUrl, env.serviceKey);
  const userId = authData.user.id;

  /* Per-user sliding window, the same fail-CLOSED shape every money path uses:
   * the request proceeds only on an explicit `true`, and a limiter that cannot
   * answer is a 503 rather than an unpaid-for open door. */
  const { data: rlAllowed, error: rlErr } = await admin.rpc('check_rate_limit', {
    p_key: `media:${userId}`,
    p_max: 60,
    p_window_sec: 60,
  });
  if (rlErr) {
    return fail(
      503,
      'RATE_LIMIT_UNAVAILABLE',
      'Rate limiter unreachable — thodi der baad try karein',
      requestId,
    );
  }
  if (rlAllowed !== true) {
    return fail(429, 'RATE_LIMITED', 'Too many requests — thodi der baad try karein', requestId);
  }
  const action = String(body.action ?? '');

  switch (action) {
    case 'init':
      return await handleInit(env, admin, userId, body, requestId);
    case 'confirm':
      return await handleConfirm(env, admin, userId, body, requestId);
    case 'read':
      return await handleRead(env, admin, userClient, userId, body, requestId);
    case 'abort':
      return await handleAbort(env, admin, userId, body, requestId);
    default:
      return fail(400, 'VALIDATION_ERROR', `Unknown action: ${action || '(none)'}`, requestId);
  }
});
