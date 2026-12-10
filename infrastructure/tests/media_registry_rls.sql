-- ============================================================================
-- media_registry_rls.sql — ZISE media registry isolation & retention test
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- `095_zise_media_registry.sql` is the first table in this schema that holds
-- other people's files: a customer's support photo, a rider's KYC, a merchant's
-- product shot. The failure that matters is not "the feature is broken" — it is
-- "customer A can read customer B's KYC", and that failure is silent. A policy
-- that is correct in isolation can still leak through the helper it calls, so
-- the only honest proof is to impersonate the attacker and try.
--
-- Everything below is a claim about what must be *impossible*.
--
-- WHAT IS PROVEN (all inside BEGIN … ROLLBACK, zero residue)
-- ---------------------------------------------------------
--   P1  anon reads a public catalog asset                              -> 1
--   P2  anon reads a private KYC asset      (the leak that matters)    -> 0
--   P3  customer B reads customer A's asset                            -> 0
--   P4  customer A reads their own asset                               -> 1
--   P5  customer B inserts an asset owned by A                         -> denied
--   P6  a client inserts with status='ready' (skips quarantine)        -> denied
--   P7  customer A updates their own asset status                      -> 0 rows
--   P8  customer A DELETEs their own asset                             -> 0 rows
--   P9  merchant reads the delivery proof of THEIR order               -> 1
--   P10 an unrelated customer reads that delivery proof                -> 0
--   P11 a private namespace cannot be marked public (CHECK)            -> denied
--   P12 a public asset cannot live in supabase_private (CHECK)         -> denied
--   P13 entity_id without entity_type (CHECK)                          -> denied
--   P14 sha256_hash must be 64 lowercase hex (CHECK)                   -> denied
--   P15 expires_at is derived, not client-supplied (TRIGGER)           -> 45d
--   R1  media_mark_purged refuses while a legal hold is active         -> raises
--   R2  media_due_for_purge skips a held asset                         -> 0 of 1
--   R3  media_due_for_purge returns an unheld due asset                -> 1 of 1
--   R4  media_is_servable is false for quarantined, true for ready     -> f/t
--   R5  releasing the hold makes the asset purgeable                   -> true
--
-- HOW IT RUNS
-- -----------
-- Same impersonation model as `cross_tenant_rls.sql`: real Postgres roles and
-- real `request.jwt.claims`, so `auth.uid()` and `has_role()` see exactly what
-- they see for a signed-in user. service_role is never used to do the attacker's
-- work — it is used only where the gateway legitimately would (setup, purge).
--
--   psql "$DATABASE_URL" -f infrastructure/tests/media_registry_rls.sql
--
-- SAFETY: every write below is rolled back. Four throwaway identities are created
-- in auth.users (profiles follow from the on_auth_user_created trigger) and
-- disappear at ROLLBACK.
--
-- A NOTE ON WHAT THIS FILE DOES NOT TEST
-- --------------------------------------
-- Prescriptions. There is no prescription table in 095, on purpose, and this
-- suite will not grow one. When `prescription_*` lands it gets its own file —
-- medical isolation deserves its own named assertions, not a section in this one.
-- ============================================================================

begin;

-- Business-hours triggers are irrelevant to RLS; keep them out of the way.
alter table public.orders disable trigger trg_orders_service_hours;

do $$
declare
  -- Throwaway identities.
  v_cust_a  constant uuid := 'f1000000-0000-4000-8000-0000000001a1';
  v_cust_b  constant uuid := 'f1000000-0000-4000-8000-0000000001b2';
  v_merch   constant uuid := 'f1000000-0000-4000-8000-0000000001c3';
  v_admin   constant uuid := 'f1000000-0000-4000-8000-0000000001d4';
  -- Deleted at the end of P16. Kept separate from the identities above so the
  -- erasure test cannot change the outcome of any assertion that ran before it.
  v_leaver  constant uuid := 'f1000000-0000-4000-8000-0000000001e5';

  v_asset_public uuid;
  v_asset_kyc    uuid;
  v_asset_proof  uuid;
  v_order        uuid;
  v_zone         uuid;
  v_merchant_row uuid;
  v_store        uuid;
  v_n            integer;
  v_b            boolean;
  v_txt          text;
  v_ts           timestamptz;

  v_owner      uuid;
  v_nv         bigint;
  v_usage      record;
  v_session    public.media_upload_sessions%rowtype;
  v_assets     uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
                               gen_random_uuid(), gen_random_uuid()];
  v_due_before integer;
  v_due_after  integer;
  declare_purged boolean;

  /* A valid 64-char lowercase hex hash. */
  c_hash constant text := 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  c_hash2 constant text := 'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce';
  c_hash3 constant text := 'd38b4d0f0e2b1cba1f1f9c7b0c4b1e2d3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c';
begin
  -- ═════════════════════════════════════════════════════════════════════════
  -- 0. Identities
  -- ═════════════════════════════════════════════════════════════════════════
  insert into auth.users (id, email, phone, created_at, updated_at)
  values
    (v_cust_a, 'ztest-media-a@invalid.test', '9100000001', now(), now()),
    (v_cust_b, 'ztest-media-b@invalid.test', '9100000002', now(), now()),
    (v_merch,  'ztest-media-m@invalid.test', '9100000003', now(), now()),
    (v_admin,  'ztest-media-x@invalid.test', '9100000004', now(), now())
  on conflict (id) do nothing;

  -- Roles. `user_roles` is the single source `has_role()` reads.
  insert into public.user_roles (user_id, role) values (v_merch, 'merchant')
    on conflict (user_id, role) do nothing;
  insert into public.user_roles (user_id, role) values (v_admin, 'admin')
    on conflict (user_id, role) do nothing;

  -- ── P11/P12/P13/P14: the CHECK constraints, in one place ─────────────────
  -- Run as service_role so RLS cannot be the thing that fails the assertion.

  begin
    insert into public.media_assets (
      owner_user_id, purpose, namespace, visibility, storage_provider,
      bucket_name, object_key, sha256_hash, mime_type, byte_size)
    values (v_cust_a, 'customer_request_photo', 'user', 'public', 'r2',
      'ztest', 'ztest/p11', c_hash, 'image/webp', 100);
    raise exception 'P11 FAILED: a private namespace was allowed to be public';
  exception when check_violation then
    null; -- expected
  end;

  begin
    insert into public.media_assets (
      owner_user_id, purpose, namespace, visibility, storage_provider,
      bucket_name, object_key, sha256_hash, mime_type, byte_size)
    values (v_cust_a, 'product_image', 'catalog', 'public', 'supabase_private',
      'ztest', 'ztest/p12', c_hash2, 'image/webp', 100);
    raise exception 'P12 FAILED: a public asset was allowed in private storage';
  exception when check_violation then
    null;
  end;

  begin
    insert into public.media_assets (
      owner_user_id, purpose, namespace, visibility, storage_provider,
      bucket_name, object_key, sha256_hash, mime_type, byte_size,
      entity_id)
    values (v_cust_a, 'customer_request_photo', 'user', 'private', 'supabase_private',
      'ztest', 'ztest/p13', c_hash3, 'image/webp', 100, gen_random_uuid());
    raise exception 'P13 FAILED: entity_id without entity_type was allowed';
  exception when check_violation then
    null;
  end;

  begin
    insert into public.media_assets (
      owner_user_id, purpose, namespace, visibility, storage_provider,
      bucket_name, object_key, sha256_hash, mime_type, byte_size)
    values (v_cust_a, 'customer_request_photo', 'user', 'private', 'supabase_private',
      'ztest', 'ztest/p14', 'NOTAHASH', 'image/webp', 100);
    raise exception 'P14 FAILED: a malformed sha256 was accepted';
  exception when check_violation then
    null;
  end;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 1. Seed assets (as service_role: RLS bypassed for setup only)
  -- ═════════════════════════════════════════════════════════════════════════
  execute 'set local role service_role';

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_cust_a, 'product_image', 'catalog', 'public', 'r2',
    'ztest', 'ztest/public-1.webp', c_hash, 'image/webp', 5000, 'ready')
  returning id into v_asset_public;

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_cust_a, 'merchant_kyc', 'user', 'private', 'supabase_private',
    'ztest', 'ztest/kyc-a.pdf', c_hash2, 'application/pdf', 9000, 'ready')
  returning id into v_asset_kyc;

  -- ── P15: expires_at is derived from purpose, not from the insert ─────────
  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size,
    status, expires_at)
  values (v_cust_a, 'delivery_proof', 'user', 'private', 'supabase_private',
    'ztest', 'ztest/proof-1.webp', c_hash3, 'image/webp', 4000,
    'ready', now() + interval '500 days')   -- a client trying to make it immortal
  returning id into v_asset_proof;

  select expires_at into v_ts from public.media_assets where id = v_asset_proof;
  if v_ts is null or v_ts > now() + interval '46 days' or v_ts < now() + interval '44 days' then
    raise exception 'P15 FAILED: expires_at was not derived (got %)', v_ts;
  end if;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 2. An order with a delivery proof, for P9/P10
  -- ═════════════════════════════════════════════════════════════════════════
  select id into v_zone from public.service_zones order by id limit 1;
  if v_zone is null then
    raise exception 'need at least one service zone to run this test';
  end if;

  insert into public.merchants (owner_user_id, business_name, phone, kyc_status)
  values (v_merch, 'Ztest Media Merchant', '9200000001', 'verified')
  returning id into v_merchant_row;

  insert into public.stores (
    merchant_id, service_zone_id, name, slug, address_line1, pincode,
    lat, lng, phone)
  values (v_merchant_row, v_zone, 'Ztest Media Store', 'ztest-media-store-0001',
    'ztest lane', '341505', 27.1, 74.7, '9200000002')
  returning id into v_store;

  insert into public.orders (
    order_number, customer_id, store_id, service_zone_id, status, payment_method,
    subtotal_paise, delivery_fee_paise, total_paise,
    delivery_address_snapshot, fulfillment_type, idempotency_key, placed_at)
  values ('ZTEST-MEDIA-0001', v_cust_a, v_store, v_zone, 'delivered', 'cod',
    10000, 0, 10000, '{"line1":"ztest"}'::jsonb, 'merchant', 'ztest-media-idem-0001', now())
  returning id into v_order;

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status,
    entity_type, entity_id)
  values (v_cust_a, 'delivery_proof', 'order', 'private', 'supabase_private',
    'ztest', 'ztest/proof-order-1.webp', repeat('b', 64), 'image/webp', 3000,
    'ready', 'order', v_order)
  returning id into v_asset_proof;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 3. RLS assertions — impersonate, then try
  -- ═════════════════════════════════════════════════════════════════════════

  -- ── P1: anon reads a public catalog asset ────────────────────────────────
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);

  select count(*) into v_n from public.media_assets where id = v_asset_public;
  if v_n <> 1 then
    raise exception 'P1 FAILED: anon could not read a public catalog asset (%)', v_n;
  end if;

  -- ── P2: anon reads a private KYC asset — must be 0 ───────────────────────
  select count(*) into v_n from public.media_assets where id = v_asset_kyc;
  if v_n <> 0 then
    raise exception 'P2 FAILED: anon read a private KYC asset (%)', v_n;
  end if;

  -- ── P3: customer B reads customer A's asset — must be 0 ──────────────────
  /*
   * Impersonation rule for this file: switch the ROLE once, then re-set
   * `request.jwt.claims` before every assertion. `SET LOCAL ROLE` re-issued for
   * the role you are already in silently drops the LOCAL settings from the
   * enclosing scope, so a second `set local role authenticated` between two
   * assertions leaves `auth.uid()` pointing at the *previous* identity. That is
   * exactly how this suite first reported a false pass on P5.
   */
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust_b, 'role', 'authenticated')::text, true);

  select count(*) into v_n from public.media_assets where id = v_asset_kyc;
  if v_n <> 0 then
    raise exception 'P3 FAILED: customer B read customer A''s KYC (%)', v_n;
  end if;

  -- ── P4: customer A reads their own asset ─────────────────────────────────
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust_a, 'role', 'authenticated')::text, true);

  select count(*) into v_n from public.media_assets where id = v_asset_kyc;
  if v_n <> 1 then
    raise exception 'P4 FAILED: customer A could not read their own asset (%)', v_n;
  end if;

  -- ── P5: customer B inserts an asset owned by A — must be denied ──────────
  -- Still impersonating B from P3, but say so explicitly: a later edit that
  -- adds an assertion above must not silently change whose row this is.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust_b, 'role', 'authenticated')::text, true);
  begin
    insert into public.media_assets (
      owner_user_id, purpose, namespace, visibility, storage_provider,
      bucket_name, object_key, sha256_hash, mime_type, byte_size)
    values (v_cust_a, 'customer_request_photo', 'user', 'private', 'supabase_private',
      'ztest', 'ztest/p5.webp', repeat('c', 64), 'image/webp', 100);
    raise exception 'P5 FAILED: customer B inserted an asset owned by A';
  exception when insufficient_privilege then
    null; -- expected: RLS WITH CHECK
  end;

  -- ── P6: a client inserts with status=ready — quarantine must be forced ───
  begin
    insert into public.media_assets (
      owner_user_id, purpose, namespace, visibility, storage_provider,
      bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
    values (v_cust_b, 'customer_request_photo', 'user', 'private', 'supabase_private',
      'ztest', 'ztest/p6.webp', repeat('d', 64), 'image/webp', 100, 'ready');
    raise exception 'P6 FAILED: a client skipped quarantine';
  exception when insufficient_privilege then
    null;
  end;

  /*
   * ── P7/P8: a customer cannot update or delete an asset ───────────────────
   *
   * Two different mechanisms can refuse this, and the first version of this
   * test only knew about one:
   *
   *   (a) no UPDATE/DELETE grant on the table  -> `permission denied` (42501)
   *   (b) the grant exists but no policy allows it -> zero rows affected
   *
   * The migration deliberately chose (a) — see the revoke block in 095 — so the
   * expected outcome is the *error*, not an empty result set. Asserting only
   * "zero rows" fails loudly against the correct schema and passes against an
   * over-permissive one. Accept either refusal, but require that the row is
   * unchanged afterwards, which is the property the customer actually cares
   * about.
   */
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust_a, 'role', 'authenticated')::text, true);

  begin
    update public.media_assets set status = 'rejected' where id = v_asset_kyc;
    get diagnostics v_n = row_count;
    if v_n <> 0 then
      raise exception 'P7 FAILED: customer A updated their own asset status (%)', v_n;
    end if;
  exception when insufficient_privilege then
    null; -- (a): refused at the grant, which is the designed refusal
  end;

  begin
    delete from public.media_assets where id = v_asset_kyc;
    get diagnostics v_n = row_count;
    if v_n <> 0 then
      raise exception 'P8 FAILED: customer A deleted their own asset (%)', v_n;
    end if;
  exception when insufficient_privilege then
    null;
  end;

  -- The property behind both: the asset is still there, still owned by A.
  /*
   * `set_config('role', …)` is NOT a role switch — it sets an arbitrary GUC
   * named `role` and changes nothing about privileges. The switch is `SET LOCAL
   * ROLE`, which inside a DO block needs EXECUTE. Using the GUC form here left
   * the session as `authenticated` and made P10 fail against a correct schema,
   * because it was still running with P9's merchant claims.
   */
  execute 'set local role service_role';
  select count(*) into v_n
    from public.media_assets
   where id = v_asset_kyc and status = 'ready' and owner_user_id = v_cust_a;
  if v_n <> 1 then
    raise exception 'P7b/P8b FAILED: the refused write changed the row anyway (%)', v_n;
  end if;

  -- ── P9: the merchant reads the proof on THEIR order ──────────────────────
  /*
   * Back to `authenticated`. P7b switched to service_role to read past RLS, and
   * service_role BYPASSES RLS — so leaving it in place makes every remaining
   * "must be 0" assertion return 1 for the trivial reason that the auditor is
   * the superuser. P10 failed on exactly that while this was being written.
   */
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_merch, 'role', 'authenticated')::text, true);

  select count(*) into v_n from public.media_assets where id = v_asset_proof;
  if v_n <> 1 then
    raise exception 'P9 FAILED: the order''s merchant could not read its proof (%)', v_n;
  end if;

  -- ── P10: an unrelated customer reads that proof — must be 0 ──────────────
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust_b, 'role', 'authenticated')::text, true);

  select count(*) into v_n from public.media_assets where id = v_asset_proof;
  if v_n <> 0 then
    raise exception 'P10 FAILED: an unrelated customer read a delivery proof (%)', v_n;
  end if;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 4. Retention: holds block purge, and the sweeper agrees
  -- ═════════════════════════════════════════════════════════════════════════
  execute 'set local role service_role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  /*
   * Make the proof unambiguously due. `expires_at` is set directly here, not by
   * back-dating `created_at` and hoping the trigger fires — the trigger covers
   * `purpose` and `status` only, so a `created_at` change would leave `expires_at`
   * where it was and the "held asset is not due" assertion below would pass for
   * the wrong reason (nothing was due in the first place). That is how this
   * suite first let a hold-ignoring `media_mark_purged` mutation through.
   *
   * Writing `expires_at` by hand is legitimate *here* because this block runs as
   * service_role in a test transaction; the client-facing guarantee (P15) is that
   * an ordinary insert cannot choose it.
   */
  update public.media_assets
     set expires_at = now() - interval '1 day'
   where id = v_asset_proof;

  insert into public.media_legal_holds (asset_id, reason, held_by_user_id)
  values (v_asset_proof, 'dispute in progress', v_admin);

  -- ── R1: purge refuses while held ─────────────────────────────────────────
  /*
   * The assertion is the RETURN VALUE, not an exception. `media_mark_purged`
   * raises with sqlstate P0001, and so does `RAISE EXCEPTION` — so the obvious
   * `exception when sqlstate 'P0001' then null` shape catches the test's own
   * failure message and reports a pass. That mistake let a mutation which
   * deleted the hold check sail through this suite.
   *
   * A function that refuses must *say* it refused. Capture and assert.
   */
  declare_purged := null;
  begin
    declare_purged := public.media_mark_purged(v_asset_proof, 'retention');
  exception when sqlstate 'P0001' then
    declare_purged := false; -- raised, which is also a refusal
  end;
  if declare_purged is not false then
    raise exception 'R1 FAILED: purge succeeded under an active legal hold (returned %)', declare_purged;
  end if;

  -- And the row must still be alive, not merely reported as refused.
  select status into v_txt from public.media_assets where id = v_asset_proof;
  if v_txt = 'purged' then
    raise exception 'R1b FAILED: a held asset was purged anyway';
  end if;

  -- ── R2: the sweeper does not offer a held asset ──────────────────────────
  select count(*) into v_n
    from public.media_due_for_purge(1000) d
   where d.asset_id = v_asset_proof;
  if v_n <> 0 then
    raise exception 'R2 FAILED: a held asset was offered for purge (%)', v_n;
  end if;

  -- ── R3: release the hold and it becomes due ──────────────────────────────
  update public.media_legal_holds
     set released_at = now(), released_by_user_id = v_admin
   where asset_id = v_asset_proof and released_at is null;

  select count(*) into v_n
    from public.media_due_for_purge(1000) d
   where d.asset_id = v_asset_proof;
  if v_n <> 1 then
    raise exception 'R3 FAILED: a released, due asset was not offered for purge (%)', v_n;
  end if;

  -- ── R4: servability is honest about quarantine ───────────────────────────
  /*
   * These writes need service_role, and the previous assertion left us there —
   * but say it again. A suite whose setup depends on "the previous block happened
   * to leave the right role" is a suite that breaks the day someone reorders it,
   * and it broke exactly that way while this was being written.
   */
  execute 'set local role service_role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  if public.media_is_servable(v_asset_public) is not true then
    raise exception 'R4a FAILED: a ready asset was not servable';
  end if;

  update public.media_assets set status = 'quarantined' where id = v_asset_public;
  if public.media_is_servable(v_asset_public) is not false then
    raise exception 'R4b FAILED: a quarantined asset was reported servable';
  end if;
  update public.media_assets set status = 'ready' where id = v_asset_public;

  -- ── R5: an unheld due asset purges ───────────────────────────────────────
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  if public.media_mark_purged(v_asset_proof, 'retention test') is not true then
    raise exception 'R5 FAILED: an unheld due asset did not purge';
  end if;

  -- The hold is released, so the purge was allowed — assert the row moved too.
  select status into v_txt from public.media_assets where id = v_asset_proof;
  if v_txt <> 'purged' then
    raise exception 'R5b FAILED: purge said true but status is %', v_txt;
  end if;

  if public.media_is_servable(v_asset_proof) is not false then
    raise exception 'R5b FAILED: a purged asset was reported servable';
  end if;

  /*
   * ── P16: deleting an account ------------------------------------------------
   *
   * This is the assertion that would have caught the original design. The first
   * schema had `owner_user_id … on delete restrict`, and because a purge leaves
   * a tombstone row that still points at its owner, *any* profile that had ever
   * uploaded anything could never be deleted. Nobody would find that until the
   * first erasure request, and then it would look like a runtime bug rather than
   * a schema decision.
   *
   * Four things must be true after a profile delete: the delete succeeds, the
   * asset survives as a tombstone, it records why it has no owner, and it is due
   * for purge immediately rather than at the end of whatever TTL it had.
   */
  /*
   * The seed runs as the block owner: `auth.users` is not granted to the app
   * roles, and P16 is testing schema behaviour (FK + trigger), not who may read
   * an auth row. The role is restored to `service_role` below for the two calls
   * that are service-role-only by grant.
   */
  reset role;
  perform set_config('request.jwt.claims', '{"role":"postgres"}', true);

  insert into auth.users (id, email, phone, created_at, updated_at)
  values (v_leaver, 'ztest-media-leaver@invalid.test', '9100000005', now(), now())
  on conflict (id) do nothing;

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  -- `customer_request_photo`, not KYC: KYC deliberately has no TTL (it is
  -- retained), and this test needs an asset that was *not* already due.
  values (v_leaver, 'customer_request_photo', 'user', 'private', 'supabase_private',
    'ztest', 'ztest/p16/req', c_hash3, 'image/jpeg', 4096, 'ready')
  returning id into v_asset_public;

  /* A 45-day-ish TTL, so "due now" cannot be confused with "was already due". */
  update public.media_assets
     set created_at = now()
   where id = v_asset_public;

  select expires_at into v_ts from public.media_assets where id = v_asset_public;
  if v_ts is null or v_ts <= now() then
    raise exception 'P16a FAILED: the seeded asset was already due (expires_at %)', v_ts;
  end if;

  delete from public.profiles where id = v_leaver;

  select owner_user_id into v_owner
  from public.media_assets where id = v_asset_public;

  if v_owner is not null then
    raise exception 'P16b FAILED: the erased asset still names an owner';
  end if;

  if not exists (
    select 1 from public.media_assets
     where id = v_asset_public
       and owner_erased_at is not null
       and purge_requested_at is not null
  ) then
    raise exception 'P16c FAILED: erasure was not recorded (owner_erased_at / purge_requested_at)';
  end if;

  /* Still a tombstone, still due — and the TTL was not rewritten to fake it. */
  select expires_at into v_ts from public.media_assets where id = v_asset_public;
  if v_ts is null or v_ts <= now() then
    raise exception 'P16d FAILED: erasure shortened expires_at instead of using purge_requested_at';
  end if;

  execute 'set local role service_role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  if not exists (
    select 1 from public.media_due_for_purge(1000) d where d.asset_id = v_asset_public
  ) then
    raise exception 'P16e FAILED: an erased asset was not due for purge';
  end if;

  /* An erasure is not a licence to skip a legal hold. */
  insert into public.media_legal_holds (asset_id, reason, held_by_user_id)
  values (v_asset_public, 'police request', v_admin);

  begin
    perform public.media_mark_purged(v_asset_public, 'erasure');
    raise exception 'P16f FAILED: an erased asset was purged under an active legal hold';
  exception when sqlstate 'P0001' then
    if sqlerrm like 'P16f FAILED%' then raise; end if;
  end;

  /*
   * And the orphan guard: a null owner with no erasure record is not storable,
   * so "ownerless" can only ever mean "we erased them on purpose".
   */
  begin
    insert into public.media_assets (
      owner_user_id, purpose, namespace, visibility, storage_provider,
      bucket_name, object_key, sha256_hash, mime_type, byte_size)
    values (null, 'customer_request_photo', 'user', 'private', 'supabase_private',
      'ztest', 'ztest/p16/orphan', c_hash3, 'image/jpeg', 4096);
    raise exception 'P16g FAILED: an ownerless asset with no erasure record was stored';
  exception when check_violation then
    null; -- expected
  end;

  /*
   * ── P17: quota usage is not a public read ──────────────────────────────────
   *
   * `media_owner_usage` is `security definer`, so RLS does not protect it — the
   * function has to authorize for itself. Without the guard, any signed-in user
   * could pass another owner's uuid and read how much private storage they hold
   * and how many files they have, which is a small but real disclosure.
   */
  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_cust_a, 'delivery_proof', 'order', 'private', 'supabase_private',
    'ztest', 'ztest/p17/a', c_hash2, 'image/jpeg', 500, 'ready');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust_b, 'role', 'authenticated')::text, true);

  begin
    perform * from public.media_owner_usage(v_cust_a);
    raise exception 'P17 FAILED: another user read customer A''s storage usage';
  exception when insufficient_privilege then
    null; -- expected
  end;

  -- The owner still reads their own, and gets a number rather than nothing.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust_a, 'role', 'authenticated')::text, true);
  select live_bytes into v_nv from public.media_owner_usage(v_cust_a);
  if v_nv is null or v_nv <= 0 then
    raise exception 'P17b FAILED: the owner could not read their own usage (%)', v_nv;
  end if;

  -- An admin may read anyone's.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select live_bytes into v_nv from public.media_owner_usage(v_cust_a);
  if v_nv is null then
    raise exception 'P17c FAILED: an admin could not read usage';
  end if;

  /*
   * ── P18: a tombstone is not storage ────────────────────────────────────────
   *
   * `media_mark_purged` keeps the row and its byte_size for the audit trail. If
   * the usage function summed every row, it would report bytes forever for a
   * file that no longer exists — and it would do so precisely when somebody is
   * checking whether the purge worked.
   */
  execute 'set local role service_role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  insert into public.media_assets (
    owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  values (v_cust_b, 'product_image', 'catalog', 'public', 'r2',
    'ztest', 'ztest/p18/pub', c_hash3, 'image/webp', 700, 'ready')
  returning id into v_asset_public;

  select public_bytes into v_nv from public.media_owner_usage(v_cust_b);
  if v_nv <> 700 then
    raise exception 'P18a FAILED: public_bytes was % before the purge (wanted 700)', v_nv;
  end if;

  perform public.media_mark_purged(v_asset_public, 'retention test');

  select public_bytes into v_nv from public.media_owner_usage(v_cust_b);
  if v_nv <> 0 then
    raise exception 'P18b FAILED: a purged tombstone still reports % public bytes', v_nv;
  end if;

  select live_bytes into v_nv from public.media_owner_usage(v_cust_b);
  if v_nv <> 0 then
    raise exception 'P18c FAILED: a purged tombstone still reports % live bytes', v_nv;
  end if;

  -- P19: total, in-flight subset and provider split for a mixed set of assets.
  insert into public.media_assets (
    id, owner_user_id, purpose, namespace, visibility, storage_provider,
    bucket_name, object_key, sha256_hash, mime_type, byte_size, status)
  select v_assets[n], owners, 'delivery_proof', 'order', 'private', 'supabase_private',
    'ztest', 'ztest/p19/' || n, c_hash2, 'image/jpeg', bytes, state
  from (values (1, v_cust_b, 100, 'quarantined'), (2, v_cust_b, 200, 'archived'),
               (3, v_cust_b, 400, 'rejected'), (4, v_cust_b, 800, 'ready'),
               (5, v_cust_a, 1600, 'ready')) as fixtures(n, owners, bytes, state);
  select * into strict v_usage from public.media_owner_usage(v_cust_b);
  if row(v_usage.live_bytes, v_usage.live_assets, v_usage.in_flight_bytes,
         v_usage.public_bytes, v_usage.private_bytes)
     is distinct from row(1100::bigint, 3, 100::bigint, 0::bigint, 1100::bigint) then
    raise exception 'P19 FAILED: unexpected mixed asset usage: %', v_usage;
  end if;

  -- P20: a retry key is unique within an owner, and null keys are independent.
  insert into public.media_upload_sessions (asset_id, owner_user_id, idempotency_key)
  values (v_assets[1], v_cust_b, 'retry-123')
  returning * into v_session;
  if v_session.status <> 'issued'
     or v_session.expires_at - v_session.created_at <> interval '30 minutes' then
    raise exception 'P20 FAILED: a new session must be issued with a 30-minute window';
  end if;

  begin
    insert into public.media_upload_sessions (asset_id, owner_user_id, idempotency_key)
    values (v_assets[2], v_cust_b, 'retry-123');
    raise exception 'P20 FAILED: a duplicate retry key was accepted for the same owner';
  exception when unique_violation then
    null;
  end;

  insert into public.media_upload_sessions (asset_id, owner_user_id, idempotency_key)
  values (v_assets[5], v_cust_a, 'retry-123'),
         (v_assets[2], v_cust_b, null),
         (v_assets[4], v_cust_b, null);

  begin
    insert into public.media_upload_sessions (asset_id, owner_user_id)
    values (v_assets[1], v_cust_b);
    raise exception 'P20 FAILED: a second session was accepted for the same asset';
  exception when unique_violation then
    null;
  end;

  -- P21: terminal timestamps must accompany their matching session status.
  begin
    update public.media_upload_sessions set status = 'confirmed' where id = v_session.id;
    raise exception 'P21 FAILED: a session was confirmed without confirmed_at';
  exception when check_violation then
    null;
  end;

  begin
    update public.media_upload_sessions set expired_at = now() where id = v_session.id;
    raise exception 'P21 FAILED: an issued session accepted expired_at';
  exception when check_violation then
    null;
  end;

  update public.media_upload_sessions set status = 'confirmed', confirmed_at = now()
  where id = v_session.id;
  if not found then
    raise exception 'P21 FAILED: the gateway could not confirm the session';
  end if;

  -- P22: authenticated users can read their own sessions; writes stay with the gateway.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust_b, 'role', 'authenticated')::text, true);
  select count(*) into v_n from public.media_upload_sessions where asset_id = any(v_assets);
  if v_n <> 3 then
    raise exception 'P22 FAILED: customer B sees % fixture sessions instead of 3', v_n;
  end if;
  if exists (select 1 from public.media_upload_sessions where asset_id = v_assets[5])
     or has_table_privilege('public.media_upload_sessions', 'INSERT')
     or has_table_privilege('public.media_upload_sessions', 'UPDATE')
     or has_table_privilege('public.media_upload_sessions', 'DELETE') then
    raise exception 'P22 FAILED: client session access exceeds owner-only reads';
  end if;

  /*
   * The end marker must be one `run.sh` recognises ("ALL CHECKS PASSED" |
   * ": completed" | ": all checks completed"). A suite that ends with its own
   * private wording is reported FAIL no matter how green its assertions were —
   * which is exactly what happened in CI while this was written, with every
   * assertion passing and the harness reporting failure.
   */
  raise notice 'media_registry_rls: ALL CHECKS PASSED';
end $$;

/*
 * Re-enable the trigger we disabled at the top. The ROLLBACK would restore it
 * anyway, but `check-db-invariants.mjs` reads the FILE and cannot see a
 * transaction, so a suite that leaves a trigger disabled in its text trips the
 * gate — correctly, because "the rollback will fix it" stops being true the
 * moment someone adds a COMMIT. The other three suites already do this.
 */
/*
 * The ENABLE must run as the table owner. The DO block above ends impersonating
 * whatever role its last assertion used, and `ALTER TABLE … ENABLE TRIGGER` as
 * `authenticated` fails with "must be owner of table orders" — which is how this
 * first shipped, and why CI was red while every assertion inside the block had
 * passed. Reset the role before touching DDL.
 */
reset role;
alter table public.orders enable trigger trg_orders_service_hours;

rollback;
