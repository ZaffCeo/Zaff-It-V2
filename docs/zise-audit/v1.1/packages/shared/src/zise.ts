// ZAFF-IT ZISE v1.1 Shared Types, Namespaces, DTOs & Storage Adapter Interface
// Matches infrastructure/database/005_zise_media_engine.sql

import type { ISOTimestamp, UUID } from './types';

export const ZISE_PUBLIC_NAMESPACES = [
  'catalog-public',
  'shop-public',
  'service-public',
] as const;

export const ZISE_PRIVATE_NAMESPACES = [
  'medical-private',
  'user-private',
  'order-private',
  'media-quarantine',
] as const;

export const ZISE_NAMESPACES = [
  ...ZISE_PUBLIC_NAMESPACES,
  ...ZISE_PRIVATE_NAMESPACES,
] as const;

export type ZisePublicNamespace = (typeof ZISE_PUBLIC_NAMESPACES)[number];
export type ZisePrivateNamespace = (typeof ZISE_PRIVATE_NAMESPACES)[number];
export type ZiseNamespace = (typeof ZISE_NAMESPACES)[number];

export type ZisePurpose =
  | 'product_image'
  | 'shop_banner'
  | 'shop_logo'
  | 'service_icon'
  | 'prescription_upload'
  | 'parchi_scan'
  | 'delivery_proof'
  | 'rider_shift_selfie'
  | 'merchant_kyc'
  | 'user_avatar'
  | 'support_attachment';

export type ZiseStorageProvider = 'tigris' | 'supabase_private' | 'r2_legacy';

export type ZiseAssetStatus =
  | 'quarantined'
  | 'scanning'
  | 'processing'
  | 'ready'
  | 'approved'
  | 'rejected'
  | 'archived'
  | 'purged';

export type ZiseModerationStatus = 'pending' | 'approved' | 'rejected' | 'flagged';
export type ZiseVisibility = 'public' | 'private';
export type ZiseVariantName = 'w160' | 'w320' | 'w640' | 'original' | 'blurhash' | 'thumbnail';
export type ZiseVariantFormat = 'webp' | 'jpeg' | 'png' | 'avif' | 'pdf';
export type ZiseUploadSessionStatus =
  | 'initiated'
  | 'uploaded'
  | 'confirmed'
  | 'deduplicated'
  | 'expired'
  | 'failed';

export type ZiseProcessingJobType =
  | 'sha256_verify'
  | 'virus_scan'
  | 'variant_verify'
  | 'parchi_ocr'
  | 'prescription_ocr'
  | 'ttl_purge'
  | 'restore_from_archive';

export type ZiseProcessingJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type PrescriptionStatus =
  | 'uploaded'
  | 'ocr_processing'
  | 'needs_review'
  | 'verified'
  | 'rejected'
  | 'expired';

export type OcrFieldReviewStatus = 'needs_review' | 'confirmed' | 'edited' | 'rejected';

export interface MediaAsset {
  id: UUID;
  owner_user_id: UUID;
  store_id: UUID | null;
  order_id: UUID | null;
  product_id: UUID | null;
  namespace: ZiseNamespace;
  purpose: ZisePurpose;
  storage_provider: ZiseStorageProvider;
  bucket_name: string;
  object_key: string;
  sha256_hash: string;
  dedup_master_asset_id: UUID | null;
  mime_type: string;
  byte_size: number;
  width_px: number | null;
  height_px: number | null;
  status: ZiseAssetStatus;
  moderation_status: ZiseModerationStatus;
  visibility: ZiseVisibility;
  expires_at: ISOTimestamp | null;
  purged_at: ISOTimestamp | null;
  metadata: Record<string, unknown>;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface MediaVariant {
  id: UUID;
  asset_id: UUID;
  variant_name: ZiseVariantName;
  width_px: number;
  height_px: number;
  format: ZiseVariantFormat;
  byte_size: number;
  object_key: string;
  public_url: string | null;
  generated_on_device: boolean;
  created_at: ISOTimestamp;
}

export interface MediaUploadSession {
  id: UUID;
  idempotency_key: string;
  user_id: UUID;
  namespace: ZiseNamespace;
  purpose: ZisePurpose;
  storage_provider: ZiseStorageProvider;
  bucket_name: string;
  object_key: string;
  expected_mime_type: string;
  min_byte_size: number;
  max_byte_size: number;
  declared_byte_size: number | null;
  declared_sha256: string | null;
  dedup_hit_asset_id: UUID | null;
  asset_id: UUID | null;
  status: ZiseUploadSessionStatus;
  expires_at: ISOTimestamp;
  confirmed_at: ISOTimestamp | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Prescription {
  id: UUID;
  customer_id: UUID;
  order_id: UUID | null;
  store_id: UUID | null;
  status: PrescriptionStatus;
  patient_name: string | null;
  prescriber_name: string | null;
  prescribed_date: string | null;
  valid_until: string | null;
  notes: string | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface PrescriptionOcrField {
  id: UUID;
  prescription_id: UUID;
  document_id: UUID;
  field_name: string;
  raw_value: string | null;
  normalized_value: string | null;
  confidence_score: number | null;
  review_status: OcrFieldReviewStatus;
  is_dosage_field: boolean;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

// ============================================================================
// GATEWAY DTOs (Upload Init, Confirm, Restore, Signed Read)
// ============================================================================

export interface ZiseVariantDeclaration {
  variant_name: Extract<ZiseVariantName, 'w160' | 'w320' | 'w640'>;
  width_px: number;
  height_px: number;
  format: 'webp';
  byte_size: number;
}

export interface ZiseUploadInitRequest {
  idempotency_key: UUID;
  namespace: ZiseNamespace;
  purpose: ZisePurpose;
  content_type: 'image/webp' | 'image/jpeg' | 'image/png' | 'application/pdf';
  file_ext: 'webp' | 'jpg' | 'jpeg' | 'png' | 'pdf';
  byte_size: number;
  sha256_hash: string;
  width_px?: number;
  height_px?: number;
  store_id?: UUID;
  order_id?: UUID;
  product_id?: UUID;
  variants_declared?: ZiseVariantDeclaration[];
}

export interface ZisePresignedVariantTarget {
  variant_name: Extract<ZiseVariantName, 'w160' | 'w320' | 'w640'>;
  object_key: string;
  upload_url: string;
  public_url: string | null;
  max_byte_size: number;
}

export interface ZiseUploadInitResponse {
  session_id: UUID;
  idempotency_key: UUID;
  deduplicated: boolean;
  dedup_asset_id: UUID | null;
  storage_provider: ZiseStorageProvider;
  bucket_name: string;
  object_key: string;
  upload_url: string | null;
  public_url: string | null;
  min_byte_size: number;
  max_byte_size: number;
  expires_at: ISOTimestamp;
  variant_targets: ZisePresignedVariantTarget[];
}

export interface ZiseUploadConfirmRequest {
  session_id: UUID;
  idempotency_key: UUID;
  sha256_hash: string;
  actual_byte_size: number;
  width_px?: number;
  height_px?: number;
  variants_uploaded?: ZiseVariantDeclaration[];
  metadata?: Record<string, unknown>;
}

export interface ZiseUploadConfirmResponse {
  asset: MediaAsset;
  variants: MediaVariant[];
  deduplicated: boolean;
  queued_jobs: ZiseProcessingJobType[];
}

export interface ZiseRestoreRequest {
  asset_id: UUID;
  reason: string;
}

export interface ZiseRestoreResponse {
  asset_id: UUID;
  job_id: UUID;
  status: ZiseProcessingJobStatus;
  estimated_ready_at: ISOTimestamp | null;
}

export interface ZiseSignedReadResponse {
  asset_id: UUID;
  signed_url: string;
  expires_at: ISOTimestamp;
}

// ============================================================================
// STORAGE PROVIDER ADAPTER INTERFACE (Tigris Standard / Supabase Private)
// ============================================================================

export interface ZisePresignPutParams {
  bucket: string;
  objectKey: string;
  contentType: string;
  minByteSize: number;
  maxByteSize: number;
  expiresInSeconds: number;
}

export interface ZiseObjectHeadResult {
  exists: boolean;
  byteSize: number | null;
  contentType: string | null;
  etag: string | null;
}

export interface ZiseStorageAdapter {
  readonly provider: ZiseStorageProvider;
  createPresignedPutUrl(params: ZisePresignPutParams): Promise<string>;
  createSignedReadUrl(bucket: string, objectKey: string, expiresInSeconds: number): Promise<string>;
  headObject(bucket: string, objectKey: string): Promise<ZiseObjectHeadResult>;
  deleteObject(bucket: string, objectKey: string): Promise<void>;
  copyObject(sourceBucket: string, sourceKey: string, destBucket: string, destKey: string): Promise<void>;
}
