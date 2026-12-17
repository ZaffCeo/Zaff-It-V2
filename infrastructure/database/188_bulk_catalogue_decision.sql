-- 188 — deciding 454 rows, not 454 times
--
-- After 187 the admin queue opened onto 454 products. The screen approves one row per
-- tap, and `approve_catalog_product` (013) is rightly careful: one id, one decision,
-- one `change_history` row. Careful is not the same as usable — nobody reviews 454
-- products one tap at a time, so in practice the queue stays full and the catalogue
-- stays empty. That is how a good safety check becomes a feature nobody uses.
--
-- This is the bulk door, and it is deliberately thin: it **loops and calls the audited
-- function** rather than doing its own UPDATE. One `change_history` row per product,
-- same validation, same `admin_verified`/`rejected` words. If the single-row rule ever
-- changes, bulk changes with it — there is no second implementation to drift.
--
-- Still no price, no stock, no image: verification is a statement about the product
-- record, not about a deal.

CREATE OR REPLACE FUNCTION public.approve_catalog_products(
  p_ids uuid[],
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS TABLE (decided integer, failed integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id     uuid;
  v_ok     integer := 0;
  v_failed integer := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'approve_catalog_products: admin only' USING ERRCODE = '42501';
  END IF;

  /* A cap, not a limit on the admin — a limit on the damage a bad client can do in one
     request. The screen chunks; the database refuses to be the thing that loops forever. */
  IF p_ids IS NULL OR array_length(p_ids, 1) IS NULL THEN
    RETURN QUERY SELECT 0, 0;
    RETURN;
  END IF;

  IF array_length(p_ids, 1) > 200 THEN
    RAISE EXCEPTION 'approve_catalog_products: max 200 ids per call, got %', array_length(p_ids, 1)
      USING ERRCODE = '22023';
  END IF;

  FOREACH v_id IN ARRAY p_ids LOOP
    BEGIN
      PERFORM public.approve_catalog_product(v_id, p_decision, p_note);
      v_ok := v_ok + 1;
    EXCEPTION WHEN OTHERS THEN
      /* One bad id (deleted, or already decided) must not roll back the other 199.
         The count is returned so the screen can say "198 of 200" instead of lying. */
      v_failed := v_failed + 1;
    END;
  END LOOP;

  RETURN QUERY SELECT v_ok, v_failed;
END;
$$;

COMMENT ON FUNCTION public.approve_catalog_products(uuid[], text, text) IS
  'Admin-only bulk wrapper over approve_catalog_product (max 200 ids). Keeps one change_history row per product.';

REVOKE ALL ON FUNCTION public.approve_catalog_products(uuid[], text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_catalog_products(uuid[], text, text) TO authenticated;
