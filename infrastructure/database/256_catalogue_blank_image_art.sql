-- 256 — give the ten blank rows their own unbranded art
--
-- 255 left ten SKUs with `image_url = null` and `art_source = 'none'`, so the
-- app drew a category glyph for them. None of them has an exact-pack licensed
-- photograph, and borrowing another shop's or another brand's photo would put
-- a wrong pack on the card. Instead each now has clean own unbranded art in the
-- bundle (`apps/mobile/assets/catalogue`, recorded in `CREDITS.json`, wired in
-- `packArt.ts` / `packArtIndex.ts`):
--
--   GRO-CARE-002   Dettol Original Soap 125 g       dettol-original-soap-125g.webp
--   ZAF-BREAD-001  Makrana Bakery Milk Bread 400 g  makrana-bakery-milk-bread-400g.webp
--   RSH-SAUF-010   Mouth Freshener — Saunf          resha-saunf-pack.webp
--   RSH-BURQA-001  Black Embroidered Burqa          resha-black-embroidered-burqa.webp
--   RSH-ABAYA-001  Emerald Abaya                    resha-emerald-abaya.webp
--   RSH-NAQAB-001  Silk Naqab                       resha-silk-naqab.webp
--   RSH-ETHNIC-001 Festive Ethnic Suit              resha-festive-ethnic-suit.webp
--   RSH-NOOR-001   ReSha NOOR Daily Radiance Cream  resha-noor-cream-30g.webp
--   RSH-SOAP-001   Handmade Soap — Rice Water & Sandal          resha-handmade-soap-single.webp
--   RSH-SOAP-004   Handmade Soap — Rice Water & Sandal (4 Pack) resha-handmade-soap-4-pack.webp
--
-- `image_url` stays null on purpose: `image_url` wins over bundled art in
-- `thumbPlan()`. `art_source = 'cutout'` says the picture comes from the
-- bundle, the same marker 255 uses for the other bundled rows.
--
-- These are illustrations of the product, not photographs of the actual
-- stock. When the founder, ReSha or Makrana Bakery supplies a real photo, the
-- file in `assets/catalogue` is swapped and the CREDITS entry becomes the
-- source record; the SQL here does not change.
--
-- SAFE TO RE-RUN: guarded on the current state.
--
-- ROLLBACK
--   update public.catalogue_master
--      set art_source = 'none'
--    where sku in (
--      'GRO-CARE-002', 'ZAF-BREAD-001', 'RSH-SAUF-010', 'RSH-BURQA-001',
--      'RSH-ABAYA-001', 'RSH-NAQAB-001', 'RSH-ETHNIC-001', 'RSH-NOOR-001',
--      'RSH-SOAP-001', 'RSH-SOAP-004'
--    );

set timezone = 'UTC';

update public.catalogue_master m
set art_source = 'cutout',
    updated_at = now()
where m.sku in (
    'GRO-CARE-002', 'ZAF-BREAD-001', 'RSH-SAUF-010', 'RSH-BURQA-001',
    'RSH-ABAYA-001', 'RSH-NAQAB-001', 'RSH-ETHNIC-001', 'RSH-NOOR-001',
    'RSH-SOAP-001', 'RSH-SOAP-004'
  )
  and m.image_url is null
  and m.art_source is distinct from 'cutout';
