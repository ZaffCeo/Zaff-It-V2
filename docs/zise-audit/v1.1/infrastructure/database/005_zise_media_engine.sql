-- ZAFF-IT ZISE v1.1 Media Engine & Zaff Meds Schema
-- Compatible with 001_initial_schema.sql & 002_rls_policies.sql
-- Rules: All timestamps TIMESTAMPTZ in UTC; strict RLS on all tables.

SET timezone = 'UTC';

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. ROLE EXTENSION FOR PHARMACIST & HELPER FUNCTIONS
-- ============================================================================

DO $$
BEGIN
    ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
    ALTER TABLE public.user_roles
        ADD CONSTRAINT user_roles_role_check
        CHECK (role IN ('customer', 'merchant', 'rider', 'admin', 'pharmacist'));
END;
$$;

CREATE OR REPLACE FUNCTION public.is_pharmacist()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT public.has_role('pharmacist');
$$;

-- ============================================================================
-- 2. ZISE CORE MEDIA REGISTRY TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.media_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
    namespace TEXT NOT NULL CHECK (
        namespace IN (
            'catalog-public',
            'shop-public',
            'service-public',
            'medical-private',
            'user-private',
            'order-private',
            'media-quarantine'
        )
    ),
    purpose TEXT NOT NULL CHECK (
        purpose IN (
            'product_image',
            'shop_banner',
            'shop_logo',
            'service_icon',
            'prescription_upload',
            'parchi_scan',
            'delivery_proof',
            'rider_shift_selfie',
            'merchant_kyc',
            'user_avatar',
            'support_attachment'
        )
    ),
    storage_provider TEXT NOT NULL CHECK (
        storage_provider IN ('tigris', 'supabase_private', 'r2_legacy')
    ),
    bucket_name TEXT NOT NULL,
    object_key TEXT NOT NULL,
    sha256_hash TEXT NOT NULL CHECK (sha256_hash ~ '^[a-f0-9]{64}$'),
    dedup_master_asset_id UUID REFERENCES public.media_assets(id) ON DELETE SET NULL,
    mime_type TEXT NOT NULL,
    byte_size BIGINT NOT NULL CHECK (byte_size > 0),
    width_px INTEGER CHECK (width_px IS NULL OR width_px > 0),
    height_px INTEGER CHECK (height_px IS NULL OR height_px > 0),
    status TEXT NOT NULL DEFAULT 'quarantined' CHECK (
        status IN ('quarantined', 'scanning', 'processing', 'ready', 'approved', 'rejected', 'archived', 'purged')
    ),
    moderation_status TEXT NOT NULL DEFAULT 'pending' CHECK (
        moderation_status IN ('pending', 'approved', 'rejected', 'flagged')
    ),
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private')),
    expires_at TIMESTAMPTZ,
    purged_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (storage_provider, bucket_name, object_key)
);

CREATE TABLE IF NOT EXISTS public.media_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
    variant_name TEXT NOT NULL CHECK (
        variant_name IN ('w160', 'w320', 'w640', 'original', 'blurhash', 'thumbnail')
    ),
    width_px INTEGER NOT NULL CHECK (width_px > 0),
    height_px INTEGER NOT NULL CHECK (height_px > 0),
    format TEXT NOT NULL CHECK (format IN ('webp', 'jpeg', 'png', 'avif', 'pdf')),
    byte_size BIGINT NOT NULL CHECK (byte_size > 0),
    object_key TEXT NOT NULL,
    public_url TEXT,
    generated_on_device BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (asset_id, variant_name)
);

CREATE TABLE IF NOT EXISTS public.media_upload_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key TEXT NOT NULL UNIQUE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    namespace TEXT NOT NULL CHECK (
        namespace IN (
            'catalog-public',
            'shop-public',
            'service-public',
            'medical-private',
            'user-private',
            'order-private',
            'media-quarantine'
        )
    ),
    purpose TEXT NOT NULL CHECK (
        purpose IN (
            'product_image',
            'shop_banner',
            'shop_logo',
            'service_icon',
            'prescription_upload',
            'parchi_scan',
            'delivery_proof',
            'rider_shift_selfie',
            'merchant_kyc',
            'user_avatar',
            'support_attachment'
        )
    ),
    storage_provider TEXT NOT NULL CHECK (
        storage_provider IN ('tigris', 'supabase_private', 'r2_legacy')
    ),
    bucket_name TEXT NOT NULL,
    object_key TEXT NOT NULL,
    expected_mime_type TEXT NOT NULL,
    min_byte_size BIGINT NOT NULL DEFAULT 1 CHECK (min_byte_size > 0),
    max_byte_size BIGINT NOT NULL CHECK (max_byte_size >= min_byte_size),
    declared_byte_size BIGINT CHECK (
        declared_byte_size IS NULL OR (declared_byte_size BETWEEN min_byte_size AND max_byte_size)
    ),
    declared_sha256 TEXT CHECK (declared_sha256 IS NULL OR declared_sha256 ~ '^[a-f0-9]{64}$'),
    dedup_hit_asset_id UUID REFERENCES public.media_assets(id) ON DELETE SET NULL,
    asset_id UUID REFERENCES public.media_assets(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'initiated' CHECK (
        status IN ('initiated', 'uploaded', 'confirmed', 'deduplicated', 'expired', 'failed')
    ),
    expires_at TIMESTAMPTZ NOT NULL,
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.media_processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
    job_type TEXT NOT NULL CHECK (
        job_type IN (
            'sha256_verify',
            'virus_scan',
            'variant_verify',
            'parchi_ocr',
            'prescription_ocr',
            'ttl_purge',
            'restore_from_archive'
        )
    ),
    status TEXT NOT NULL DEFAULT 'queued' CHECK (
        status IN ('queued', 'running', 'completed', 'failed', 'cancelled')
    ),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    result JSONB,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.media_retention_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    namespace TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT '*',
    ttl_days INTEGER CHECK (ttl_days IS NULL OR ttl_days > 0),
    ttl_hours INTEGER CHECK (ttl_hours IS NULL OR ttl_hours > 0),
    action TEXT NOT NULL CHECK (action IN ('delete', 'archive', 'anonymize')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (namespace, purpose)
);

CREATE TABLE IF NOT EXISTS public.media_legal_holds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    reason TEXT NOT NULL,
    placed_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    released_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    placed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    released_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.media_access_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_role TEXT,
    action TEXT NOT NULL CHECK (
        action IN ('presign_put', 'confirm_upload', 'signed_url_read', 'download', 'delete', 'restore', 'ocr_read')
    ),
    ip_hash TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.media_usage_metrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    metric_date DATE NOT NULL,
    storage_provider TEXT NOT NULL CHECK (
        storage_provider IN ('tigris', 'supabase_private', 'r2_legacy')
    ),
    namespace TEXT NOT NULL,
    total_assets BIGINT NOT NULL DEFAULT 0 CHECK (total_assets >= 0),
    total_bytes BIGINT NOT NULL DEFAULT 0 CHECK (total_bytes >= 0),
    egress_bytes BIGINT NOT NULL DEFAULT 0 CHECK (egress_bytes >= 0),
    dedup_saved_bytes BIGINT NOT NULL DEFAULT 0 CHECK (dedup_saved_bytes >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (metric_date, storage_provider, namespace)
);

-- ============================================================================
-- 3. ZAFF MEDS PRESCRIPTION & VERIFICATION TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.prescriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'uploaded' CHECK (
        status IN ('uploaded', 'ocr_processing', 'needs_review', 'verified', 'rejected', 'expired')
    ),
    patient_name TEXT,
    prescriber_name TEXT,
    prescribed_date DATE,
    valid_until DATE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prescription_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
    asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE RESTRICT,
    page_number INTEGER NOT NULL DEFAULT 1 CHECK (page_number >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (prescription_id, asset_id)
);

CREATE TABLE IF NOT EXISTS public.prescription_ocr_fields (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES public.prescription_documents(id) ON DELETE CASCADE,
    field_name TEXT NOT NULL,
    raw_value TEXT,
    normalized_value TEXT,
    confidence_score NUMERIC(4,3) CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
    review_status TEXT NOT NULL DEFAULT 'needs_review' CHECK (
        review_status IN ('needs_review', 'confirmed', 'edited', 'rejected')
    ),
    is_dosage_field BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Strict Zaff Meds OCR Rule: never auto-confirm medicine dosage on OCR insert
CREATE OR REPLACE FUNCTION public.enforce_dosage_ocr_needs_review()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.is_dosage_field = true THEN
        NEW.review_status := 'needs_review';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prescription_ocr_dosage_guard ON public.prescription_ocr_fields;
CREATE TRIGGER trg_prescription_ocr_dosage_guard
    BEFORE INSERT ON public.prescription_ocr_fields
    FOR EACH ROW EXECUTE FUNCTION public.enforce_dosage_ocr_needs_review();

CREATE TABLE IF NOT EXISTS public.prescription_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
    verified_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    verifier_role TEXT NOT NULL CHECK (verifier_role IN ('pharmacist', 'admin')),
    decision TEXT NOT NULL CHECK (decision IN ('approved', 'needs_review', 'rejected')),
    rejection_reason TEXT,
    verified_dosage_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.medicine_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    prescription_id UUID REFERENCES public.prescriptions(id) ON DELETE SET NULL,
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    medicine_name TEXT NOT NULL,
    dosage_text TEXT NOT NULL,
    frequency_text TEXT,
    dispensed_qty INTEGER CHECK (dispensed_qty IS NULL OR dispensed_qty > 0),
    dispensed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 4. DEFAULT RETENTION RULES SEED (FREE-TIER PROTECTION)
-- ============================================================================

INSERT INTO public.media_retention_rules (namespace, purpose, ttl_days, ttl_hours, action, description)
VALUES
    ('media-quarantine', '*', NULL, 24, 'delete', '24h TTL orphan cleanup on unconfirmed quarantine uploads'),
    ('order-private', 'delivery_proof', 45, NULL, 'delete', '45-day TTL auto-prune on delivery proofs to protect Supabase 1GB tier'),
    ('user-private', 'parchi_scan', 7, NULL, 'delete', '7-day TTL auto-prune on handwritten kirana parchi scans'),
    ('medical-private', 'prescription_upload', 1825, NULL, 'archive', '5-year compliance retention for verified medical prescriptions')
ON CONFLICT (namespace, purpose) DO NOTHING;

-- ============================================================================
-- 5. INDEXES FOR QUERY & CLEANUP PERFORMANCE
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_media_assets_owner_created ON public.media_assets (owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_assets_ns_status ON public.media_assets (namespace, status);
CREATE INDEX IF NOT EXISTS idx_media_assets_sha256_catalog ON public.media_assets (sha256_hash)
    WHERE namespace = 'catalog-public' AND status IN ('approved', 'ready');
CREATE INDEX IF NOT EXISTS idx_media_assets_expires ON public.media_assets (expires_at)
    WHERE expires_at IS NOT NULL AND purged_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_media_assets_order_id ON public.media_assets (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_media_variants_asset_id ON public.media_variants (asset_id);
CREATE INDEX IF NOT EXISTS idx_media_upload_sessions_user ON public.media_upload_sessions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_upload_sessions_expires ON public.media_upload_sessions (expires_at)
    WHERE status = 'initiated';
CREATE INDEX IF NOT EXISTS idx_media_processing_jobs_status ON public.media_processing_jobs (status, created_at);
CREATE INDEX IF NOT EXISTS idx_media_legal_holds_active ON public.media_legal_holds (asset_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_media_access_logs_asset ON public.media_access_logs (asset_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prescriptions_customer_status ON public.prescriptions (customer_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prescription_ocr_fields_rx ON public.prescription_ocr_fields (prescription_id, review_status);
CREATE INDEX IF NOT EXISTS idx_medicine_history_customer ON public.medicine_history (customer_id, dispensed_at DESC);

-- ============================================================================
-- 6. UPDATED_AT TRIGGERS
-- ============================================================================

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'media_assets',
        'media_upload_sessions',
        'media_processing_jobs',
        'media_retention_rules',
        'media_usage_metrics',
        'prescriptions',
        'prescription_ocr_fields'
    ]
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;
             CREATE TRIGGER trg_%I_updated_at
             BEFORE UPDATE ON public.%I
             FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_utc();',
            tbl, tbl, tbl, tbl
        );
    END LOOP;
END;
$$;

-- ============================================================================
-- 7. ENABLE RLS ON ALL ZISE & ZAFF MEDS TABLES
-- ============================================================================

ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_upload_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_retention_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_legal_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_usage_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_ocr_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_history ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 8. STRICT RLS POLICIES
-- ============================================================================

-- 8a. media_assets: public read ONLY for approved/ready public namespaces
CREATE POLICY media_assets_public_read ON public.media_assets
    FOR SELECT TO anon, authenticated
    USING (
        visibility = 'public'
        AND namespace IN ('catalog-public', 'shop-public', 'service-public')
        AND status IN ('approved', 'ready')
    );

-- 8b. media_assets: strict private read (owner, pharmacist for medical-private, order parties for order-private, admin)
CREATE POLICY media_assets_private_read ON public.media_assets
    FOR SELECT TO authenticated
    USING (
        owner_user_id = auth.uid()
        OR public.is_admin()
        OR (namespace = 'medical-private' AND public.is_pharmacist())
        OR (
            namespace = 'order-private'
            AND order_id IS NOT NULL
            AND (
                public.is_rider_for_order(order_id)
                OR EXISTS (
                    SELECT 1 FROM public.orders o
                    WHERE o.id = media_assets.order_id
                      AND (o.customer_id = auth.uid() OR public.is_merchant_owner_of_store(o.store_id))
                )
            )
        )
    );

CREATE POLICY media_assets_owner_insert ON public.media_assets
    FOR INSERT TO authenticated
    WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

CREATE POLICY media_assets_admin_update_delete ON public.media_assets
    FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- 8c. media_variants: mirrors parent media_assets visibility
CREATE POLICY media_variants_read_scoped ON public.media_variants
    FOR SELECT TO anon, authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.media_assets ma
            WHERE ma.id = media_variants.asset_id
              AND (
                  (
                      ma.visibility = 'public'
                      AND ma.namespace IN ('catalog-public', 'shop-public', 'service-public')
                      AND ma.status IN ('approved', 'ready')
                  )
                  OR (
                      auth.uid() IS NOT NULL
                      AND (
                          ma.owner_user_id = auth.uid()
                          OR public.is_admin()
                          OR (ma.namespace = 'medical-private' AND public.is_pharmacist())
                      )
                  )
              )
        )
    );

CREATE POLICY media_variants_admin_write ON public.media_variants
    FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- 8d. media_upload_sessions: owner or admin
CREATE POLICY media_upload_sessions_select_own_or_admin ON public.media_upload_sessions
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY media_upload_sessions_insert_own ON public.media_upload_sessions
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY media_upload_sessions_admin_write ON public.media_upload_sessions
    FOR UPDATE TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- 8e. Ops / Governance tables: admin-only (edge functions use service role)
CREATE POLICY media_processing_jobs_admin_only ON public.media_processing_jobs
    FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

CREATE POLICY media_retention_rules_admin_only ON public.media_retention_rules
    FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

CREATE POLICY media_legal_holds_admin_only ON public.media_legal_holds
    FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

CREATE POLICY media_access_logs_admin_only ON public.media_access_logs
    FOR SELECT TO authenticated
    USING (public.is_admin());

CREATE POLICY media_usage_metrics_admin_only ON public.media_usage_metrics
    FOR SELECT TO authenticated
    USING (public.is_admin());

-- 8f. Zaff Meds: strict customer / pharmacist / admin RLS
CREATE POLICY prescriptions_select_scoped ON public.prescriptions
    FOR SELECT TO authenticated
    USING (
        customer_id = auth.uid()
        OR public.is_pharmacist()
        OR public.is_admin()
    );

CREATE POLICY prescriptions_insert_own ON public.prescriptions
    FOR INSERT TO authenticated
    WITH CHECK (customer_id = auth.uid());

CREATE POLICY prescriptions_update_pharmacist_or_admin ON public.prescriptions
    FOR UPDATE TO authenticated
    USING (public.is_pharmacist() OR public.is_admin())
    WITH CHECK (public.is_pharmacist() OR public.is_admin());

CREATE POLICY prescription_documents_select_scoped ON public.prescription_documents
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.prescriptions p
            WHERE p.id = prescription_documents.prescription_id
              AND (p.customer_id = auth.uid() OR public.is_pharmacist() OR public.is_admin())
        )
    );

CREATE POLICY prescription_documents_insert_own ON public.prescription_documents
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.prescriptions p
            WHERE p.id = prescription_documents.prescription_id
              AND p.customer_id = auth.uid()
        )
    );

CREATE POLICY prescription_ocr_fields_select_scoped ON public.prescription_ocr_fields
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.prescriptions p
            WHERE p.id = prescription_ocr_fields.prescription_id
              AND (p.customer_id = auth.uid() OR public.is_pharmacist() OR public.is_admin())
        )
    );

CREATE POLICY prescription_ocr_fields_pharmacist_write ON public.prescription_ocr_fields
    FOR UPDATE TO authenticated
    USING (public.is_pharmacist() OR public.is_admin())
    WITH CHECK (public.is_pharmacist() OR public.is_admin());

CREATE POLICY prescription_verifications_select_scoped ON public.prescription_verifications
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.prescriptions p
            WHERE p.id = prescription_verifications.prescription_id
              AND (p.customer_id = auth.uid() OR public.is_pharmacist() OR public.is_admin())
        )
    );

CREATE POLICY prescription_verifications_pharmacist_insert ON public.prescription_verifications
    FOR INSERT TO authenticated
    WITH CHECK (
        (verified_by = auth.uid() AND public.is_pharmacist())
        OR public.is_admin()
    );

CREATE POLICY medicine_history_select_scoped ON public.medicine_history
    FOR SELECT TO authenticated
    USING (
        customer_id = auth.uid()
        OR public.is_pharmacist()
        OR public.is_admin()
    );

CREATE POLICY medicine_history_pharmacist_write ON public.medicine_history
    FOR INSERT TO authenticated
    WITH CHECK (public.is_pharmacist() OR public.is_admin());
