-- ============================================================================
-- 103 — Product names stop carrying the platform's own prefix
-- ============================================================================
--
-- WHAT THIS DOES
-- --------------
-- Every product seeded into the Zaff Fresh godown is named
-- "Zaff Fresh <Produce>" — "Zaff Fresh Shimla Apple", "Zaff Fresh Kachri",
-- "Zaff Fresh Robusta Banana". That reads as a brand on the shelf, and it is not
-- one: the apple is an apple. The customer searches "seb", sees a row of products
-- that all begin with the same two words, and nothing on the card tells them
-- anything the gold ZAFF wordmark on the header has not already said.
--
-- This migration strips a leading platform prefix from `products.name` **only**:
--
--     Zaff Fresh Shimla Apple   →  Shimla Apple
--     Zaff Fresh Kachri         →  Kachri
--     Zaff Kwick Batteries      →  Batteries
--
-- WHAT IT DELIBERATELY DOES NOT TOUCH
-- -----------------------------------
--   * `products.brand` — stays 'Zaff Fresh'. Provenance is a fact about the
--     product; the display name is not. Nothing downstream loses the fact.
--   * `products.slug` — URLs are identity. A renamed slug breaks every link
--     already pasted into WhatsApp, and the slug is not what the customer reads.
--   * `stores.name` — "Zaff Fresh — Apna Fruits Godown" is a *shop*, a real Zaff
--     Fresh collection. Prefix removal there would delete an offering.
--   * `categories.name` — this migration does not guess category semantics. See
--     docs/BRAND_PREFIX_AUDIT.md §4 for the two that need a decision first.
--   * Merchant and manufacturer brands are never matched: the WHERE clause is
--     anchored on the platform's own three names.
--
-- WHY A PREFIX AND NOT A BLIND REPLACE
-- ------------------------------------
-- `replace(name, 'Zaff', '')` would also hit "ZaffmIND" and any merchant that
-- legitimately puts Zaff in its own name. The regex is anchored at the start and
-- followed by one of the three platform namespaces, then a space.
--
-- REVERSIBILITY
-- -------------
-- The original names are copied to `products.name_before_prefix_strip` before
-- anything is renamed, so the change is a one-line UPDATE away from undone:
--
--     UPDATE products SET name = name_before_prefix_strip
--      WHERE name_before_prefix_strip IS NOT NULL;
--
-- The column is nullable and unused by the application; it is an audit trail, not
-- a feature. Drop it once the rename has survived a release.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS name_before_prefix_strip TEXT;

-- 1. Remember what the name was, once, for rows that still carry the prefix.
UPDATE public.products
   SET name_before_prefix_strip = name
 WHERE name_before_prefix_strip IS NULL
   AND name ~ '^Zaff (Fresh|Kwick|Same Day) ';

-- 2. Strip it. The `\S` guard keeps a name from becoming empty if a row is
--    literally called "Zaff Fresh " — a blank product name is worse than a
--    prefixed one.
UPDATE public.products
   SET name = regexp_replace(name, '^Zaff (Fresh|Kwick|Same Day) ', ''),
       updated_at = now()
 WHERE name ~ '^Zaff (Fresh|Kwick|Same Day) \S'
   AND name_before_prefix_strip IS NOT NULL;

-- 3. Keep the search index honest: a customer who types "Zaff Fresh Apple"
--    should still find the apple, so the old name is preserved as a search alias
--    when the table has one. `product_aliases` may not exist in every
--    environment, so this is guarded rather than assumed.
DO $$
BEGIN
  IF to_regclass('public.product_aliases') IS NOT NULL THEN
    EXECUTE $sql$
      INSERT INTO public.product_aliases (product_id, alias, source)
      SELECT id, name_before_prefix_strip, 'brand-prefix'
        FROM public.products
       WHERE name_before_prefix_strip IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM public.product_aliases a
            WHERE a.product_id = public.products.id
              AND a.alias = public.products.name_before_prefix_strip
         )
    $sql$;
  END IF;
END $$;
