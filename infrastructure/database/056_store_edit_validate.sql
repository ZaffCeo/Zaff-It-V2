-- 056: Validate GSTIN constraint (split from 055 per CR review of PR #69)
-- Runs in its OWN transaction so the validation scan never holds the
-- constraint-change lock. Idempotent: validating an already-VALID constraint
-- is a no-op (constraint was validated in 055's transaction on this project).

ALTER TABLE public.stores VALIDATE CONSTRAINT stores_gstin_format_check;
