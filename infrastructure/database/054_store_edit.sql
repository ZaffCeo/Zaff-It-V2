-- 054: Merchant store editing (backlog #5) — applied live as `store_edit_054`
-- (1) gstin column: merchant self-service GST registration number. Optional
--     (NULL allowed), format-checked — invoices show it once line-wise GST
--     breakup lands in Phase 2.
-- (2) Server-side sanity guards for merchant-editable fields: prep 0–240 min,
--     min order ₹0–₹5,000. opens_at/closes_at are DB-typed `time` so invalid
--     times ('25:99') are rejected at the type level (verified live: 22008).
-- E2E (live, JWT-claims): owner edit saved (08:30–21:30 / prep 12 / ₹99 /
-- GSTIN 08ABCDE1234F1Z5) · non-owner update → 0 rows (RLS
-- stores_owner_or_admin_update) · bad GSTIN → 23514 · prep 500 → 23514.

ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS gstin text;

ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_gstin_format_check;
ALTER TABLE public.stores ADD CONSTRAINT stores_gstin_format_check
    CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$');

ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_prep_time_range_check;
ALTER TABLE public.stores ADD CONSTRAINT stores_prep_time_range_check
    CHECK (prep_time_minutes IS NULL OR prep_time_minutes BETWEEN 0 AND 240);

ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_min_order_range_check;
ALTER TABLE public.stores ADD CONSTRAINT stores_min_order_range_check
    CHECK (min_order_paise IS NULL OR min_order_paise BETWEEN 0 AND 500000);
