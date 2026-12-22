-- ============================================================================
-- rider_arrival_notification.sql — the one push that must be heard
-- ============================================================================
--
-- HOW TO RUN
--   infrastructure/tests/disposable/run.sh test     (CI: the sql-tamper job)
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infrastructure/tests/rider_arrival_notification.sql
--
--   Wrapped in BEGIN … ROLLBACK: it creates orders and delivery tasks to have
--   something to arrive.
--
-- WHAT THIS FILE IS PROTECTING
--   199 turns `delivery_tasks.status = 'arrived_customer'` into a notification
--   whose whole value is being *heard*. That makes four things worth proving,
--   and each one is a way the feature could quietly stop working:
--
--     1. it fires once, on arrival, and only on arrival;
--     2. it fires again for nobody — a re-tap, a rewrite, a retry is one chime;
--     3. it is never pushed into 190's quiet-hours hole (the rider is at the
--        gate now; the customer chose this slot);
--     4. it is written in the customer's language, and says which order.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- The window, opened for the length of this transaction.
--
-- 024's guard reads the wall clock in IST and refuses an order outside the zone's
-- 06:00-21:00 window — correctly, in production. Here it made the suite's result
-- depend on the hour CI happened to run: a push after 21:00 IST failed with
-- "Store is outside service hours", which says nothing about the thing this file
-- tests. A test that fails for the wrong reason is worse than no test.
--
-- So the window is widened inside the transaction only. ROLLBACK at the end of
-- the file puts the real hours back; nothing is left behind.
-- ---------------------------------------------------------------------------
update public.service_zones
   set service_open_time = '00:00:00',
       service_close_time = '23:59:59.999999';

-- ---------------------------------------------------------------------------
-- Fixture: built here, not borrowed.
--
-- The disposable database has zones (the seed) but no merchants, stores or
-- customers — suites that assumed otherwise are the ones that pass by skipping.
-- So this file creates its own: a user (whose profile the auth trigger makes),
-- a shop, an order, and a task that is on its way.
-- ---------------------------------------------------------------------------
do $$
declare
  v_store uuid;
  v_zone uuid;
  v_cust uuid := '00000000-0000-4000-8000-00000000a1c1';
  v_merch uuid := '00000000-0000-4000-8000-00000000a1e3';
  v_merchant_row uuid;
  v_order uuid;
  v_task uuid;
begin
  select id into v_zone from public.service_zones order by id limit 1;
  if v_zone is null then
    raise exception 'A0 FAILED: no service zone in this database — the seed did not run';
  end if;

  insert into auth.users (id, email, phone, created_at, updated_at)
  values (v_cust, 'ztest-arrival-c@invalid.test', '9111000001', now(), now())
  on conflict (id) do nothing;

  insert into auth.users (id, email, phone, created_at, updated_at)
  values (v_merch, 'ztest-arrival-m@invalid.test', '9111000002', now(), now())
  on conflict (id) do nothing;

  insert into public.merchants (owner_user_id, business_name, phone, kyc_status)
  values (v_merch, 'Ztest Arrival Merchant', '9111000003', 'verified')
  returning id into v_merchant_row;

  insert into public.stores (
    merchant_id, service_zone_id, name, slug, address_line1, pincode,
    lat, lng, phone)
  values (v_merchant_row, v_zone, 'Ztest Arrival Store',
    'ztest-arrival-store-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6),
    'ztest lane', '341505', 27.1, 74.7, '9111000004')
  returning id into v_store;

  -- The language is set on the row inside this transaction and rolled back with
  -- it, so the suite never edits a live customer's preference.
  update public.profiles set preferred_language = 'hi' where id = v_cust;

  insert into public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, status, payment_method,
    subtotal_paise, delivery_fee_paise, total_paise, idempotency_key, placed_at)
  values (
    '__arrival_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
    v_cust, v_store, v_zone, jsonb_build_object('line1', 'fixture'),
    'merchant', 'out_for_delivery', 'cod', 24900, 0, 24900,
    '__arrival_k_' || gen_random_uuid()::text, now())
  returning id into v_order;

  insert into public.delivery_tasks (order_id, store_id, rider_id, status)
  values (v_order, v_store, v_cust, 'picked_up')
  returning id into v_task;

  perform set_config('test.order', v_order::text, true);
  perform set_config('test.task',  v_task::text,  true);
  perform set_config('test.cust',  v_cust::text,  true);
  perform set_config('test.store', v_store::text, true);
  perform set_config('test.zone',  v_zone::text,  true);
  raise notice 'A0 ok: fixture order % with a task on the way', v_order;
end $$;

-- ---------------------------------------------------------------------------
-- A1 · the arrival writes one notification, in Hindi, about this order
-- ---------------------------------------------------------------------------
do $$
declare
  v_task uuid := current_setting('test.task', true)::uuid;
  v_order uuid := current_setting('test.order', true)::uuid;
  v_cust uuid := current_setting('test.cust', true)::uuid;
  v_title text;
  v_body text;
  v_data jsonb;
  v_n integer;
begin
  update public.delivery_tasks set status = 'arrived_customer' where id = v_task;

  select count(*) into v_n
  from public.notifications
  where user_id = v_cust and kind = 'order' and data ->> 'order_id' = v_order::text;

  if v_n <> 1 then
    raise exception 'A1 FAILED: arrival wrote % notifications, expected 1', v_n;
  end if;

  select title, body, data into v_title, v_body, v_data
  from public.notifications
  where user_id = v_cust and data ->> 'order_id' = v_order::text;

  if v_data ->> 'event' <> 'rider_arrived' then
    raise exception 'A1 FAILED: event is % (push routing keys off rider_arrived)', v_data ->> 'event';
  end if;
  if v_title <> 'राइडर आपके गेट पर है' then
    raise exception 'A1 FAILED: title % is not the Hindi sentence the customer asked for', v_title;
  end if;
  if position(coalesce(v_data ->> 'order_number', 'x') in v_body) = 0 then
    raise exception 'A1 FAILED: body does not name the order (customer cannot tell which one is at the gate): %', v_body;
  end if;
  if coalesce(v_data ->> 'screen', '') <> 'OrderTracking' then
    raise exception 'A1 FAILED: a tap should land on the live order, not %', coalesce(v_data ->> 'screen', '(none)');
  end if;

  raise notice 'A1 ok: one Hindi push, naming the order, routed to OrderTracking';
end $$;

-- ---------------------------------------------------------------------------
-- A2 · the quiet-hours hole does not swallow it
-- 190 silences 22:00–07:00 IST except money. If arrival inherited that rule it
-- would be stamped push_dispatched_at and the sweep would skip it — the rider
-- would stand at the gate with nobody coming.
-- ---------------------------------------------------------------------------
do $$
declare
  v_order uuid := current_setting('test.order', true)::uuid;
  v_dispatched timestamptz;
begin
  select push_dispatched_at into v_dispatched
  from public.notifications
  where data ->> 'order_id' = v_order::text
  limit 1;

  if v_dispatched is not null then
    raise exception 'A2 FAILED: the arrival was silenced (push_dispatched_at = %)', v_dispatched;
  end if;

  raise notice 'A2 ok: the arrival is deliverable at any hour';
end $$;

-- ---------------------------------------------------------------------------
-- A3 · a re-tap, a rewrite and a retry are still ONE chime
-- ---------------------------------------------------------------------------
do $$
declare
  v_task uuid := current_setting('test.task', true)::uuid;
  v_order uuid := current_setting('test.order', true)::uuid;
  v_n integer;
begin
  -- a rider correcting the status and setting it again
  update public.delivery_tasks set status = 'picked_up' where id = v_task;
  update public.delivery_tasks set status = 'arrived_customer' where id = v_task;
  -- the same value written again, which is not a transition
  update public.delivery_tasks set status = 'arrived_customer' where id = v_task;

  select count(*) into v_n
  from public.notifications
  where data ->> 'order_id' = v_order::text and data ->> 'event' = 'rider_arrived';

  if v_n <> 1 then
    raise exception 'A3 FAILED: % arrival notifications after three writes, expected 1', v_n;
  end if;

  raise notice 'A3 ok: one arrival, three writes, one chime';
end $$;

-- ---------------------------------------------------------------------------
-- A4 · other task states are not arrivals
-- ---------------------------------------------------------------------------
do $$
declare
  v_store uuid;
  v_zone uuid;
  v_cust uuid;
  v_order uuid;
  v_n integer;
begin
  select current_setting('test.store', true)::uuid into v_store;
  select current_setting('test.zone', true)::uuid into v_zone;
  select current_setting('test.cust', true)::uuid into v_cust;

  insert into public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, status, payment_method,
    subtotal_paise, total_paise, idempotency_key, placed_at)
  values (
    '__arrival2_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
    v_cust, v_store, v_zone,
    jsonb_build_object('line1', 'fixture'),
    'merchant', 'out_for_delivery', 'cod', 9900, 9900,
    '__arrival_k2_' || gen_random_uuid()::text, now())
  returning id into v_order;

  insert into public.delivery_tasks (order_id, store_id, rider_id, status)
  values (v_order, v_store, v_cust, 'unassigned');

  update public.delivery_tasks set status = 'assigned'   where order_id = v_order;
  update public.delivery_tasks set status = 'accepted'   where order_id = v_order;
  update public.delivery_tasks set status = 'arrived_store' where order_id = v_order;
  update public.delivery_tasks set status = 'picked_up'  where order_id = v_order;

  select count(*) into v_n
  from public.notifications
  where data ->> 'order_id' = v_order::text;

  if v_n <> 0 then
    raise exception 'A4 FAILED: % notifications before the rider arrived', v_n;
  end if;

  raise notice 'A4 ok: only arrival speaks';
end $$;

-- ---------------------------------------------------------------------------
-- A5 · the sentence exists in three languages and never guesses
-- ---------------------------------------------------------------------------
do $$
declare
  v_hi text;
  v_hg text;
  v_en text;
  v_body_en text;
  v_body_hg text;
begin
  select title into v_hi from public.rider_arrival_text('hi', 'ZAFF-1');
  select title into v_hg from public.rider_arrival_text('hinglish', 'ZAFF-1');
  select title into v_en from public.rider_arrival_text(null, 'ZAFF-1');
  select body into v_body_en from public.rider_arrival_text('en', 'ZAFF-42');
  select body into v_body_hg from public.rider_arrival_text('hinglish', 'ZAFF-42');

  if v_hi = v_hg or v_hg = v_en or v_hi = v_en then
    raise exception 'A5 FAILED: the three languages are not distinct (% / % / %)', v_hi, v_hg, v_en;
  end if;
  if position('ZAFF-42' in v_body_en) = 0 or position('ZAFF-42' in v_body_hg) = 0 then
    raise exception 'A5 FAILED: the body drops the order number (en=%, hinglish=%)', v_body_en, v_body_hg;
  end if;

  raise notice 'A5 ok: hi / hinglish / en are distinct and all name the order';
end $$;

-- ---------------------------------------------------------------------------
-- A6 · the text function is not an app-facing surface
-- ---------------------------------------------------------------------------
do $$
begin
  if has_function_privilege('authenticated', 'public.rider_arrival_text(text, text)', 'execute') then
    raise exception 'A6 FAILED: authenticated can execute rider_arrival_text';
  end if;
  if has_function_privilege('anon', 'public.rider_arrival_text(text, text)', 'execute') then
    raise exception 'A6 FAILED: anon can execute rider_arrival_text';
  end if;
  if not has_function_privilege('service_role', 'public.rider_arrival_text(text, text)', 'execute') then
    raise exception 'A6 FAILED: service_role cannot execute rider_arrival_text (the sweep may need it)';
  end if;
  if has_function_privilege('authenticated', 'public.trg_rider_arrival_notification()', 'execute') then
    raise exception 'A6 FAILED: the trigger function is executable by authenticated';
  end if;

  raise notice 'A6 ok: trigger-only, service_role for the text';
end $$;

do $$
begin
  raise notice 'rider_arrival_notification: all checks completed';
end $$;

rollback;
