-- 184 — the catalogue verification queue
--
-- ## Why this exists
--
-- Migration 183 added 167 products with `verification_status = 'unverified'` on
-- purpose: a brand and a pack size are facts we can state, but "this shop stocks it
-- and here is its price" is a claim only a merchant can make. The gap that left was
-- mechanical — nothing in the app could *see* those rows, so "unverified" was a dead
-- end rather than a to-do.
--
-- This migration gives the state a door:
--
--   * `admin_catalogue_review` — the queue an admin screen reads. Read-only, and it
--     runs with the caller's rights (`security_invoker`), so a merchant cannot use
--     it to browse another shop's data.
--   * `admin_catalogue_decide(...)` — the only way a row leaves `unverified`, and it
--     refuses anyone who is not an admin. Decisions are `verified` or `rejected`;
--     there is deliberately **no** bulk "approve all", because the point of the queue
--     is that a human looked.
--
-- ## What it does not do
--
-- It never writes a price, a stock count or an image. Verification is a statement
-- about the *product record* (`brand`, `name`, `unit_label`, and whether a picture
-- matches the packet), not about a deal. `store_products` is untouched.

-- ---------------------------------------------------------------------------
-- The queue
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.admin_catalogue_review
WITH (security_invoker = true) AS
SELECT p.id,
       p.sku,
       p.name,
       p.brand,
       p.unit_label,
       p.hi_name,
       p.barcode,
       p.category_id,
       c.slug  AS category_slug,
       c.name  AS category_name,
       p.image_url,
       p.source_system,
       p.created_at
  FROM public.products p
  JOIN public.categories c ON c.id = p.category_id
 WHERE p.verification_status = 'unverified'
   AND p.is_active = true;

COMMENT ON VIEW public.admin_catalogue_review IS
  'Products waiting for a human decision (migration 184). Read-only; writes go through admin_catalogue_decide.';

-- ---------------------------------------------------------------------------
-- The decision
-- ---------------------------------------------------------------------------
/*
 * Takes ids, not a filter, so an admin can never "approve whatever matched" by
 * accident. Returns the rows it actually changed, which is how the screen shows a
 * count it did not have to compute twice.
 *
 * `p_decision` is text rather than an enum so a typo fails loudly here instead of
 * needing a migration to extend a type later.
 */
CREATE OR REPLACE FUNCTION public.admin_catalogue_decide(
  p_ids uuid[],
  p_decision text
)
RETURNS TABLE (id uuid, verification_status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_catalogue_decide: admin only' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'admin_catalogue_decide: decision must be verified or rejected, got %', p_decision
      USING ERRCODE = '22023';
  END IF;

  IF p_ids IS NULL OR array_length(p_ids, 1) IS NULL THEN
    RETURN;  -- nothing asked, nothing done
  END IF;

  v_status := p_decision;

  RETURN QUERY
  UPDATE public.products p
     SET verification_status = v_status,
         /* A rejected row is switched off rather than deleted: the SKU may already be
            referenced by a listing, and a delete would take a shop's shelf with it. */
         is_active = (v_status = 'verified'),
         updated_at = now()
   WHERE p.id = ANY (p_ids)
     AND p.verification_status = 'unverified'
  RETURNING p.id, p.verification_status;
END;
$$;

COMMENT ON FUNCTION public.admin_catalogue_decide(uuid[], text) IS
  'Admin-only: moves unverified products to verified or rejected. Never touches price, stock or images.';

REVOKE ALL ON FUNCTION public.admin_catalogue_decide(uuid[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_catalogue_decide(uuid[], text) TO authenticated;

-- A new view grants SELECT to PUBLIC by default, which outlives the policy and is
-- invisible in the RLS screen. Revoke first, then grant deliberately (BND-11).
REVOKE ALL ON public.admin_catalogue_review FROM PUBLIC, anon;

-- The queue view is readable by any signed-in user, but it only ever contains
-- product *facts* (name/brand/unit), never a shop's price or stock.
GRANT SELECT ON public.admin_catalogue_review TO authenticated;
