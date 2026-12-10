import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '@/services/supabase';

/**
 * ZISE (ZAFF-IT Image & Storage Engine) Mobile Client
 *
 * Handles on-device pre-upload optimization, presigned URL negotiation with
 * `zise-media-gateway`, direct-to-Tigris uploads, upload confirmation,
 * short-lived private signed URL retrieval, and OCR status polling.
 */

export type ZisePublicNamespace =
  | 'catalog-public'
  | 'shop-public'
  | 'service-public';

export type ZisePrivateNamespace = 'order-private' | 'medical-private';

export type ZiseNamespace = ZisePublicNamespace | ZisePrivateNamespace;

export type ZisePublicVariantWidth = 160 | 320 | 640;

export type ZiseOcrStatus =
  | 'pending'
  | 'processing'
  | 'needs_review'
  | 'verified'
  | 'failed';

export interface ZiseUploadInput {
  /** Local file URI from expo-image-picker, expo-camera, or expo-document-picker */
  uri: string;
  namespace: ZiseNamespace;
  /** Original file name (used to preserve extension/mime for medical-private) */
  fileName?: string;
  /** Explicit MIME type if known (e.g., 'application/pdf', 'image/heic') */
  mimeType?: string;
  /** Optional caller-supplied idempotency key; auto-generated if omitted */
  idempotencyKey?: string;
  /** Optional entity reference (e.g., productId, orderId, prescriptionId) */
  entityId?: string;
  /** Optional upload progress callback (0 to 100) */
  onProgress?: (progressPercent: number) => void;
  /** Optional AbortSignal for cancellation */
  signal?: AbortSignal;
}

export interface ZiseVariantUploadSpec {
  width: ZisePublicVariantWidth | 'original' | '720';
  localUri: string;
  mimeType: string;
  sizeBytes?: number;
}

export interface ZisePresignVariantTarget {
  variant: string;
  objectKey: string;
  uploadUrl: string;
  contentType: string;
  publicUrl?: string;
}

export interface ZisePresignResponse {
  assetId: string;
  namespace: ZiseNamespace;
  idempotencyKey: string;
  targets: ZisePresignVariantTarget[];
}

export interface ZiseConfirmResponse {
  assetId: string;
  namespace: ZiseNamespace;
  status: 'ready' | 'processing';
  publicUrls?: Partial<Record<'160' | '320' | '640' | '1080', string>>;
  ocrStatus?: ZiseOcrStatus;
}

export interface ZisePrivateSignedUrlResponse {
  assetId: string;
  signedUrl: string;
  expiresAt: string;
  contentType: string;
}

export interface ZiseOcrResultItem {
  name: string;
  quantity?: string;
  confidence?: number;
}

export interface ZiseOcrStatusResponse {
  assetId: string;
  ocrStatus: ZiseOcrStatus;
  extractedText?: string;
  items?: ZiseOcrResultItem[];
  confidence?: number;
  errorMessage?: string;
}

export class ZiseClientError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: { code: string; status?: number; retryable?: boolean },
  ) {
    super(message);
    this.name = 'ZiseClientError';
    this.code = options.code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

const PUBLIC_NAMESPACES: ReadonlySet<ZiseNamespace> = new Set<ZiseNamespace>([
  'catalog-public',
  'shop-public',
  'service-public',
]);

const PUBLIC_VARIANT_WIDTHS: readonly ZisePublicVariantWidth[] = [160, 320, 640];
const PUBLIC_WEBP_QUALITY = 0.8;
const ORDER_PRIVATE_MAX_WIDTH = 720;
const ORDER_PRIVATE_WEBP_QUALITY = 0.72; // Targets ~40-60KB to protect Supabase 1GB free tier
const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;
const DEFAULT_UPLOAD_TIMEOUT_MS = 45_000;

const ZISE_GATEWAY_URL = (
  process.env.EXPO_PUBLIC_ZISE_GATEWAY_URL ??
  `${process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co'}/functions/v1/zise-media-gateway`
).replace(/\/+$/, '');

const ZISE_CDN_BASE_URL = (
  process.env.EXPO_PUBLIC_ZISE_CDN_URL ??
  process.env.EXPO_PUBLIC_MEDIA_BASE_URL ??
  'https://media.zaff-it.in'
).replace(/\/+$/, '');

export function isPublicZiseNamespace(
  namespace: ZiseNamespace,
): namespace is ZisePublicNamespace {
  return PUBLIC_NAMESPACES.has(namespace);
}

/**
 * Generates a collision-resistant idempotency key for safe retries on flaky 4G.
 */
export function generateZiseIdempotencyKey(
  namespace: ZiseNamespace,
  seed?: string,
): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  const cleanSeed = seed ? seed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) : 'asset';
  return `zise_${namespace}_${cleanSeed}_${timePart}_${randomPart}`;
}

/**
 * Resolves a public CDN URL for a given asset ID or base URL and target width.
 */
export function buildZisePublicUrl(
  assetIdOrUrl: string,
  width: 160 | 320 | 640 | 1080 = 320,
): string {
  if (/^https?:\/\//i.test(assetIdOrUrl)) {
    // If already a full ZISE variant URL, swap width token if present
    if (/\/w(160|320|640|1080)\b/.test(assetIdOrUrl)) {
      return assetIdOrUrl.replace(/\/w(160|320|640|1080)\b/, `/w${width}`);
    }
    return assetIdOrUrl;
  }
  const cleanId = assetIdOrUrl.replace(/^\/+/, '');
  return `${ZISE_CDN_BASE_URL}/v1/public/${cleanId}/w${width}.webp`;
}

function inferMedicalMimeType(uri: string, fileName?: string, explicit?: string): string {
  if (explicit) return explicit;
  const target = (fileName ?? uri).toLowerCase().split('?')[0] ?? '';
  if (target.endsWith('.pdf')) return 'application/pdf';
  if (target.endsWith('.png')) return 'image/png';
  if (target.endsWith('.heic') || target.endsWith('.heif')) return 'image/heic';
  if (target.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Allow unauthenticated fallback only if gateway permits anon key
  }
  return headers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      throw new ZiseClientError('Upload cancelled by user', {
        code: 'ABORTED',
        retryable: false,
      });
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new ZiseClientError('Upload cancelled by user', {
        code: 'ABORTED',
        retryable: false,
      });
    }
    const message =
      err instanceof Error ? err.message : 'Network request failed';
    throw new ZiseClientError(`Network error: ${message}`, {
      code: 'NETWORK_ERROR',
      retryable: true,
    });
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function readLocalFileBlob(localUri: string): Promise<Blob> {
  const res = await fetch(localUri);
  if (!res.ok) {
    throw new ZiseClientError(`Failed to read local file: ${localUri}`, {
      code: 'LOCAL_FILE_READ_ERROR',
      retryable: false,
    });
  }
  return await res.blob();
}

/**
 * Generates compressed WebP variants on-device based on ZISE namespace policy:
 * - Public (`catalog-public`, `shop-public`, `service-public`): 160px, 320px, 640px WebP (q=0.8) in parallel
 * - `order-private`: 720px WebP (~40-60KB) to conserve Supabase 1GB free tier
 * - `medical-private`: preserves exact original JPG/PNG/HEIC/PDF bytes (zero lossy re-encoding)
 */
export async function prepareZiseVariants(
  input: Pick<ZiseUploadInput, 'uri' | 'namespace' | 'fileName' | 'mimeType'>,
): Promise<ZiseVariantUploadSpec[]> {
  if (input.namespace === 'medical-private') {
    const mimeType = inferMedicalMimeType(
      input.uri,
      input.fileName,
      input.mimeType,
    );
    return [
      {
        width: 'original',
        localUri: input.uri,
        mimeType,
      },
    ];
  }

  if (input.namespace === 'order-private') {
    const manipulated = await manipulateAsync(
      input.uri,
      [{ resize: { width: ORDER_PRIVATE_MAX_WIDTH } }],
      {
        compress: ORDER_PRIVATE_WEBP_QUALITY,
        format: SaveFormat.WEBP,
      },
    );
    return [
      {
        width: '720',
        localUri: manipulated.uri,
        mimeType: 'image/webp',
      },
    ];
  }

  // Public namespaces: generate 160px, 320px, 640px WebP variants in parallel
  const results = await Promise.all(
    PUBLIC_VARIANT_WIDTHS.map(async (width): Promise<ZiseVariantUploadSpec> => {
      const manipulated = await manipulateAsync(
        input.uri,
        [{ resize: { width } }],
        {
          compress: PUBLIC_WEBP_QUALITY,
          format: SaveFormat.WEBP,
        },
      );
      return {
        width,
        localUri: manipulated.uri,
        mimeType: 'image/webp',
      };
    }),
  );

  return results;
}

async function requestPresignedUrls(
  params: {
    namespace: ZiseNamespace;
    idempotencyKey: string;
    entityId?: string;
    fileName?: string;
    variants: ZiseVariantUploadSpec[];
  },
  signal?: AbortSignal,
): Promise<ZisePresignResponse> {
  const headers = await getAuthHeaders();
  const response = await fetchWithTimeout(
    `${ZISE_GATEWAY_URL}/v1/uploads/presign`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        namespace: params.namespace,
        idempotency_key: params.idempotencyKey,
        entity_id: params.entityId,
        file_name: params.fileName,
        variants: params.variants.map((v) => ({
          variant: String(v.width),
          content_type: v.mimeType,
        })),
      }),
    },
    DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
  );

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    const text = await response.text().catch(() => '');
    throw new ZiseClientError(
      `Presign failed (${response.status}): ${text || response.statusText}`,
      { code: 'PRESIGN_FAILED', status: response.status, retryable },
    );
  }

  return (await response.json()) as ZisePresignResponse;
}

async function uploadTargetToTigris(
  target: ZisePresignVariantTarget,
  localUri: string,
  signal?: AbortSignal,
): Promise<void> {
  const blob = await readLocalFileBlob(localUri);
  const response = await fetchWithTimeout(
    target.uploadUrl,
    {
      method: 'PUT',
      headers: {
        'Content-Type': target.contentType,
      },
      body: blob,
    },
    DEFAULT_UPLOAD_TIMEOUT_MS,
    signal,
  );

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new ZiseClientError(
      `Direct Tigris upload failed (${response.status}) for variant ${target.variant}`,
      { code: 'TIGRIS_UPLOAD_FAILED', status: response.status, retryable },
    );
  }
}

async function confirmZiseUpload(
  params: {
    assetId: string;
    namespace: ZiseNamespace;
    idempotencyKey: string;
    objectKeys: string[];
  },
  signal?: AbortSignal,
): Promise<ZiseConfirmResponse> {
  const headers = await getAuthHeaders();
  const response = await fetchWithTimeout(
    `${ZISE_GATEWAY_URL}/v1/uploads/confirm`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        asset_id: params.assetId,
        namespace: params.namespace,
        idempotency_key: params.idempotencyKey,
        object_keys: params.objectKeys,
      }),
    },
    DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
  );

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    const text = await response.text().catch(() => '');
    throw new ZiseClientError(
      `Confirm failed (${response.status}): ${text || response.statusText}`,
      { code: 'CONFIRM_FAILED', status: response.status, retryable },
    );
  }

  return (await response.json()) as ZiseConfirmResponse;
}

/**
 * Full ZISE upload pipeline:
 * 1. Prepare on-device variants (parallel WebP for public, 720px WebP for order-private, raw lossless for medical-private)
 * 2. Request presigned Tigris URLs from `zise-media-gateway` with `idempotency_key`
 * 3. Upload variant bytes directly to Tigris in parallel
 * 4. Call `/confirm` to finalize asset metadata and trigger OCR if applicable
 */
export async function uploadToZise(
  input: ZiseUploadInput,
): Promise<ZiseConfirmResponse> {
  const idempotencyKey =
    input.idempotencyKey ??
    generateZiseIdempotencyKey(input.namespace, input.entityId);

  input.onProgress?.(5);

  const variants = await prepareZiseVariants(input);
  input.onProgress?.(25);

  const presign = await requestPresignedUrls(
    {
      namespace: input.namespace,
      idempotencyKey,
      entityId: input.entityId,
      fileName: input.fileName,
      variants,
    },
    input.signal,
  );
  input.onProgress?.(40);

  const variantByKey = new Map<string, ZiseVariantUploadSpec>(
    variants.map((v) => [String(v.width), v]),
  );

  let completedTargets = 0;
  const totalTargets = Math.max(1, presign.targets.length);

  await Promise.all(
    presign.targets.map(async (target) => {
      const spec = variantByKey.get(target.variant);
      if (!spec) {
        throw new ZiseClientError(
          `Missing local variant for presigned target: ${target.variant}`,
          { code: 'VARIANT_MISMATCH', retryable: false },
        );
      }
      await uploadTargetToTigris(target, spec.localUri, input.signal);
      completedTargets += 1;
      const uploadShare = Math.round((completedTargets / totalTargets) * 45);
      input.onProgress?.(40 + uploadShare);
    }),
  );

  const confirmResult = await confirmZiseUpload(
    {
      assetId: presign.assetId,
      namespace: input.namespace,
      idempotencyKey: presign.idempotencyKey,
      objectKeys: presign.targets.map((t) => t.objectKey),
    },
    input.signal,
  );

  input.onProgress?.(100);
  return confirmResult;
}

/**
 * Fetches a short-lived signed URL for viewing `order-private` or `medical-private` assets.
 * Never cache private URLs or their images on public disk cache.
 */
export async function getPrivateSignedUrl(
  assetId: string,
  signal?: AbortSignal,
): Promise<ZisePrivateSignedUrlResponse> {
  const headers = await getAuthHeaders();
  const response = await fetchWithTimeout(
    `${ZISE_GATEWAY_URL}/v1/assets/${encodeURIComponent(assetId)}/signed-url`,
    {
      method: 'GET',
      headers,
    },
    DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
  );

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new ZiseClientError(
      `Failed to fetch private signed URL (${response.status})`,
      { code: 'SIGNED_URL_FAILED', status: response.status, retryable },
    );
  }

  return (await response.json()) as ZisePrivateSignedUrlResponse;
}

/**
 * Polls Zaff Meds / Parchi-scan OCR processing state for a confirmed asset.
 */
export async function getZiseOcrStatus(
  assetId: string,
  signal?: AbortSignal,
): Promise<ZiseOcrStatusResponse> {
  const headers = await getAuthHeaders();
  const response = await fetchWithTimeout(
    `${ZISE_GATEWAY_URL}/v1/assets/${encodeURIComponent(assetId)}/ocr-status`,
    {
      method: 'GET',
      headers,
    },
    DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
  );

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new ZiseClientError(
      `Failed to fetch OCR status (${response.status})`,
      { code: 'OCR_STATUS_FAILED', status: response.status, retryable },
    );
  }

  return (await response.json()) as ZiseOcrStatusResponse;
}
