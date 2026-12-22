-- ============================================================================
-- catalogue_barcode_proposals.sql — the phone proposes, ops applies
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- `197_catalogue_barcode_proposals.sql` is the answer to "the merchant is holding
-- the packet, why can't the app teach the catalogue?" — and the reason it is a
-- queue rather than a write. Three failures matter:
--
--   1. **The wrong door.** If a phone can attach a barcode to `catalogue_master`,
--      one compromised device mislabels a product for every customer in the zone.
--      The only writer must be the queue's `apply_*`, and that must go through
--      `attach_master_barcode()` (196) so the four refusals still apply.
--   2. **A queue of shops instead of packets.** Ten shops scanning the same atta is
--      one row to review. If the second proposal inserts, the queue is noise and
--      ops stops reading it.
--   3. **A proposal nobody can refuse.** A rejection without a reason is a packet
--      somebody proposes again next week.
--
-- WHAT IS PROVEN (all inside BEGIN … ROLLBACK, zero residue)
-- ----------------------------------------------------------
--   Q1  a bad check digit is refused                                    -> 22023
--   Q2  a merchant's confirmed scan becomes one pending proposal         -> proposed
--   Q3  the same packet scanned again joins it, not a second row         -> already_proposed
--   Q4  a packet we already stock is an answer, not a proposal           -> already_in_catalogue + sku
--   Q5  a merchant cannot propose for another shop                       -> 42501
--   Q6  a proposal is visible to its own shop and to admins, not others  -> 1 / 0
--   Q7  applying attaches the packet through 196 and marks it accepted   -> packet / accepted
--   Q8  applying twice is refused                                        -> 22023
--   Q9  a rejection without a reason is refused, with one it lands       -> 22023 / rejected
--   Q10 the phone cannot write the table or call the ops RPCs            -> grants
--
-- HOW IT RUNS
--   psql "$DATABASE_URL" -f infrastructure/tests/catalogue_barcode_proposals.sql
--
-- SAFETY: everything is rolled back. Two throwaway auth users, two shops and three
-- catalogue rows vanish at ROLLBACK.
-- ============================================================================

begin;

do $$
declare
  v_merchant_a uuid := gen_random_uuid();
  v_merchant_b uuid := gen_random_uuid();
  v_store_a    uuid := gen_random_uuid();
  v_store_b    uuid := gen_random_uuid();
  v_user_a     uuid := gen_random_uuid();
  v_user_b     uuid := gen_random_uuid();
  v_zone       uuid;
  -- invented, check-digit-valid, claimed by nothing
  v_packet     constant text := '8909999000010';
  v_packet_two constant text := '8909999000027';
  v_packet_bad constant text := '8909999000011';
  v_existing   constant text := '8909999000034';
  v_proposal   uuid;
  v_state      text;
  v_sku        text;
  v_n          int;
  v_err        text;
begin
  insert into auth.users (id, email, phone, created_at, updated_at)
  values (v_user_a, 'proposals-a@example.in', '+919999910001', now(), now()),
         (v_user_b, 'proposals-b@example.in', '+919999910002', now(), now());

  select id into v_zone from public.service_zones order by id limit 1;
  if v_zone is null then
    raise exception 'need at least one service zone to run this test';
  end if;

  insert into public.merchants (id, owner_user_id, business_name, phone, kyc_status)
  values (v_merchant_a, v_user_a, 'Proposal Test A', '9200000201', 'verified'),
         (v_merchant_b, v_user_b, 'Proposal Test B', '9200000202', 'verified');

  insert into public.stores (id, merchant_id, service_zone_id, name, slug,
                             address_line1, pincode, lat, lng, phone)
  values (v_store_a, v_merchant_a, v_zone, 'Proposal Shop A', 'proposal-shop-a-test',
          'test lane', '341505', 27.01, 74.72, '9300000201'),
         (v_store_b, v_merchant_b, v_zone, 'Proposal Shop B', 'proposal-shop-b-test',
          'test lane', '341505', 27.02, 74.73, '9300000202');

  -- One row that already knows a packet, and one for the queue to fill later.
  insert into public.catalogue_master
    (sku, name, category_slug, unit_label, mrp_paise, selling_price_paise, barcode, barcode_source)
  values ('TEST-PROP-KNOWN', 'Known Packet', 'snacks-drinks', '1 unit', 2000, 1800,
          public.gtin14(v_existing), 'packet'),
         ('TEST-PROP-TARGET', 'Target Row', 'snacks-drinks', '1 unit', 2000, 1800, null, null);

  -- Q1 · a bad check digit is not a packet ------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a)::text, true);
  begin
    perform public.propose_catalogue_barcode(v_packet_bad);
    raise exception 'Q1 FAILED: an invalid GTIN was proposed';
  exception when invalid_parameter_value then
    null;  -- 22023
  end;
  raise notice 'Q1 ok: a bad check digit is refused';

  -- Q2 · a confirmed scan becomes one pending proposal ------------------------
  select p.state, p.proposal_id into v_state, v_proposal
    from public.propose_catalogue_barcode(
      v_packet, 'Sting Energy', 'Sting', '250 ml', 'openfoodfacts', 'aisle 3') p;
  if v_state <> 'proposed' then
    raise exception 'Q2 FAILED: a valid packet came back as %', v_state;
  end if;
  select count(*) into v_n from public.catalogue_barcode_proposals where barcode = public.gtin14(v_packet);
  if v_n <> 1 then
    raise exception 'Q2 FAILED: % proposal rows for one packet', v_n;
  end if;
  raise notice 'Q2 ok: the scan is queued with the evidence that produced it';

  -- Q3 · the same packet from another shop joins the row ----------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_b)::text, true);
  select p.state into v_state from public.propose_catalogue_barcode(v_packet, 'Sting', 'Sting', '250 ml', 'openfoodfacts') p;
  if v_state <> 'already_proposed' then
    raise exception 'Q3 FAILED: a second shop got % instead of already_proposed', v_state;
  end if;
  select count(*) into v_n from public.catalogue_barcode_proposals where barcode = public.gtin14(v_packet);
  if v_n <> 1 then
    raise exception 'Q3 FAILED: the queue grew to % rows for one packet', v_n;
  end if;
  raise notice 'Q3 ok: two shops, one packet, one row to review';

  -- Q4 · a packet we already stock is an answer ------------------------------
  select p.state, p.master_sku into v_state, v_sku
    from public.propose_catalogue_barcode(v_existing) p;
  if v_state <> 'already_in_catalogue' or v_sku <> 'TEST-PROP-KNOWN' then
    raise exception 'Q4 FAILED: a known packet came back as % / %', v_state, v_sku;
  end if;
  raise notice 'Q4 ok: a known packet answers with its SKU';

  -- Q5 · nobody proposes for somebody else's shop ----------------------------
  begin
    perform public.propose_catalogue_barcode(v_packet_two, null, null, null, 'manual', null, v_store_a);
    raise exception 'Q5 FAILED: merchant B proposed for merchant A''s shop';
  exception when insufficient_privilege then
    null;  -- 42501
  end;
  raise notice 'Q5 ok: a shop can only propose for itself';

  -- Q6 · the queue is per-shop until an admin looks --------------------------
  execute 'set local role authenticated';
  select count(*) into v_n from public.catalogue_barcode_proposals;
  if v_n <> 0 then
    raise exception 'Q6 FAILED: merchant B sees % of merchant A''s proposal(s)', v_n;
  end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a)::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.catalogue_barcode_proposals;
  if v_n <> 1 then
    raise exception 'Q6 FAILED: merchant A sees % of their own proposal(s), expected 1', v_n;
  end if;
  reset role;
  raise notice 'Q6 ok: a proposal belongs to the shop that saw the packet';

  -- Q7 · applying attaches through 196 and marks it accepted -----------------
  perform set_config('request.jwt.claims', '{}', true);
  select a.master_sku into v_sku
    from public.apply_catalogue_barcode_proposal(v_proposal, 'TEST-PROP-TARGET') a;
  if v_sku <> 'TEST-PROP-TARGET' then
    raise exception 'Q7 FAILED: apply returned %', coalesce(v_sku, '(null)');
  end if;
  select m.barcode, m.barcode_source into v_state, v_err
    from public.catalogue_master m where m.sku = 'TEST-PROP-TARGET';
  if v_state <> public.gtin14(v_packet) or v_err <> 'packet' then
    raise exception 'Q7 FAILED: the packet did not land (% / %)', v_state, v_err;
  end if;
  select p.status into v_state from public.catalogue_barcode_proposals p where p.id = v_proposal;
  if v_state <> 'accepted' then
    raise exception 'Q7 FAILED: the proposal is % after applying', v_state;
  end if;
  raise notice 'Q7 ok: acceptance means the catalogue actually changed';

  -- Q8 · applying twice is refused ------------------------------------------
  begin
    perform public.apply_catalogue_barcode_proposal(v_proposal, 'TEST-PROP-TARGET');
    raise exception 'Q8 FAILED: a proposal was applied twice';
  exception when invalid_parameter_value then
    null;  -- 22023
  end;
  raise notice 'Q8 ok: an accepted proposal cannot be applied again';

  -- Q9 · a rejection must say why -------------------------------------------
  -- Back to the merchant: Q7 cleared the claims so the ops function ran as itself.
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a)::text, true);
  select p.proposal_id into v_proposal
    from public.propose_catalogue_barcode(v_packet_two, 'Other Packet', null, '1 unit', 'manual') p;
  begin
    perform public.reject_catalogue_barcode_proposal(v_proposal, '   ');
    raise exception 'Q9 FAILED: a rejection with no reason was accepted';
  exception when invalid_parameter_value then
    null;  -- 22023
  end;
  select r.state into v_state from public.reject_catalogue_barcode_proposal(v_proposal, 'wrong pack size') r;
  if v_state <> 'rejected' then
    raise exception 'Q9 FAILED: a reasoned rejection came back as %', v_state;
  end if;
  raise notice 'Q9 ok: a rejection carries its reason';

  -- Q10 · the phone proposes, it does not write -----------------------------
  begin
    execute 'set local role authenticated';
    insert into public.catalogue_barcode_proposals (barcode, proposed_by)
    values (public.gtin14('8909999000041'), v_user_a);
    raise exception 'Q10 FAILED: an authenticated client inserted into the queue directly';
  exception when insufficient_privilege then
    null;  -- no insert policy and no table grant
  end;
  reset role;

  if has_function_privilege('authenticated', 'public.apply_catalogue_barcode_proposal(uuid,text)', 'execute')
     or has_function_privilege('anon', 'public.apply_catalogue_barcode_proposal(uuid,text)', 'execute') then
    raise exception 'Q10 FAILED: a client can apply a proposal';
  end if;
  if has_function_privilege('anon', 'public.propose_catalogue_barcode(text,text,text,text,text,text,uuid)', 'execute') then
    raise exception 'Q10 FAILED: anon can propose';
  end if;
  if not has_function_privilege('authenticated', 'public.propose_catalogue_barcode(text,text,text,text,text,text,uuid)', 'execute') then
    raise exception 'Q10 FAILED: a signed-in merchant cannot propose — the scan screen would fail';
  end if;
  raise notice 'Q10 ok: propose to authenticated, apply to service_role, no direct writes';

  raise notice 'catalogue_barcode_proposals: all checks passed';
end $$;

rollback;

select 'catalogue_barcode_proposals: all checks completed' as result;
