-- 055: Store-edit fixes (CodeRabbit review of 054 / PR #69) — applied live as `store_edit_fix_055`
-- (1) Dropped the inherited stores_prep_time_minutes_check (>= 1) — it
--     AND-combined with the new 0–240 range and silently forbade prep = 0.
--     The wider NULL-tolerant stores_prep_time_range_check now governs.
--     Verified live: prep = 0 accepted post-drop; only the range check remains.
-- (2) GSTIN format check re-asserted with the NOT VALID → VALIDATE pattern
--     (constraint added without a full-table scan, validated in its own
--     statement) so replaying this file on a large table never takes a long
--     exclusive lock. End state identical: VALID, named stores_gstin_format_check.

ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_prep_time_minutes_check;

ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_gstin_format_check;
ALTER TABLE public.stores ADD CONSTRAINT stores_gstin_format_check
    CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$')
    NOT VALID;

ALTER TABLE public.stores VALIDATE CONSTRAINT stores_gstin_format_check;
