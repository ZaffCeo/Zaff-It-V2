/**
 * ⚠ GENERATED FILE — DO NOT EDIT.
 *
 * Source of truth: `packages/shared/src/zise.ts`.
 * Regenerate with: `node scripts/gen-zise-deno.mjs`
 *
 * Why a generated copy exists at all: Supabase deploys one function directory
 * plus `_shared/`, so an edge function cannot import from the monorepo. The
 * copy is byte-identical to the source below this banner, and
 * `zise-deno-sync.test.ts` fails the build the moment it is not — so the
 * vocabulary in SQL, in the app and in the gateway cannot drift apart, which is
 * the exact failure the v1.1 archive shipped with.
 */

/**
 * ZISE media contract — the vocabulary and the rules, in one place.
 *
 * ── WHY THIS FILE IS THE AUTHORITY ─────────────────────────────────────────
 * The v1.1 proposal for this system had three layers that disagreed about the
 * same file: the SQL called it `storage_provider`, the gateway sent `provider`,
 * the client sent `purpose` inside `variants`. Nothing could insert a row, and
 * nobody noticed because no layer was tested against another.
 *
 * So the vocabulary lives here, exactly matching `095_zise_media_registry.sql`
 * and `096_zise_upload_sessions.sql`, and the gateway's copy is held to this one
 * by `packages/shared/__tests__/zise-parity.test.ts`. A value that is not in
 * these unions does not exist in the database either.
 *
 * ── THE THREE AXES, WHICH ARE NOT THE SAME AXIS ────────────────────────────
 *   purpose     why the file exists       (product_image, merchant_kyc, …)
 *   namespace   who may see it, in bulk   (catalog, shop, user, order)
 *   visibility  whether a CDN may serve it (public, private)
 *
 * The proposal tried to collapse them into hyphenated namespace strings
 * (`catalog-public`, `media-quarantine`, `parchi-scan`). That fails twice: a
 * quarantine is a *status*, not a namespace, and `parchi_scan` is a *purpose*
 * that happens to be private. `media_assets_private_never_public` enforces the
 * consequence — a `user` or `order` namespace can never be public, whatever the
 * caller claims.
 */

/* ══════════════════════════════════════════════════════════════════════════
 * Vocabulary — must match the CHECK constraints in 095/096 verbatim
 * ══════════════════════════════════════════════════════════════════════════ */

export const ZISE_NAMESPACES = ['catalog', 'shop', 'user', 'order'] as const;
export type ZiseNamespace = (typeof ZISE_NAMESPACES)[number];

export const ZISE_PURPOSES = [
  'product_image',
  'shop_logo',
  'shop_banner',
  'user_avatar',
  'merchant_kyc',
  'rider_shift_selfie',
  'customer_request_photo',
  'delivery_proof',
] as const;
export type ZisePurpose = (typeof ZISE_PURPOSES)[number];

export const ZISE_VISIBILITIES = ['public', 'private'] as const;
export type ZiseVisibility = (typeof ZISE_VISIBILITIES)[number];

export const ZISE_PROVIDERS = ['r2', 'supabase_private'] as const;
export type ZiseProvider = (typeof ZISE_PROVIDERS)[number];

export const ZISE_ASSET_STATUSES = [
  'quarantined',
  'ready',
  'rejected',
  'archived',
  'purged',
] as const;
export type ZiseAssetStatus = (typeof ZISE_ASSET_STATUSES)[number];

export const ZISE_SESSION_STATUSES = ['issued', 'confirmed', 'expired', 'aborted'] as const;
export type ZiseSessionStatus = (typeof ZISE_SESSION_STATUSES)[number];

/** Everything a browser may ever receive. SVG is deliberately absent. */
export const ZISE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;
export type ZiseMimeType = (typeof ZISE_MIME_TYPES)[number];

/** Extension per MIME. The key is built from the *validated* pair, never trusted alone. */
export const ZISE_EXT_BY_MIME: Readonly<Record<ZiseMimeType, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const MIME_BY_EXT: Readonly<Record<string, ZiseMimeType>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

/* ══════════════════════════════════════════════════════════════════════════
 * Per-purpose rules
 * ══════════════════════════════════════════════════════════════════════════ */

export interface PurposeRule {
  /** Folder prefix under the bucket. Contains no personal data — see `objectKeyFor`. */
  readonly prefix: string;
  readonly namespace: ZiseNamespace;
  readonly visibility: ZiseVisibility;
  readonly provider: ZiseProvider;
  /** Hard ceiling for this purpose. The gateway rejects above it; Postgres does not care. */
  readonly maxBytes: number;
  readonly mime: readonly ZiseMimeType[];
  /**
   * Roles that may start an upload for this purpose. `admin` is implied
   * everywhere. **An empty list means any signed-in caller** — every account has
   * an avatar before it has a role row, and `walls of roles` would otherwise make
   * the profile screen fail for the first minute of every new account.
   */
  readonly roles: readonly string[];
  /** Mirrors `media_retention_expiry()`: null means "no TTL, keep until a decision". */
  readonly retentionDays: number | null;
}

/**
 * The one table. Every value is justified:
 *
 * - `maxBytes` is a *refusal point*, not an expectation. A phone photo is 2–5 MB;
 *   the ceiling exists so a 200 MB video cannot be parked in the bucket by a
 *   client that lies about what it is uploading.
 * - `retentionDays` duplicates `media_retention_expiry()` in SQL on purpose: the
 *   SQL is the enforcement, this is what the app shows the user ("expires in 30
 *   days"). The parity test asserts the two agree, so the copy cannot drift.
 * - KYC and request photos keep `null` for retention because a KYC document's
 *   lifetime is a compliance decision, not a timer — it is deleted on a decision
 *   or an erasure, never on a countdown.
 */
export const PURPOSE_RULES: Readonly<Record<ZisePurpose, PurposeRule>> = {
  product_image: {
    prefix: 'catalogue',
    namespace: 'catalog',
    visibility: 'public',
    provider: 'r2',
    maxBytes: 8 * 1024 * 1024,
    mime: ['image/jpeg', 'image/png', 'image/webp'],
    roles: ['merchant'],
    retentionDays: null,
  },
  shop_logo: {
    prefix: 'shops/logo',
    namespace: 'shop',
    visibility: 'public',
    provider: 'r2',
    maxBytes: 2 * 1024 * 1024,
    mime: ['image/jpeg', 'image/png', 'image/webp'],
    roles: ['merchant'],
    retentionDays: null,
  },
  shop_banner: {
    prefix: 'shops/banner',
    namespace: 'shop',
    visibility: 'public',
    provider: 'r2',
    maxBytes: 6 * 1024 * 1024,
    mime: ['image/jpeg', 'image/png', 'image/webp'],
    roles: ['merchant'],
    retentionDays: null,
  },
  /*
   * Private, and served through a signed URL even though every other app on the
   * internet treats an avatar as public. The reason is the constraint, not
   * taste: `user` is a private namespace, and an avatar is the one image that
   * would otherwise let a `user` row be public. If a public avatar is ever
   * genuinely wanted, it becomes a `shop`-style namespace with a derivative —
   * not a hole in this one.
   */
  user_avatar: {
    prefix: 'avatars',
    namespace: 'user',
    visibility: 'private',
    provider: 'supabase_private',
    maxBytes: 2 * 1024 * 1024,
    mime: ['image/jpeg', 'image/png', 'image/webp'],
    roles: [],
    retentionDays: null,
  },
  merchant_kyc: {
    prefix: 'kyc',
    namespace: 'user',
    visibility: 'private',
    provider: 'supabase_private',
    maxBytes: 10 * 1024 * 1024,
    mime: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    roles: ['merchant'],
    retentionDays: null,
  },
  rider_shift_selfie: {
    prefix: 'shifts',
    namespace: 'user',
    visibility: 'private',
    provider: 'supabase_private',
    maxBytes: 6 * 1024 * 1024,
    mime: ['image/jpeg', 'image/png', 'image/webp'],
    roles: ['rider'],
    retentionDays: 180,
  },
  /*
   * Request-It / parchi. One purpose, not a namespace: a prescription scan, a
   * broken-part photo and a handwritten list are the same object under the same
   * rules, and the *parchi* part is a content decision made after upload.
   */
  customer_request_photo: {
    prefix: 'requests',
    namespace: 'user',
    visibility: 'private',
    provider: 'supabase_private',
    maxBytes: 10 * 1024 * 1024,
    mime: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    roles: ['customer', 'user'],
    retentionDays: 30,
  },
  delivery_proof: {
    prefix: 'proofs',
    namespace: 'order',
    visibility: 'private',
    provider: 'supabase_private',
    maxBytes: 8 * 1024 * 1024,
    mime: ['image/jpeg', 'image/png', 'image/webp'],
    roles: ['rider', 'merchant'],
    retentionDays: 45,
  },
};

/* ══════════════════════════════════════════════════════════════════════════
 * Validation — pure, so the gateway and the tests run the same code
 * ══════════════════════════════════════════════════════════════════════════ */

export type ZiseErrorCode =
  | 'VALIDATION_ERROR'
  | 'PURPOSE_NOT_ALLOWED'
  | 'MIME_NOT_ALLOWED'
  | 'TOO_LARGE'
  | 'CHECKSUM_INVALID'
  | 'IDEMPOTENCY_INVALID'
  | 'QUOTA_EXCEEDED'
  /* Admission control, added when the gateway gained a per-user sliding window.
   * `RATE_LIMITED` is the customer hitting the limit; `RATE_LIMIT_UNAVAILABLE` is
   * the limiter itself unreadable — the gateway fails closed, so it says 503
   * rather than letting the upload through unchecked. */
  | 'RATE_LIMITED'
  | 'RATE_LIMIT_UNAVAILABLE'
  | 'NOT_OWNER'
  | 'UPLOAD_MISSING'
  | 'UPLOAD_MISMATCH'
  | 'ALREADY_CONFIRMED'
  | 'EXPIRED'
  /*
   * Transport-level codes, and they belong here for the same reason the rest do:
   * a client decides what to show from this union. `INTERNAL_ERROR` means retry
   * later; `UNAUTHORIZED` means sign in again — a screen that guesses which of
   * those happened will guess wrong half the time.
   */
  | 'UNAUTHORIZED'
  | 'INTERNAL_ERROR';

export interface ZiseFailure {
  readonly ok: false;
  readonly code: ZiseErrorCode;
  readonly message: string;
}

export interface UploadInitInput {
  readonly purpose: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly idempotencyKey?: string | null;
  readonly entityType?: string | null;
  readonly entityId?: string | null;
}

export interface UploadInitNormalized {
  readonly ok: true;
  readonly purpose: ZisePurpose;
  readonly rule: PurposeRule;
  readonly mimeType: ZiseMimeType;
  readonly ext: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly idempotencyKey: string | null;
  readonly entityType: string | null;
  readonly entityId: string | null;
}

const SHA256_HEX = /^[a-f0-9]{64}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * Entity types an asset may be attached to. A type without an id is a claim.
 *
 * Must match 095's `entity_type` CHECK exactly — it is `product, store, profile,
 * order, ticket, request`. The first draft of this list had `prescription` and
 * no `ticket`, which would have passed validation here and then failed at the
 * INSERT: a parchi attached to a `prescription` entity could never be stored.
 * `zise.test.ts` now extracts this list from the migration and compares.
 */
export const ZISE_ENTITY_TYPES = [
  'product',
  'store',
  'profile',
  'order',
  'ticket',
  'request',
] as const;
export type ZiseEntityType = (typeof ZISE_ENTITY_TYPES)[number];

export function isZisePurpose(value: unknown): value is ZisePurpose {
  return typeof value === 'string' && (ZISE_PURPOSES as readonly string[]).includes(value);
}

export function mimeFromExtension(ext: string): ZiseMimeType | null {
  const key = ext.toLowerCase();
  /*
   * `Object.hasOwn` is not pedantry: `MIME_BY_EXT['constructor']` returns the
   * Object constructor and `['__proto__']` returns Object.prototype, both of
   * which violate this function's return type and would flow into an object key
   * as `[object Object]`. A caller-supplied extension is untrusted input, so the
   * lookup must not consult the prototype chain at all.
   */
  return Object.hasOwn(MIME_BY_EXT, key) ? MIME_BY_EXT[key] : null;
}

/**
 * Validate an `upload-init` request without touching the network.
 *
 * Order matters: shape first (`VALIDATION_ERROR`), then policy
 * (`MIME_NOT_ALLOWED`, `TOO_LARGE`), then the checksum. A client that sends a
 * 500 MB PDF for a product photo should be told the size is wrong, not that its
 * checksum is malformed — it will fix the first thing it reads.
 */
export function validateUploadInit(input: UploadInitInput): UploadInitNormalized | ZiseFailure {
  if (!isZisePurpose(input.purpose)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: `Unknown purpose: ${String(input.purpose)}`,
    };
  }
  const rule = PURPOSE_RULES[input.purpose];

  if (!Number.isInteger(input.byteSize) || input.byteSize <= 0) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'byteSize must be a positive integer' };
  }

  const mime = input.mimeType as ZiseMimeType;
  if (!rule.mime.includes(mime)) {
    return {
      ok: false,
      code: 'MIME_NOT_ALLOWED',
      message: `${String(input.mimeType)} is not accepted for ${input.purpose}`,
    };
  }

  if (input.byteSize > rule.maxBytes) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      message: `${input.purpose} is limited to ${rule.maxBytes} bytes, got ${input.byteSize}`,
    };
  }

  if (!SHA256_HEX.test(input.sha256)) {
    return {
      ok: false,
      code: 'CHECKSUM_INVALID',
      message: 'sha256 must be 64 lowercase hex characters',
    };
  }

  const idempotencyKey = input.idempotencyKey ?? null;
  if (idempotencyKey !== null && !IDEMPOTENCY_KEY.test(idempotencyKey)) {
    return {
      ok: false,
      code: 'IDEMPOTENCY_INVALID',
      message: 'idempotencyKey must be 8–128 characters of [A-Za-z0-9_-]',
    };
  }

  const entityType = input.entityType ?? null;
  const entityId = input.entityId ?? null;
  if ((entityType === null) !== (entityId === null)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'entityType and entityId must be given together or not at all',
    };
  }
  if (entityType !== null && !(ZISE_ENTITY_TYPES as readonly string[]).includes(entityType)) {
    return { ok: false, code: 'VALIDATION_ERROR', message: `Unknown entityType: ${entityType}` };
  }

  return {
    ok: true,
    purpose: input.purpose,
    rule,
    mimeType: mime,
    ext: ZISE_EXT_BY_MIME[mime],
    byteSize: input.byteSize,
    sha256: input.sha256,
    idempotencyKey,
    entityType,
    entityId,
  };
}

/**
 * May this caller start an upload for this purpose?
 *
 * `admin` is implied: every purpose allows it, and no purpose needs to list it.
 * A caller with no role at all is allowed for `user_avatar` only — every account
 * has an avatar before it has a role row, and refusing that would mean the
 * profile screen is broken for the first minute of every new account.
 */
export function canInitPurpose(purpose: ZisePurpose, roles: readonly string[]): boolean {
  if (roles.includes('admin')) return true;
  const allowed = PURPOSE_RULES[purpose].roles;
  if (allowed.length === 0) return true; // any signed-in caller
  return allowed.some((r) => roles.includes(r));
}

/* ══════════════════════════════════════════════════════════════════════════
 * Object keys — no personal data, ever
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * `catalogue/<owner-uuid>/2026-11-26/<uuid>.jpg`
 *
 * A key is permanent and appears in logs, CDN misses, error reports and browser
 * histories. So it holds a UUID and a date — never a phone number, an email, a
 * medicine name, or a product title. The owner *id* is in the path because the
 * bucket policy needs it; the owner's identity is not.
 *
 * `ymd` is passed in rather than read from the clock so the function is pure and
 * a test can pin the date.
 */
export function objectKeyFor(params: {
  purpose: ZisePurpose;
  ownerUserId: string;
  ext: string;
  uuid: string;
  ymd: string;
}): string {
  const rule = PURPOSE_RULES[params.purpose];
  const safeUuid = params.uuid.replace(/[^0-9a-zA-Z-]/g, '');
  const safeExt = params.ext.replace(/[^a-z0-9]/gi, '').toLowerCase();
  return `${rule.prefix}/${params.ownerUserId}/${params.ymd}/${safeUuid}.${safeExt}`;
}

/**
 * The CDN URL for a public asset.
 *
 * Returns null for anything private, and null for anything not `ready` — the
 * second half is the one that matters. A quarantined upload must not have a URL
 * that works, because the whole point of quarantine is that the URL is issued
 * only after the bytes have been verified.
 */
export function publicUrlFor(params: {
  baseUrl: string | null;
  objectKey: string;
  visibility: ZiseVisibility;
  status: ZiseAssetStatus;
}): string | null {
  if (!params.baseUrl) return null;
  if (params.visibility !== 'public') return null;
  if (params.status !== 'ready') return null;
  return `${params.baseUrl.replace(/\/$/, '')}/${params.objectKey}`;
}

/* ══════════════════════════════════════════════════════════════════════════
 * Quota bands — internal thresholds, not provider limits
 * ══════════════════════════════════════════════════════════════════════════ */

export const QUOTA_ALARM_BANDS = [0.7, 0.85, 0.95] as const;
export type QuotaBand = 'ok' | 'warn' | 'serious' | 'critical';

/**
 * 70 / 85 / 95 are *our* alarms, chosen so there is time to act before a limit
 * that is somebody else's becomes a problem. They are not the provider's
 * numbers and must never be surfaced as such: a merchant reading "95% full" is
 * reading about our policy, not R2's.
 */
export function quotaBand(usedBytes: number, limitBytes: number): QuotaBand {
  if (limitBytes <= 0) return 'critical';
  const ratio = usedBytes / limitBytes;
  if (ratio >= 0.95) return 'critical';
  if (ratio >= 0.85) return 'serious';
  if (ratio >= 0.7) return 'warn';
  return 'ok';
}

/**
 * Refuse a new upload rather than exceed the limit.
 *
 * `liveBytes` is `media_owner_usage().live_bytes`, which **already includes**
 * quarantined (in-flight) uploads — a file that exists in the bucket occupies
 * it whether or not anybody confirmed it. `in_flight_bytes` is reported by the
 * same function as a subset, for a UI that wants to say "3 uploads in progress",
 * and must NOT be added to `liveBytes`: that double-counts every unconfirmed
 * upload and refuses requests that would fit.
 *
 * The first version of this helper took three byte counts and added them, which
 * is exactly that bug. The signature now makes the mistake unrepresentable —
 * there is no second byte count to add by accident.
 */
export function wouldExceedQuota(params: {
  liveBytes: number;
  incomingBytes: number;
  limitBytes: number;
}): boolean {
  return params.liveBytes + params.incomingBytes > params.limitBytes;
}

/* ══════════════════════════════════════════════════════════════════════════
 * Status machine — the gateway's only legal moves
 * ══════════════════════════════════════════════════════════════════════════ */

export type ZiseAction = 'confirm' | 'reject' | 'archive' | 'purge';

const TRANSITIONS: Readonly<Record<ZiseAssetStatus, Partial<Record<ZiseAction, ZiseAssetStatus>>>> =
  {
    quarantined: { confirm: 'ready', reject: 'rejected' },
    ready: { archive: 'archived', reject: 'rejected' },
    rejected: {},
    archived: { purge: 'purged' },
    /* A purge is final. Restoring is a new upload, with a new key and a new audit row. */
    purged: {},
  };

export function nextStatus(current: ZiseAssetStatus, action: ZiseAction): ZiseAssetStatus | null {
  return TRANSITIONS[current][action] ?? null;
}

/**
 * Is this asset servable right now?
 *
 * Exactly the SQL rule in `media_is_servable(uuid)`: `status = 'ready'`. A
 * private ready asset IS servable — through a signed read, which is how a
 * prescription preview works. Conflating "servable" with "publicly servable" is
 * the mistake that puts a KYC document behind a CDN URL, so the two questions
 * are two functions.
 */
export function isServable(asset: { status: ZiseAssetStatus }): boolean {
  return asset.status === 'ready';
}

/**
 * May this asset be served from the public CDN, with no signature and no expiry?
 *
 * Requires all three: ready, marked public, and a namespace that is allowed to
 * be public. The third check is redundant against
 * `media_assets_private_never_public` and is kept deliberately — a client-side
 * guard that assumes the database is correct is the guard that fails on the one
 * row where it was not.
 */
export function mayServePublicly(asset: {
  status: ZiseAssetStatus;
  visibility: ZiseVisibility;
  namespace: ZiseNamespace;
}): boolean {
  if (!isServable(asset)) return false;
  if (asset.visibility !== 'public') return false;
  return asset.namespace === 'catalog' || asset.namespace === 'shop';
}

/* ══════════════════════════════════════════════════════════════════════════
 * Balance check — the tables above must match the SQL, and nothing else can
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * `PURPOSE_RULES` claims each purpose's namespace/visibility/provider. The
 * database has the same three rules as CHECK constraints, and rejects a
 * combination that contradicts them (`media_assets_private_never_public`,
 * `media_assets_provider_matches_visibility`).
 *
 * Returns the list of purposes that break either a database constraint or the
 * Phase-1 policy that private media lives on exactly one provider. Those are two
 * different things and the function says so: `visibility = 'public'` with a
 * `user`/`order` namespace is a CHECK violation, while `private` on R2 is legal
 * SQL and forbidden by the decision to keep every private byte in Supabase until
 * a provider migration is actually tested.
 *
 * The test calls this, so a future purpose added with `namespace: 'user',
 * visibility: 'public'` fails here instead of at runtime on a customer's parchi.
 */
export function inconsistentPurposeRules(): ZisePurpose[] {
  const bad: ZisePurpose[] = [];
  for (const purpose of ZISE_PURPOSES) {
    const rule = PURPOSE_RULES[purpose];
    // media_assets_private_never_public
    if (rule.visibility === 'public' && (rule.namespace === 'user' || rule.namespace === 'order')) {
      bad.push(purpose);
      continue;
    }
    // media_assets_provider_matches_visibility
    if (rule.visibility === 'public' && rule.provider !== 'r2') {
      bad.push(purpose);
      continue;
    }
    if (rule.visibility === 'private' && rule.provider !== 'supabase_private') {
      bad.push(purpose);
      continue;
    }
    // A rule with no allowed MIME type could never accept anything.
    if (rule.mime.length === 0) bad.push(purpose);
  }
  return bad;
}
