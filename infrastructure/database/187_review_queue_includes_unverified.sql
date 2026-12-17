-- 187 — the review queue was looking for the wrong word
--
-- Found by audit on 2026-11-26 and it is the exact failure mode this project keeps
-- hitting: a backend that is built, correct, and shows the admin **nothing**.
--
-- `catalog_review_queue` (013) filtered `verification_status = 'needs_review'`.
-- Migration 183 wrote 167 products as `'unverified'`. Different word, same meaning to
-- a human: nobody has looked yet. So `CatalogReviewScreen` has been opening onto an
-- empty list while 167 SKUs waited behind it, and no error was ever raised, because an
-- empty result is not an error.
--
-- The writer is not wrong and the reader is not wrong — the vocabulary was. Both words
-- go in the queue from now on; the column list is unchanged so the screen needs no edit.
--
-- `approve_catalog_product` already updates any product id without a status filter
-- (013:258), so approval works the moment the row is visible. It writes
-- `admin_verified`, which stays distinct from `'verified'` — a different actor made
-- the call, and the audit trail should be able to tell.

CREATE OR REPLACE VIEW public.catalog_review_queue
WITH (security_invoker = true) AS
SELECT id,
       zaff_product_id,
       name,
       brand,
       barcode,
       image_url,
       source_system,
       verification_status,
       unit_label,
       created_at
  FROM public.products
 WHERE verification_status IN ('needs_review', 'unverified');

REVOKE ALL ON public.catalog_review_queue FROM PUBLIC, anon;
GRANT SELECT ON public.catalog_review_queue TO authenticated;

COMMENT ON VIEW public.catalog_review_queue IS
  'Products awaiting a human decision. Includes unverified (183 bulk facts) and needs_review (submissions) — see 187 for why both words exist.';
