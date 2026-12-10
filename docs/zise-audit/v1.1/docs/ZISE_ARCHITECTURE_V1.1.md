# ZISE Architecture v1.1 — Zaff-It Integrated Storage Engine

**Status:** Canonical Architecture & Phase 1 Audit  
**Target Repo:** `ZAFF-IT` (Makrana Pilot & Multi-Zone Quick Commerce)  
**Database Migration:** `infrastructure/database/005_zise_media_engine.sql`  
**Shared Contracts:** `packages/shared/src/zise.ts`

---

## 1. Phase 1 Audit of Current ZAFF-IT Repository

An inspection of the existing ZAFF-IT codebase (`infrastructure/database/001_initial_schema.sql`, `002_rls_policies.sql`, `apps/mobile/package.json`, and `supabase/functions/r2-presign-upload/index.ts`) identified the following gaps:

1. **Existing `r2-presign-upload` Edge Function (`supabase/functions/r2-presign-upload/index.ts`)**:
   - Implements a custom AWS SigV4 presigner (`presignR2PutUrl`) targeting Cloudflare R2 with a 120-second expiry and role checks (`rider_shift_selfie`, `merchant_kyc`, `product_image`).
   - **Gaps:**
     - No `idempotency_key` on upload initiation (retried mobile requests generate orphaned objects).
     - Signs only `content-type;host` with `UNSIGNED-PAYLOAD` and omits `Content-Length` bounds, allowing oversized uploads.
     - No `media_assets` or `media_upload_sessions` database registry—uploaded objects are untracked and cannot be lifecycle-managed or deduplicated.
     - No SHA-256 content-addressable deduplication for shared kirana catalog SKUs.
     - No support for `parchi_scan`, `prescription_upload`, or `delivery_proof` namespaces.
2. **Missing Mobile Media Packages (`apps/mobile/package.json`)**:
   - Currently runs Expo `~57.0.0` and React Native `0.86.0`, but **lacks `expo-image`** (for aggressive disk/memory caching and blurhash placeholders) and **lacks `expo-image-manipulator`** (for on-device WebP compression and responsive variant generation).
3. **Missing Media Registry & Zaff Meds Tables (`001_initial_schema.sql`)**:
   - `profiles.avatar_url`, `categories.icon_url`, and `products.image_url` store raw unverified text URLs with no `media_assets` foreign key, no variant manifest, no retention/TTL tracking, and no legal-hold protection.
   - `user_roles` currently restricts `role` to `('customer', 'merchant', 'rider', 'admin')` and lacks `'pharmacist'` for Zaff Meds prescription verification.

---

## 2. ZISE v1.1 Hybrid Architecture Overview

ZISE v1.1 pairs **zero-egress public object storage** with **strictly RLS-gated private storage**, coordinated by a **Supabase PostgreSQL metadata plane** and **Edge Gateway**:

- **Metadata & Control Plane:** Supabase PostgreSQL (`005_zise_media_engine.sql`) with strict Row-Level Security (RLS).
- **Public Object Storage:** **Tigris Standard** (S3-compatible global object storage) for public, CDN-cacheable assets (`catalog-public`, `shop-public`, `service-public`).
- **Private Object Storage:** **Supabase Private Storage** for PII, medical, and order-scoped assets (`medical-private`, `user-private`, `order-private`, `media-quarantine`), accessed exclusively via short-lived signed URLs and logged in `media_access_logs`.
- **Edge Gateway:** Cloudflare Workers / Supabase Edge Functions handling `idempotency_key` upload session creation, bounded presigned PUT URLs, SHA-256 deduplication checks, upload confirmation, and signed-read minting.
- **Mobile Client:** `expo-image` + `expo-image-manipulator` for on-device WebP transcoding, `w160`/`w320`/`w640` variant generation, and local disk caching.

### Namespace Matrix

| Namespace | Provider | Visibility | Default TTL / Retention | Primary Purposes | RLS Read Scope |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `catalog-public` | Tigris Standard | Public | Permanent (deduplicated) | `product_image` | `anon`, `authenticated` (only `approved`/`ready`) |
| `shop-public` | Tigris Standard | Public | Permanent | `shop_banner`, `shop_logo` | `anon`, `authenticated` (only `approved`/`ready`) |
| `service-public` | Tigris Standard | Public | Permanent | `service_icon` | `anon`, `authenticated` (only `approved`/`ready`) |
| `medical-private` | Supabase Private | Private | 5 years (`archive`) | `prescription_upload` | Owner, Pharmacist, Admin |
| `user-private` | Supabase Private | Private | Permanent / 7d (`parchi_scan`) | `user_avatar`, `merchant_kyc`, `rider_shift_selfie`, `parchi_scan` | Owner, Admin |
| `order-private` | Supabase Private | Private | 30–45 days (`delete`) | `delivery_proof`, `support_attachment` | Order Customer, Store Merchant, Assigned Rider, Admin |
| `media-quarantine` | Supabase Private | Private | 24 hours (`delete`) | Unconfirmed / pending scans | Owner (write/own), Admin |

---

## 3. Five ZAFF-IT Enhancements in ZISE v1.1

### (a) On-Device `expo-image-manipulator` WebP & Variant Generation
- In MVP Phase 1, running a dedicated Sharp/libvips container adds operational cost and cold-start latency.
- Instead, the Expo mobile client uses `expo-image-manipulator` **before upload** to transcode images to **WebP** and generate three responsive widths:
  - `w160` (cart thumbnails, category chips)
  - `w320` (product grid cards)
  - `w640` (product detail hero, prescription/parchi legible view)
- Each variant is recorded in `media_variants` with `generated_on_device = true`, keeping bandwidth low on 4G/3G networks in Makrana while maintaining crisp rendering in `expo-image`.

### (b) Free-Tier Storage Protection: 30–45 Day & 24h TTL Auto-Prune
- To stay comfortably within **Supabase's 1GB free-tier private storage limit**:
  - `order-private` delivery proofs carry a **30–45 day TTL** (`expires_at`, default 45 days in `media_retention_rules`). Once expired—and provided no active row exists in `media_legal_holds` (e.g., open dispute/refund)—the scheduled prune job deletes the object and marks `status = 'purged'`.
  - `media-quarantine` objects (abandoned or unconfirmed uploads) carry a **24-hour TTL** orphan cleanup rule.

### (c) `parchi_scan` (7-Day TTL) & Master Catalog SHA-256 Deduplication
- **`parchi_scan`:** Customers in Makrana frequently upload photos of handwritten kirana grocery lists (*parchis*). These are stored in `user-private` with a **7-day TTL** (`expires_at = now() + interval '7 days'`), processed via OCR into structured cart suggestions, and automatically purged after 7 days.
- **Master Catalog SHA-256 Deduplication:** Before issuing a presigned PUT URL for `catalog-public` (`product_image`), the gateway checks `media_assets.sha256_hash`. If an `approved`/`ready` master asset already exists with the same SHA-256, the session resolves immediately as `deduplicated` (`dedup_hit_asset_id` / `dedup_master_asset_id`), allowing multiple Makrana kiranas to reuse shared SKU photos with zero duplicate storage.

### (d) `idempotency_key` Upload Sessions & `Content-Length` Bounds
- Every upload initiation requires a client-generated UUID `idempotency_key` stored uniquely in `media_upload_sessions.idempotency_key`. Network retries return the existing active session instead of creating orphan keys.
- Presigned PUT URLs enforce strict `min_byte_size` and `max_byte_size` (`Content-Length` / signed header constraints) so clients cannot abuse presigned URLs to upload arbitrary multi-hundred-MB payloads.

### (e) Strict Zaff Meds OCR Rule (No Auto-Confirmed Dosages)
- For `medical-private` (`prescription_upload`), OCR extraction populates `prescription_ocr_fields`.
- **Safety Invariant:** Automated OCR **must never** auto-confirm medicine dosages (`is_dosage_field = true`). Any dosage field or unclear handwriting remains in `review_status = 'needs_review'` (and parent `prescriptions.status = 'needs_review'`) until a verified `pharmacist` or `admin` explicitly reviews and records a decision in `prescription_verifications`.
- This invariant is enforced both at the application layer and via a PostgreSQL `BEFORE INSERT` trigger (`enforce_dosage_ocr_needs_review`) in `005_zise_media_engine.sql`.

---

## 4. End-to-End Upload & Verification Flow

1. **Client Pre-Processing:** Mobile app compresses image to WebP (`w160`, `w320`, `w640`) via `expo-image-manipulator` and computes SHA-256.
2. **Initiate (`POST /media/upload-init`):** Client sends `ZiseUploadInitRequest` with `idempotency_key`, `sha256_hash`, and `byte_size`.
   - Gateway checks `idempotency_key` -> returns existing session if active.
   - Gateway checks `catalog-public` SHA-256 dedup -> if hit, links `dedup_hit_asset_id` and skips upload.
   - Otherwise, inserts `media_upload_sessions` (`status = 'initiated'`) and returns bounded presigned PUT URL(s).
3. **Direct PUT:** Client uploads directly to Tigris Standard (public) or Supabase Private Storage (quarantine/private).
4. **Confirm (`POST /media/upload-confirm`):** Gateway verifies object existence/size, creates `media_assets` + `media_variants`, sets `expires_at` from `media_retention_rules`, logs `media_access_logs`, and enqueues `media_processing_jobs` (e.g., `parchi_ocr` or `prescription_ocr`).
5. **Zaff Meds Verification:** Pharmacist inspects private signed URL, reviews `prescription_ocr_fields` (`needs_review`), and writes `prescription_verifications` + `medicine_history`.
