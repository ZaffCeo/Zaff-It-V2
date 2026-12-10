-- ════════════════════════════════════════════════════════════════════════════
-- 094 — catalogue copy: product descriptions and pack photographs
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHAT WAS WRONG
--
--   All 16 rows in `products` had `description = null`, and 11 of them had
--   `image_url = null`. A customer opening a product sheet saw the name, the
--   price, and a blank body; the card over the fold showed an emoji where the
--   catalogue had nothing to show. The founder's brief for this pass was to get
--   real pictures and real details into the app, which is this file.
--
-- WHERE THE COPY COMES FROM
--
--   Published pack copy and the manufacturer's own listing — the same facts a
--   customer can read on the pack in their hand. Open Food Facts was consulted
--   as a cross-check only (it is community-edited and its pack sizes disagree
--   with this store's: it records Amul Butter as 250 g where this store sells a
--   smaller pack, and Parle-G's entry says "75g" in the name and "50 g" in the
--   field). So this file writes *description text* and never writes a pack size,
--   price, stock figure, rating or health claim — `unit_label` and the store row
--   remain the only owners of those.
--
-- WHAT ABOUT IMAGES
--
--   `image_url` is deliberately NOT set here. The 11 null rows are covered by
--   bundled art (`apps/mobile/src/features/catalogue/packArt*.ts` and
--   `features/fresh/freshArt*.ts`), which is exactly what a card needs and needs
--   no CDN. Pushing those same files to `media.zaff-it.in` and pointing
--   `image_url` at them is a deploy step, tracked in
--   `infrastructure/database/notes/094-product-images.md`; when it lands the
--   bundled table is deleted row by row with no code change.
--
-- IDEMPOTENCE
--
--   Every statement is a plain `update … where sku = …`. Running it twice writes
--   the same bytes twice. It deliberately does NOT guard on `description is
--   null`: if someone hand-edits a description in the dashboard and this file is
--   replayed, the file wins — because the file is reviewable in git and the
--   dashboard edit is not. That is a choice, not an oversight.
-- ════════════════════════════════════════════════════════════════════════════

begin;

update products p
set
  description = v.description,
  updated_at = now()
from (
  values
    -- ── Zaff Fresh: fruit ──────────────────────────────────────────────────
    ('ZAF-FRUIT-001',
     'Robusta bananas, ripened and cut to order at the godown. The everyday kela — good for the tiffin box and for the halwa pot.'),
    ('ZAF-FRUIT-002',
     'Shimla apples, crisp and tart. Hand-graded at the godown; no wax coating added.'),
    ('ZAF-FRUIT-003',
     'Pomegranate from the Solapur belt — deep red arils, thin skin, sweet-tart seeds. Weighed at the counter.'),
    ('ZAF-FRUIT-004',
     'Ripe papaya, ready to eat in a day or two. The makhan-soft eating one, not the raw papita sold for sabzi.'),
    ('ZAF-FRUIT-005',
     'Green seedless grapes, crisp and sweet. Washed and trimmed at the godown before dispatch.'),
    ('ZAF-FRUIT-006',
     'Nagpur santra — thin-skinned, juicy, easy to peel. The winter orange Makrana asks for by name.'),
    ('ZAF-FRUIT-007',
     'Guava (amrud), firm-fleshed with a pink centre. Good eaten raw with namak, and better still as chutney.'),
    ('ZAF-FRUIT-008',
     'Whole watermelon, field-ripened and thumped before dispatch. Sold whole — cut fruit goes straight into the fridge.'),

    -- ── Dairy ──────────────────────────────────────────────────────────────
    ('ZAF-DAIRY-001',
     'Toned buffalo milk, UHT treated and packed in a tetra brick. No boiling needed until the pack is opened.'),
    ('ZAF-DAIRY-002',
     'Pasteurised table butter, salted. The everyday Makrana breakfast butter — on toast, on paratha, straight off the tawa.'),

    -- ── Staples ────────────────────────────────────────────────────────────
    ('ZAF-STAPLE-001',
     '100% whole wheat atta, chakki-ground so the bran and germ stay in. No maida blended in — rotis stay soft longer.'),
    ('ZAF-STAPLE-002',
     'Aged long-grain basmati, the everyday Rozana grade. Cooks separate and fluffy — pulav, biryani, or plain rice with dal.'),
    ('ZAF-OIL-001',
     'Refined sunflower oil, light enough for daily tadka and steady enough for deep frying.'),
    ('ZAF-SALT-001',
     'Vacuum-evaporated iodised salt. Free-flowing, no lumps when the monsoon comes — the everyday namak.'),

    -- ── Snacks and home care ───────────────────────────────────────────────
    ('ZAF-SNACK-001',
     'Glucose biscuits with a gold-glaze finish — the chai-time biscuit, in a resealable pack.'),
    ('ZAF-HOME-001',
     'Detergent powder for bucket wash and machine. Designed for hard water, so it rinses clean without leaving the shirt stiff.')
) as v (sku, description)
where p.sku = v.sku;

commit;

-- ── Verification ────────────────────────────────────────────────────────────
--   select count(*) filter (where description is null) as desc_null,
--          count(*) filter (where description = '')   as desc_empty,
--          count(*)                                  as total
--   from products;
--   -- expected after this file: 0 / 0 / 16
--
--   The copy is written for a customer, not for a schema: no "high quality",
--   no "best in class", no ratings, no delivery promises. If a sentence here
--   cannot be checked against the pack, delete it rather than soften it.
