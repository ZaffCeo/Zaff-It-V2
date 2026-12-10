import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^3.24.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-idempotency-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PRESIGN_EXPIRES_SECONDS = 120;
const MIN_SIGNED_URL_SECONDS = 60;
const MAX_SIGNED_URL_SECONDS = 120;
const DEFAULT_SIGNED_URL_SECONDS = 90;

const PUBLIC_NAMESPACES = ['catalog-public', 'shop-public', 'service-public'] as const;
const PRIVATE_NAMESPACES = ['user-private', 'medical-private', 'order-private', 'parchi-scan'] as const;
const ALL_NAMESPACES = [...PUBLIC_NAMESPACES, ...PRIVATE_NAMESPACES] as const;

type Namespace = (typeof ALL_NAMESPACES)[number];
type PublicNamespace = (typeof PUBLIC_NAMESPACES)[number];

const ALLOWED_ROLES_BY_NAMESPACE: Record<Namespace, string[]> = {
  'catalog-public': ['merchant', 'admin'],
  'shop-public': ['merchant', 'admin'],
  'service-public': ['merchant', 'admin'],
  'user-private': ['customer', 'merchant', 'rider', 'admin'],
  'medical-private': ['customer', 'merchant', 'admin'],
  'order-private': ['customer', 'merchant', 'rider', 'admin'],
  'parchi-scan': ['customer', 'merchant', 'admin'],
};

const MAX_BYTES_BY_NAMESPACE: Record<Namespace, number> = {
  'catalog-public': 10 * 1024 * 1024,
  'shop-public': 10 * 1024 * 1024,
  'service-public': 10 * 1024 * 1024,
  'user-private': 10 * 1024 * 1024,
  'medical-private': 15 * 1024 * 1024,
  'order-private': 10 * 1024 * 1024,
  'parchi-scan': 15 * 1024 * 1024,
};

const MIME_TO_EXT: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/avif': ['avif'],
  'application/pdf': ['pdf'],
};

const presignSchema = z.object({
  namespace: z.enum(ALL_NAMESPACES),
  mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/pdf']),
  file_ext: z.enum(['jpg', 'jpeg', 'png', 'webp', 'avif', 'pdf']),
  size_bytes: z.number().int().positive(),
  idempotency_key: z.string().trim().min(8).max(128),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  entity_type: z.string().trim().max(64).optional(),
  entity_id: z.string().uuid().optional(),
});

const confirmSchema = z.object({
  asset_id: z.string().uuid(),
  session_id: z.string().uuid().optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  actual_size_bytes: z.number().int().positive().optional(),
  variants: z
    .array(
      z.object({
        variant_name: z.enum(['original', 'thumb', 'medium', 'large', 'webp']),
        mime_type: z.string().trim().min(3).max(128),
        size_bytes: z.number().int().positive(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        object_key: z.string().trim().min(1).max(512).optional(),
        public_url: z.string().url().optional(),
      }),
    )
    .max(10)
    .optional(),
});

const signedUrlSchema = z.object({
  asset_id: z.string().uuid(),
  expires_in_seconds: z
    .number()
    .int()
    .min(MIN_SIGNED_URL_SECONDS)
    .max(MAX_SIGNED_URL_SECONDS)
    .default(DEFAULT_SIGNED_URL_SECONDS),
});

const cleanupSchema = z.object({
  dry_run: z.boolean().default(true),
  limit: z.number().int().min(1).max(500).default(100),
});

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function jsonError(status: number, code: string, message: string, requestId: string): Response {
  return jsonResponse(status, { error: { code, message, request_id: requestId } });
}

function isPublicNamespace(ns: Namespace): ns is PublicNamespace {
  return (PUBLIC_NAMESPACES as readonly string[]).includes(ns);
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacSha256(key: Uint8Array | string, data: string): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const rawKey = typeof key === 'string' ? enc.encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', cryptoKey, enc.encode(data));
}

async function sha256Hex(data: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)));
}

interface S3Config {
  provider: 'tigris' | 'r2';
  host: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl?: string;
}

function resolvePublicS3Config(): S3Config | null {
  const tigrisAccessKey = Deno.env.get('TIGRIS_ACCESS_KEY_ID');
  const tigrisSecretKey = Deno.env.get('TIGRIS_SECRET_ACCESS_KEY');
  const tigrisBucket = Deno.env.get('TIGRIS_BUCKET_NAME');
  const tigrisEndpoint = (Deno.env.get('TIGRIS_ENDPOINT_URL') ?? 'https://fly.storage.tigris.dev')
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '');
  const tigrisPublicBaseUrl = Deno.env.get('TIGRIS_PUBLIC_BASE_URL');

  if (tigrisAccessKey && tigrisSecretKey && tigrisBucket) {
    return {
      provider: 'tigris',
      host: tigrisEndpoint,
      region: Deno.env.get('TIGRIS_REGION') ?? 'auto',
      bucket: tigrisBucket,
      accessKeyId: tigrisAccessKey,
      secretAccessKey: tigrisSecretKey,
      publicBaseUrl: tigrisPublicBaseUrl,
    };
  }

  // Optional Cloudflare R2 fallback if Tigris is not configured
  const r2AccountId = Deno.env.get('R2_ACCOUNT_ID');
  const r2AccessKey = Deno.env.get('R2_ACCESS_KEY_ID');
  const r2SecretKey = Deno.env.get('R2_SECRET_ACCESS_KEY');
  const r2Bucket = Deno.env.get('R2_BUCKET_NAME');
  const r2PublicBaseUrl = Deno.env.get('R2_PUBLIC_BASE_URL');

  if (r2AccountId && r2AccessKey && r2SecretKey && r2Bucket) {
    return {
      provider: 'r2',
      host: `${r2AccountId}.r2.cloudflarestorage.com`,
      region: 'auto',
      bucket: r2Bucket,
      accessKeyId: r2AccessKey,
      secretAccessKey: r2SecretKey,
      publicBaseUrl: r2PublicBaseUrl,
    };
  }

  return null;
}

async function presignS3Url(params: {
  config: S3Config;
  method: 'PUT' | 'HEAD' | 'DELETE';
  objectKey: string;
  expiresInSeconds: number;
  contentType?: string;
  contentLength?: number;
}): Promise<string> {
  const { config, method, objectKey, expiresInSeconds, contentType, contentLength } = params;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const canonicalUri = `/${config.bucket}/${objectKey.split('/').map(encodeURIComponent).join('/')}`;

  const headerPairs: Array<[string, string]> = [['host', config.host]];
  if (contentLength !== undefined) {
    headerPairs.push(['content-length', String(contentLength)]);
  }
  if (contentType) {
    headerPairs.push(['content-type', contentType]);
  }
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));

  const signedHeaders = headerPairs.map(([k]) => k).join(';');
  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v}\n`).join('');

  const query = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresInSeconds),
    'X-Amz-SignedHeaders': signedHeaders,
  });
  query.sort();

  const canonicalRequest = [
    method,
    canonicalUri,
    query.toString(),
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = new Uint8Array(await hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp));
  const kRegion = new Uint8Array(await hmacSha256(kDate, config.region));
  const kService = new Uint8Array(await hmacSha256(kRegion, 's3'));
  const kSigning = new Uint8Array(await hmacSha256(kService, 'aws4_request'));
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  return `https://${config.host}${canonicalUri}?${query.toString()}&X-Amz-Signature=${signature}`;
}

async function authenticateRequest(
  req: Request,
  supabaseUrl: string,
  anonKey: string,
  adminClient: SupabaseClient,
): Promise<{ userId: string; roles: string[] } | null> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) return null;

  const { data: roleRows } = await adminClient
    .from('user_roles')
    .select('role')
    .eq('user_id', authData.user.id)
    .eq('is_active', true);

  return {
    userId: authData.user.id,
    roles: (roleRows ?? []).map((r) => r.role as string),
  };
}

async function handlePresign(
  req: Request,
  adminClient: SupabaseClient,
  userId: string,
  roles: string[],
  requestId: string,
): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  const parsed = presignSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid presign request payload', requestId);
  }

  const { namespace, mime_type, file_ext, size_bytes, idempotency_key, sha256, entity_type, entity_id } = parsed.data;

  // Validate extension matches MIME type
  const validExts = MIME_TO_EXT[mime_type] ?? [];
  if (!validExts.includes(file_ext)) {
    return jsonError(400, 'VALIDATION_ERROR', `File extension .${file_ext} does not match ${mime_type}`, requestId);
  }

  // Restrict PDFs to private/document namespaces
  if (mime_type === 'application/pdf' && isPublicNamespace(namespace)) {
    return jsonError(400, 'VALIDATION_ERROR', 'PDF uploads are not permitted in public media namespaces', requestId);
  }

  // Validate max size_bytes for namespace
  const maxBytes = MAX_BYTES_BY_NAMESPACE[namespace];
  if (size_bytes > maxBytes) {
    return jsonError(
      400,
      'VALIDATION_ERROR',
      `File size ${size_bytes} exceeds maximum ${maxBytes} bytes for ${namespace}`,
      requestId,
    );
  }

  // Authorize caller role for namespace
  const allowedRoles = ALLOWED_ROLES_BY_NAMESPACE[namespace];
  if (!roles.some((r) => allowedRoles.includes(r))) {
    return jsonError(403, 'FORBIDDEN', `Insufficient role for namespace ${namespace}`, requestId);
  }

  // Idempotency check
  const { data: existingSession } = await adminClient
    .from('media_upload_sessions')
    .select('id, asset_id, status, provider, object_key, expires_at')
    .eq('owner_id', userId)
    .eq('idempotency_key', idempotency_key)
    .maybeSingle();

  if (existingSession && new Date(existingSession.expires_at).getTime() > Date.now()) {
    return jsonResponse(200, {
      idempotent_replay: true,
      session_id: existingSession.id,
      asset_id: existingSession.asset_id,
      status: existingSession.status,
      provider: existingSession.provider,
      object_key: existingSession.object_key,
      expires_at: existingSession.expires_at,
    });
  }

  const assetId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const dateFolder = new Date().toISOString().slice(0, 10);
  const objectKey = `${namespace}/${userId}/${dateFolder}/${assetId}.${file_ext}`;
  const expiresAt = new Date(Date.now() + PRESIGN_EXPIRES_SECONDS * 1000).toISOString();
  const quarantineExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  let provider: 'tigris' | 'r2' | 'supabase_private';
  let bucket: string;
  let uploadUrl: string;
  let uploadHeaders: Record<string, string> = {};
  let publicUrl: string | null = null;

  if (isPublicNamespace(namespace)) {
    const s3Config = resolvePublicS3Config();
    if (!s3Config) {
      return jsonError(500, 'INTERNAL_ERROR', 'Public storage (Tigris/R2) configuration missing', requestId);
    }
    provider = s3Config.provider;
    bucket = s3Config.bucket;
    uploadUrl = await presignS3Url({
      config: s3Config,
      method: 'PUT',
      objectKey,
      expiresInSeconds: PRESIGN_EXPIRES_SECONDS,
      contentType: mime_type,
      contentLength: size_bytes,
    });
    uploadHeaders = {
      'Content-Type': mime_type,
      'Content-Length': String(size_bytes),
    };
    if (s3Config.publicBaseUrl) {
      publicUrl = `${s3Config.publicBaseUrl.replace(/\/$/, '')}/${objectKey}`;
    }
  } else {
    const privateBucket = Deno.env.get('SUPABASE_PRIVATE_MEDIA_BUCKET') ?? 'zise-private-media';
    provider = 'supabase_private';
    bucket = privateBucket;
    const { data: signedData, error: signedErr } = await adminClient.storage
      .from(privateBucket)
      .createSignedUploadUrl(objectKey, { upsert: false });

    if (signedErr || !signedData?.signedUrl) {
      return jsonError(500, 'STORAGE_ERROR', 'Failed to create private signed upload URL', requestId);
    }
    uploadUrl = signedData.signedUrl;
  }

  const { error: assetErr } = await adminClient.from('media_assets').insert({
    id: assetId,
    owner_id: userId,
    namespace,
    provider,
    bucket,
    object_key: objectKey,
    mime_type,
    declared_size_bytes: size_bytes,
    sha256: sha256?.toLowerCase() ?? null,
    status: 'quarantine',
    public_url: publicUrl,
    entity_type: entity_type ?? null,
    entity_id: entity_id ?? null,
    quarantine_expires_at: quarantineExpiresAt,
  });

  if (assetErr) {
    return jsonError(500, 'DATABASE_ERROR', 'Failed to record media asset in quarantine', requestId);
  }

  const { error: sessionErr } = await adminClient.from('media_upload_sessions').insert({
    id: sessionId,
    asset_id: assetId,
    owner_id: userId,
    idempotency_key,
    namespace,
    provider,
    object_key: objectKey,
    mime_type,
    declared_size_bytes: size_bytes,
    max_size_bytes: maxBytes,
    status: 'pending',
    expires_at: expiresAt,
  });

  if (sessionErr) {
    await adminClient.from('media_assets').delete().eq('id', assetId);
    return jsonError(500, 'DATABASE_ERROR', 'Failed to create media upload session', requestId);
  }

  return jsonResponse(200, {
    session_id: sessionId,
    asset_id: assetId,
    provider,
    namespace,
    bucket,
    object_key: objectKey,
    upload_url: uploadUrl,
    upload_headers: uploadHeaders,
    public_url: publicUrl,
    status: 'quarantine',
    expires_in_seconds: PRESIGN_EXPIRES_SECONDS,
    expires_at: expiresAt,
  });
}

async function verifyUploadedObject(
  adminClient: SupabaseClient,
  asset: { provider: string; bucket: string; object_key: string; declared_size_bytes: number },
): Promise<{ exists: boolean; sizeBytes: number | null }> {
  if (asset.provider === 'supabase_private') {
    const parts = asset.object_key.split('/');
    const filename = parts.pop() ?? '';
    const folder = parts.join('/');
    const { data, error } = await adminClient.storage.from(asset.bucket).list(folder, { search: filename, limit: 5 });
    if (error || !data) return { exists: false, sizeBytes: null };
    const match = data.find((f) => f.name === filename);
    if (!match) return { exists: false, sizeBytes: null };
    const size = typeof match.metadata?.size === 'number' ? match.metadata.size : asset.declared_size_bytes;
    return { exists: true, sizeBytes: size };
  }

  const s3Config = resolvePublicS3Config();
  if (!s3Config) return { exists: false, sizeBytes: null };
  const headUrl = await presignS3Url({
    config: s3Config,
    method: 'HEAD',
    objectKey: asset.object_key,
    expiresInSeconds: 60,
  });
  const headResp = await fetch(headUrl, { method: 'HEAD' });
  if (!headResp.ok) return { exists: false, sizeBytes: null };
  const contentLength = headResp.headers.get('content-length');
  return {
    exists: true,
    sizeBytes: contentLength ? Number(contentLength) : asset.declared_size_bytes,
  };
}

async function handleConfirm(
  req: Request,
  adminClient: SupabaseClient,
  userId: string,
  roles: string[],
  requestId: string,
): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  const parsed = confirmSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid confirm payload', requestId);
  }

  const { asset_id, session_id, sha256, actual_size_bytes, variants } = parsed.data;
  const normalizedSha = sha256.toLowerCase();

  const { data: asset, error: fetchErr } = await adminClient
    .from('media_assets')
    .select('*')
    .eq('id', asset_id)
    .maybeSingle();

  if (fetchErr || !asset) {
    return jsonError(404, 'NOT_FOUND', 'Media asset not found', requestId);
  }

  const isAdmin = roles.includes('admin');
  if (asset.owner_id !== userId && !isAdmin) {
    return jsonError(403, 'FORBIDDEN', 'Only the asset owner or admin can confirm upload', requestId);
  }

  if (asset.status !== 'quarantine') {
    return jsonResponse(200, {
      asset_id: asset.id,
      status: asset.status,
      public_url: asset.public_url,
      already_confirmed: true,
    });
  }

  const verified = await verifyUploadedObject(adminClient, asset);
  if (!verified.exists) {
    return jsonError(409, 'UPLOAD_NOT_FOUND', 'Uploaded object was not found in storage', requestId);
  }

  const observedSize = verified.sizeBytes ?? actual_size_bytes ?? asset.declared_size_bytes;
  const maxBytes = MAX_BYTES_BY_NAMESPACE[asset.namespace as Namespace];
  if (observedSize <= 0 || observedSize > maxBytes || observedSize !== asset.declared_size_bytes) {
    await adminClient
      .from('media_assets')
      .update({ status: 'rejected', rejection_reason: 'size_mismatch' })
      .eq('id', asset.id);
    return jsonError(400, 'VALIDATION_ERROR', 'Uploaded object size does not match declared size bounds', requestId);
  }

  if (asset.sha256 && asset.sha256 !== normalizedSha) {
    await adminClient
      .from('media_assets')
      .update({ status: 'rejected', rejection_reason: 'sha256_mismatch' })
      .eq('id', asset.id);
    return jsonError(400, 'VALIDATION_ERROR', 'SHA-256 digest mismatch', requestId);
  }

  // Master Catalog SHA-256 deduplication for catalog-public
  let canonicalAssetId: string | null = null;
  let resolvedPublicUrl: string | null = asset.public_url;
  let deduplicated = false;

  if (asset.namespace === 'catalog-public') {
    const { data: existingCatalog } = await adminClient
      .from('media_assets')
      .select('id, public_url')
      .eq('namespace', 'catalog-public')
      .eq('sha256', normalizedSha)
      .eq('status', 'ready')
      .neq('id', asset.id)
      .limit(1)
      .maybeSingle();

    if (existingCatalog) {
      deduplicated = true;
      canonicalAssetId = existingCatalog.id;
      resolvedPublicUrl = existingCatalog.public_url ?? resolvedPublicUrl;
    }
  }

  const requiresOcr = asset.namespace === 'medical-private' || asset.namespace === 'parchi-scan';
  const nextStatus = requiresOcr ? 'processing' : 'ready';

  const { error: updateErr } = await adminClient
    .from('media_assets')
    .update({
      sha256: normalizedSha,
      actual_size_bytes: observedSize,
      status: nextStatus,
      public_url: resolvedPublicUrl,
      canonical_asset_id: canonicalAssetId,
      confirmed_at: new Date().toISOString(),
    })
    .eq('id', asset.id);

  if (updateErr) {
    return jsonError(500, 'DATABASE_ERROR', 'Failed to promote media asset', requestId);
  }

  const sessionQuery = adminClient
    .from('media_upload_sessions')
    .update({ status: 'completed', completed_at: new Date().toISOString() })
    .eq('asset_id', asset.id);
  if (session_id) sessionQuery.eq('id', session_id);
  await sessionQuery;

  // Log media_variants (default original + any reported variants)
  const variantRows = (
    variants && variants.length > 0
      ? variants
      : [
          {
            variant_name: 'original',
            mime_type: asset.mime_type,
            size_bytes: observedSize,
            object_key: asset.object_key,
            public_url: resolvedPublicUrl ?? undefined,
          },
        ]
  ).map((v) => ({
    asset_id: asset.id,
    variant_name: v.variant_name,
    mime_type: v.mime_type,
    size_bytes: v.size_bytes,
    width: v.width ?? null,
    height: v.height ?? null,
    object_key: v.object_key ?? asset.object_key,
    public_url: v.public_url ?? resolvedPublicUrl,
  }));

  await adminClient.from('media_variants').insert(variantRows);

  return jsonResponse(200, {
    asset_id: asset.id,
    status: nextStatus,
    namespace: asset.namespace,
    sha256: normalizedSha,
    actual_size_bytes: observedSize,
    deduplicated,
    canonical_asset_id: canonicalAssetId,
    public_url: resolvedPublicUrl,
    variants_logged: variantRows.length,
  });
}

async function handleSignedUrl(
  req: Request,
  adminClient: SupabaseClient,
  userId: string,
  roles: string[],
  requestId: string,
): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  const parsed = signedUrlSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid signed-url payload (TTL must be 60-120s)', requestId);
  }

  const { asset_id, expires_in_seconds } = parsed.data;
  const { data: asset, error: fetchErr } = await adminClient
    .from('media_assets')
    .select('*')
    .eq('id', asset_id)
    .maybeSingle();

  if (fetchErr || !asset) {
    return jsonError(404, 'NOT_FOUND', 'Media asset not found', requestId);
  }

  if (isPublicNamespace(asset.namespace as Namespace)) {
    return jsonError(400, 'VALIDATION_ERROR', 'Signed download URLs are only issued for private assets', requestId);
  }

  if (['quarantine', 'rejected', 'deleted', 'expired_deleted'].includes(asset.status)) {
    return jsonError(409, 'INVALID_STATE', `Asset is in ${asset.status} status and cannot be accessed`, requestId);
  }

  const isOwner = asset.owner_id === userId;
  const isAdmin = roles.includes('admin');
  const isOrderScopedStaff =
    (asset.namespace === 'order-private' || asset.namespace === 'medical-private' || asset.namespace === 'parchi-scan') &&
    (roles.includes('merchant') || roles.includes('rider'));

  let authorized = isOwner || isAdmin;
  if (!authorized && isOrderScopedStaff && asset.entity_type === 'order' && asset.entity_id) {
    const { data: order } = await adminClient
      .from('orders')
      .select('id, store_id, stores(merchant_id), delivery_tasks(rider_id)')
      .eq('id', asset.entity_id)
      .maybeSingle();

    if (order) {
      const storeRel = order.stores as { merchant_id?: string } | null;
      const tasks = (order.delivery_tasks as Array<{ rider_id?: string }> | null) ?? [];
      if (roles.includes('merchant') && storeRel?.merchant_id === userId) authorized = true;
      if (roles.includes('rider') && tasks.some((t) => t.rider_id === userId)) authorized = true;
    }
  }

  if (!authorized) {
    return jsonError(403, 'FORBIDDEN', 'Not authorized to access this private media asset', requestId);
  }

  const { data: signedData, error: signedErr } = await adminClient.storage
    .from(asset.bucket)
    .createSignedUrl(asset.object_key, expires_in_seconds);

  if (signedErr || !signedData?.signedUrl) {
    return jsonError(500, 'STORAGE_ERROR', 'Failed to generate signed download URL', requestId);
  }

  const actorRole = isAdmin ? 'admin' : isOwner ? 'owner' : roles[0] ?? 'unknown';
  await adminClient.from('media_access_logs').insert({
    asset_id: asset.id,
    actor_user_id: userId,
    actor_role: actorRole,
    action: 'signed_url_download',
    expires_in_seconds,
    ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    user_agent: req.headers.get('user-agent')?.slice(0, 256) ?? null,
    request_id: requestId,
  });

  return jsonResponse(200, {
    asset_id: asset.id,
    signed_url: signedData.signedUrl,
    expires_in_seconds,
  });
}

async function handleCleanup(
  req: Request,
  adminClient: SupabaseClient,
  roles: string[],
  requestId: string,
): Promise<Response> {
  const cronSecret = Deno.env.get('ZISE_CLEANUP_SECRET');
  const providedSecret = req.headers.get('x-cron-secret');
  const isCronAuthorized = Boolean(cronSecret && providedSecret && providedSecret === cronSecret);

  if (!roles.includes('admin') && !isCronAuthorized) {
    return jsonError(403, 'FORBIDDEN', 'Cleanup requires admin role or valid cron secret', requestId);
  }

  let body: unknown = {};
  try {
    const raw = await req.text();
    if (raw) body = JSON.parse(raw);
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  const parsed = cleanupSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid cleanup payload', requestId);
  }

  const { dry_run, limit } = parsed.data;
  const now = Date.now();
  const cutoff24h = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const cutoff7d = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  const cutoff45d = new Date(now - 45 * 24 * 60 * 60 * 1000).toISOString();

  // Fetch active legal holds
  const { data: activeHolds } = await adminClient
    .from('media_legal_holds')
    .select('asset_id, entity_id')
    .is('released_at', null);

  const heldAssetIds = new Set((activeHolds ?? []).map((h) => h.asset_id).filter(Boolean));
  const heldEntityIds = new Set((activeHolds ?? []).map((h) => h.entity_id).filter(Boolean));

  const [quarantineRes, parchiRes, orderRes] = await Promise.all([
    adminClient
      .from('media_assets')
      .select('id, provider, bucket, object_key, entity_id, status, namespace')
      .eq('status', 'quarantine')
      .lt('created_at', cutoff24h)
      .limit(limit),
    adminClient
      .from('media_assets')
      .select('id, provider, bucket, object_key, entity_id, status, namespace')
      .eq('namespace', 'parchi-scan')
      .neq('status', 'expired_deleted')
      .lt('created_at', cutoff7d)
      .limit(limit),
    adminClient
      .from('media_assets')
      .select('id, provider, bucket, object_key, entity_id, status, namespace')
      .eq('namespace', 'order-private')
      .neq('status', 'expired_deleted')
      .lt('created_at', cutoff45d)
      .limit(limit),
  ]);

  // Exclude disputed orders from 45d order-private cleanup
  const orderCandidates = orderRes.data ?? [];
  const orderEntityIds = orderCandidates.map((o) => o.entity_id).filter(Boolean) as string[];
  const disputedOrderIds = new Set<string>();
  if (orderEntityIds.length > 0) {
    const { data: disputedOrders } = await adminClient
      .from('orders')
      .select('id, status')
      .in('id', orderEntityIds)
      .in('status', ['disputed', 'refund_pending', 'investigation']);
    for (const d of disputedOrders ?? []) {
      disputedOrderIds.add(d.id);
    }
  }

  const filterUnheld = <T extends { id: string; entity_id: string | null }>(rows: T[], checkDispute = false) =>
    rows.filter(
      (r) =>
        !heldAssetIds.has(r.id) &&
        !(r.entity_id && heldEntityIds.has(r.entity_id)) &&
        !(checkDispute && r.entity_id && disputedOrderIds.has(r.entity_id)),
    );

  const expiredQuarantine = filterUnheld(quarantineRes.data ?? []);
  const expiredParchi = filterUnheld(parchiRes.data ?? []);
  const expiredOrderPrivate = filterUnheld(orderCandidates, true);

  const allTargets = [...expiredQuarantine, ...expiredParchi, ...expiredOrderPrivate];
  const deletedIds: string[] = [];

  if (!dry_run && allTargets.length > 0) {
    const s3Config = resolvePublicS3Config();
    for (const item of allTargets) {
      let deletedFromStorage = false;
      if (item.provider === 'supabase_private') {
        const { error } = await adminClient.storage.from(item.bucket).remove([item.object_key]);
        deletedFromStorage = !error;
      } else if (s3Config) {
        const delUrl = await presignS3Url({
          config: s3Config,
          method: 'DELETE',
          objectKey: item.object_key,
          expiresInSeconds: 60,
        });
        const delResp = await fetch(delUrl, { method: 'DELETE' });
        deletedFromStorage = delResp.ok || delResp.status === 404;
      }

      if (deletedFromStorage) {
        await adminClient
          .from('media_assets')
          .update({ status: 'expired_deleted', deleted_at: new Date().toISOString() })
          .eq('id', item.id);
        deletedIds.push(item.id);
      }
    }
  }

  return jsonResponse(200, {
    dry_run,
    legal_holds_skipped_assets: heldAssetIds.size,
    disputed_orders_excluded: disputedOrderIds.size,
    candidates: {
      media_quarantine_24h: expiredQuarantine.map((a) => a.id),
      parchi_scan_7d: expiredParchi.map((a) => a.id),
      order_private_45d: expiredOrderPrivate.map((a) => a.id),
    },
    deleted_count: deletedIds.length,
    deleted_asset_ids: deletedIds,
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
  if (req.method !== 'POST') return jsonError(405, 'VALIDATION_ERROR', 'Method not allowed', requestId);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return jsonError(500, 'INTERNAL_ERROR', 'Server Supabase configuration missing', requestId);
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const path = new URL(req.url).pathname.replace(/\/+$/, '');

  // Allow cleanup via cron secret even without user JWT
  const isCleanupRoute = path.endsWith('/cleanup');
  const auth = await authenticateRequest(req, supabaseUrl, anonKey, adminClient);

  if (!auth && !isCleanupRoute) {
    return jsonError(401, 'UNAUTHORIZED', 'Invalid or missing Supabase JWT', requestId);
  }

  const userId = auth?.userId ?? '';
  const roles = auth?.roles ?? [];

  if (path.endsWith('/presign')) {
    return handlePresign(req, adminClient, userId, roles, requestId);
  }
  if (path.endsWith('/confirm')) {
    return handleConfirm(req, adminClient, userId, roles, requestId);
  }
  if (path.endsWith('/signed-url')) {
    return handleSignedUrl(req, adminClient, userId, roles, requestId);
  }
  if (isCleanupRoute) {
    return handleCleanup(req, adminClient, roles, requestId);
  }

  return jsonError(404, 'NOT_FOUND', 'Unsupported ZISE Media Gateway route', requestId);
});
