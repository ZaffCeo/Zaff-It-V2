-- ============================================================================
-- store_product_photo.sql — a product photo may only be a photo that is ours
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- `097_product_photo_attachment.sql` is the first place a media asset becomes a
-- *public surface*: attach a photo to a store product and it renders on the home
-- grid, in search, on the detail page. The failure that matters is not "the photo
-- did not save" — it is "merchant B's photo, or a quarantined file, or a private
-- KYC document, ended up on a product card". None of those three look broken. The
-- page renders perfectly.
--
-- The rules exist in two layers (RPC for the app, trigger for the law). A suite
-- that only tested the RPC would leave the trigger's job unproven, and a merchant
-- can absolutely UPDATE `store_products` by hand — the RLS lets an owner update
-- their own row. So every claim below is tested through the path an attacker
-- would actually take.
--
-- WHAT IS PROVEN (all inside BEGIN … ROLLBACK, zero residue)
-- ---------------------------------------------------------
--   P1  owner attaches their own ready public product photo          -> set
--   P2  the view exposes it to anon (public surface)                 -> 1
--   P3  merchant B cannot attach A's asset via the RPC               -> raises 42501
--   P4  merchant B cannot attach A's asset by direct UPDATE (trigger) -> raises 42501
--   P5  a quarantined asset is refused                               -> raises 22023
--   P6  a `shop_logo` asset is refused on a product                  -> raises 22023
--   P7  a private-registry asset is refused                          -> raises 22023
--   P8  an asset uploaded for a DIFFERENT product is refused         -> raises 22023
--   P9  an asset whose owner was erased is refused                   -> raises 22023
--   P10 detaching clears the column and hides the row from the view   -> 0
--   P11 a purged asset disappears from the view (degrades, no 404)    -> 0
--   P12 anon cannot execute the attach RPC (grant, not policy)        -> denied
--   P13 a store product that does not exist says so                   -> raises P0002
--   P14 attaching the same asset twice is idempotent, one audit row   -> 1
--   P15 the audit log records attach and detach                       -> 2
--
-- HOW IT RUNS
-- -----------
-- Same impersonation model as `media_registry_rls.sql`: real roles, real
-- `request.jwt.claims`, service_role only where the gateway legitimately is.
--
--   psql "$DATABASE_URL" -f infrastructure/tests/store_product_photo.sql
--
-- SAFETY: everything is rolled back. Four throwaway identities, one zone, two
-- merchants, two stores, two catalogue products and six media assets vanish at
-- ROLLBACK.
-- ============================================================================

begin;

do $$
declare
  v_merch_a constant uuid := 'f2000000-0000-4000-8000-0000000002a1';
  v_merch_b constant uuid := 'f2000000-0000-4000-8000-0000000002b2';
  v_admin   constant uuid := 'f2000000-0000-4000-8000-0000000002c3';
  v_erased  constant uuid := 'f2000000-0000-4000-8000-0000000002d4';

  v_zone       uuid;
  v_cat        uuid;
  v_m_a        uuid;
  v_m_b        uuid;
  v_store_a    uuid;
  v_store_b    uuid;
  v_product_1  uuid;
  v_product_2  uuid;
  v_sp_a1      uuid;
  v_sp_a2      uuid;
  v_sp_b1      uuid;

  v_photo_ok      uuid;  -- A's ready, public, product_image
  v_photo_quarant uuid;  -- A's, still quarantined
  v_photo_logo    uuid;  -- A's, shop_logo purpose
  v_photo_private uuid;  -- A's, private namespace
  v_photo_other   uuid;  -- A's, uploaded for product_2
  v_photo_erased  uuid;  -- A's, owner wiped

  v_n integer;
  v_asset uuid;
  v_owner uuid;

  /* Valid 64-char lowercase hex. */
  c_hash constant text := 'a3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
begin
  -- ═════════════════════════════════════════════════════════════════════════
  -- 0. Identities and catalogue (service_role: setup only)
  -- ═════════════════════════════════════════════════════════════════════════
  insert into auth.users (id, email, phone, created_at, updated_at)
  values
    (v_merch_a, 'ztest-photo-a@invalid.test', '9300000001', now(), now()),
    (v_merch_b, 'ztest-photo-b@invalid.test', '9300000002', now(), now()),
    (v_admin,   'ztest-photo-x@invalid.test', '9300000003', now(), now()),
    (v_erased,  'ztest-photo-e@invalid.test', '9300000004', now(), now())
  on conflict (id) do nothing;

  execute 'set local role service_role';

  select id into v_zone from public.service_zones order by id limit 1;
  if v_zone is null then
    raise exception 'need at least one service zone to run this test';
  end if;

  select id into v_cat from public.categories order by id limit 1;
  if v_cat is null then
    raise exception 'need at least one category to run this test';
  end if;

  insert into public.products (category_id, sku, name, slug, unit_label, gst_bps)
  values (v_cat, 'ZTEST-PHOTO-1', 'Ztest Photo Product 1', 'ztest-photo-product-1', '500 ml', 0)
  returning id into v_product_1;

  insert into public.products (category_id, sku, name, slug, unit_label, gst_bps)
  values (v_cat, 'ZTEST-PHOTO-2', 'Ztest Photo Product 2', 'ztest-photo-product-2', '1 kg', 0)
  returning id into v_product_2;

  insert into public.merchants (owner_user_id, business_name, phone, kyc_status)
  values (v_merch_a, 'Ztest Photo Merchant A', '9310000001', 'verified')
  returning id into v_m_a;

  insert into public.merchants (owner_user_id, business_name, phone, kyc_status)
  values (v_merch_b, 'Ztest Photo Merchant B', '9310000002', 'verified')
  returning id into v_m_b;

  insert into public.stores (
    merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
  values (v_m_a, v_zone, 'Ztest Photo Store A', 'ztest-photo-store-a', 'a lane', '341505',
    27.1, 74.7, '9320000001')
  returning id into v_store_a;

  insert into public.stores (
    merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
  values (v_m_b, v_zone, 'Ztest Photo Store B', 'ztest-photo-store-b', 'b lane', '341505',
    27.1, 74.7, '9320000002')
  returning id into v_store_b;

  insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise)
  values (v_store_a, v_product_1, 10000, 9000) returning id into v_sp_a1;
  insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise)
  values (v_store_a, v_product_2, 20000, 18000) returning id into v_sp_a2;
  insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise)
  values (v_store_b, v_product_1, 10000, 9500) returning id into v_sp_b1;

  -- ── the six assets ───────────────────────────────────────────────────────
  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_merch_a, 'product_image', 'catalog', 'public', 'r2',
    'ztest', 'ztest/photo-ok.jpg', c_hash, 'image/jpeg', 250000, 'ready')
  returning id into v_photo_ok;

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_merch_a, 'product_image', 'catalog', 'public', 'r2',
    'ztest', 'ztest/photo-quarantined.jpg', repeat('1', 64), 'image/jpeg', 250000, 'quarantined')
  returning id into v_photo_quarant;

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_merch_a, 'shop_logo', 'shop', 'public', 'r2',
    'ztest', 'ztest/logo.json', repeat('2', 64), 'image/jpeg', 20000, 'ready')
  returning id into v_photo_logo;

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_merch_a, 'merchant_kyc', 'user', 'private', 'supabase_private',
    'ztest', 'ztest/kyc-a.jpg', repeat('3', 64), 'image/jpeg', 100000, 'ready')
  returning id into v_photo_private;

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status,
    entity_type, entity_id)
  values (v_merch_a, 'product_image', 'catalog', 'public', 'r2',
    'ztest', 'ztest/photo-other.jpg', repeat('4', 64), 'image/jpeg', 250000, 'ready',
    'product', v_product_2)
  returning id into v_photo_other;

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_erased, 'product_image', 'catalog', 'public', 'r2',
    'ztest', 'ztest/photo-erased.jpg', repeat('5', 64), 'image/jpeg', 250000, 'ready')
  returning id into v_photo_erased;

  /*
   * Simulate an erasure that already happened: 095's `media_request_owner_erasure`
   * nulls the owner and stamps the time. Doing it by hand keeps this suite from
   * depending on that trigger's shape.
   */
  update public.media_assets
     set owner_user_id = null, owner_erased_at = now()
   where id = v_photo_erased;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 1. The owner may attach their own photo
  -- ═════════════════════════════════════════════════════════════════════════
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_merch_a, 'role', 'authenticated')::text, true);

  v_asset := public.attach_store_product_photo(v_sp_a1, v_photo_ok);
  if v_asset is distinct from v_photo_ok then
    raise exception 'P1 FAILED: attach returned % instead of the asset', v_asset;
  end if;

  select primary_image_asset_id into v_owner from public.store_products where id = v_sp_a1;
  if v_owner is distinct from v_photo_ok then
    raise exception 'P1 FAILED: column was not set (got %)', v_owner;
  end if;

  -- ── P2: the public surface sees it ───────────────────────────────────────
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);

  select count(*) into v_n from public.store_product_photos where store_product_id = v_sp_a1;
  if v_n <> 1 then
    raise exception 'P2 FAILED: anon saw % rows in store_product_photos, expected 1', v_n;
  end if;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 2. Merchant B may not use A's asset, by either path
  -- ═════════════════════════════════════════════════════════════════════════
  /*
   * Impersonation rule (learned the hard way in media_registry_rls.sql): switch
   * ROLE once, then re-set `request.jwt.claims` before every assertion. `SET LOCAL
   * ROLE` re-issued for the role you already are drops the enclosing LOCAL
   * settings, leaving auth.uid() on the previous identity.
   */
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_merch_b, 'role', 'authenticated')::text, true);

  begin
    perform public.attach_store_product_photo(v_sp_b1, v_photo_ok);
    raise exception 'P3 FAILED: merchant B attached A''s asset via the RPC';
  exception when insufficient_privilege then
    null; -- expected: NOT_STORE_OWNER
  end;

  -- ── P4: the same attempt by hand — the trigger must also refuse ───────────
  begin
    update public.store_products set primary_image_asset_id = v_photo_ok where id = v_sp_b1;
    raise exception 'P4 FAILED: merchant B attached A''s asset by direct UPDATE';
  exception when insufficient_privilege then
    null; -- expected: ASSET_NOT_STORE_OWNERS from the guard
  end;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 3. Facts about the asset — every one of them is a refusal
  -- ═════════════════════════════════════════════════════════════════════════
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_merch_a, 'role', 'authenticated')::text, true);

  /*
   * ── P4b: the trigger is the law, not a favour to the RPC ────────────────
   *
   * The RPC checks *who is asking* and then lets the trigger judge the asset —
   * one place for the asset rules instead of two that can drift. That split is
   * only safe if the trigger really fires for paths the RPC never sees, so this
   * asserts it twice: as the owner by direct UPDATE, and as service_role, which
   * bypasses RLS entirely. If the guard ever becomes "the RPC checks it", this
   * is the assertion that goes red.
   */
  begin
    update public.store_products set primary_image_asset_id = v_photo_quarant
     where id = v_sp_a1;
    raise exception 'P4b FAILED: owner attached a quarantined asset by direct UPDATE';
  exception when invalid_parameter_value then
    null; -- expected: ASSET_NOT_READY
  end;

  execute 'set local role service_role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin
    update public.store_products set primary_image_asset_id = v_photo_quarant
     where id = v_sp_a1;
    raise exception 'P4c FAILED: service_role attached a quarantined asset';
  exception when invalid_parameter_value then
    null; -- expected: ASSET_NOT_READY, guard does not care who you are
  end;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_merch_a, 'role', 'authenticated')::text, true);

  begin
    perform public.attach_store_product_photo(v_sp_a1, v_photo_quarant);
    raise exception 'P5 FAILED: a quarantined asset was attached';
  exception when invalid_parameter_value then
    null; -- expected: ASSET_NOT_READY
  end;

  begin
    perform public.attach_store_product_photo(v_sp_a1, v_photo_logo);
    raise exception 'P6 FAILED: a shop_logo asset was attached to a product';
  exception when invalid_parameter_value then
    null; -- expected: ASSET_PURPOSE_MISMATCH
  end;

  begin
    perform public.attach_store_product_photo(v_sp_a1, v_photo_private);
    raise exception 'P7 FAILED: a private KYC asset was attached to a product';
  exception when invalid_parameter_value then
    null; -- expected: ASSET_NOT_PUBLIC
  end;

  begin
    perform public.attach_store_product_photo(v_sp_a1, v_photo_other);
    raise exception 'P8 FAILED: a photo uploaded for another product was attached';
  exception when invalid_parameter_value then
    null; -- expected: ASSET_ENTITY_MISMATCH
  end;

  begin
    perform public.attach_store_product_photo(v_sp_a1, v_photo_erased);
    raise exception 'P9 FAILED: an asset whose owner was erased was attached';
  exception when invalid_parameter_value then
    null; -- expected: ASSET_OWNER_ERASED
  end;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 4. Idempotency
  -- ═════════════════════════════════════════════════════════════════════════
  /*
   * The app retries a confirm when a response is lost. A retry that already
   * succeeded must be a no-op, not a second audit row — an audit trail where one
   * attach looks like three hides the one that actually mattered.
   */
  perform public.attach_store_product_photo(v_sp_a1, v_photo_ok);

  execute 'set local role service_role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  select count(*) into v_n
    from public.media_access_logs
   where asset_id = v_photo_ok and action = 'attach';
  if v_n <> 1 then
    raise exception 'P14 FAILED: % attach rows for one asset, expected 1', v_n;
  end if;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 5. Detach, and the degradation path
  -- ═════════════════════════════════════════════════════════════════════════
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_merch_a, 'role', 'authenticated')::text, true);

  perform public.detach_store_product_photo(v_sp_a1);

  select primary_image_asset_id into v_owner from public.store_products where id = v_sp_a1;
  if v_owner is not null then
    raise exception 'P10 FAILED: detach left the column as %', v_owner;
  end if;

  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into v_n from public.store_product_photos where store_product_id = v_sp_a1;
  if v_n <> 0 then
    raise exception 'P10 FAILED: the view still shows % row(s) after detach', v_n;
  end if;

  /*
   * P11: the whole point of storing an id instead of a URL.
   *
   * Attach a photo to the second row, then purge the asset. A URL column would
   * keep serving a 404 from the CDN — a broken tile with no query able to find it.
   * The view filters on `status = 'ready'`, so the row simply stops existing and
   * the card falls back to bundled pack art.
   */
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_merch_a, 'role', 'authenticated')::text, true);
  perform public.attach_store_product_photo(v_sp_a2, v_photo_ok);

  select count(*) into v_n from public.store_product_photos where store_product_id = v_sp_a2;
  if v_n <> 1 then
    raise exception 'P11 FAILED: attached photo is not visible before the purge (%)', v_n;
  end if;

  execute 'set local role service_role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform public.media_mark_purged(v_photo_ok, 'ztest');

  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into v_n from public.store_product_photos where store_product_id = v_sp_a2;
  if v_n <> 0 then
    raise exception 'P11 FAILED: a purged asset still appears in the view (%)', v_n;
  end if;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 6. Grants, and the missing-row case
  -- ═════════════════════════════════════════════════════════════════════════
  -- P12: anon has no EXECUTE. This is a grant, not a policy — RLS cannot help.
  begin
    perform public.attach_store_product_photo(v_sp_a1, v_photo_other);
    raise exception 'P12 FAILED: anon executed the attach RPC';
  exception when insufficient_privilege then
    null; -- expected
  end;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_merch_a, 'role', 'authenticated')::text, true);

  -- P13: a store product that does not exist must say so, not attach nothing.
  begin
    perform public.attach_store_product_photo(gen_random_uuid(), v_photo_ok);
    raise exception 'P13 FAILED: attaching to a missing store product was allowed';
  exception when no_data_found then
    null; -- expected: STORE_PRODUCT_NOT_FOUND (P0002)
  end;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 7. The audit trail has both verbs
  -- ═════════════════════════════════════════════════════════════════════════
  select count(*) into v_n
    from public.media_access_logs
   where asset_id = v_photo_ok and action = 'detach';
  if v_n <> 1 then
    raise exception 'P15 FAILED: % detach rows, expected 1', v_n;
  end if;

  raise notice 'store_product_photo: ALL CHECKS PASSED';
end $$;

/*
 * Return to the connection's own role before leaving. The DO block ends
 * impersonating a merchant, and a future edit that adds DDL after this point
 * would fail with "must be owner of table" — the exact way media_registry_rls
 * first shipped red while every assertion inside it had passed.
 */
reset role;

rollback;
