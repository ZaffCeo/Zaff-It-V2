-- 211: ready_for_pickup creates the delivery task; pickup advances the order.
--
-- Row 4 of the 2026-12-22 scan had two database breaks behind the edge-function
-- path:
--
-- 1. `merchant_set_order_status` (138) moved an order to ready_for_pickup but
--    created no delivery task and no handover OTPs. Only the edge function did
--    that, while the seller app calls the RPC — so a shop-marked-ready order had
--    nothing for a rider to accept and no code for the customer to hand over.
-- 2. `rider_confirm_pickup` (092) moved the task to picked_up but left the order
--    at rider_assigned, so tracking disagreed with custody and later order
--    transitions saw a stale state.
--
-- This migration reissues both functions with those side effects owned by the
-- same transaction as the status change. Grants are restated exactly as in
-- 138/092 so no new API surface is opened.

-- ---------------------------------------------------------------------------
-- 1. merchant_set_order_status — ready creates task + OTP vault, then assigns
-- ---------------------------------------------------------------------------
create or replace function public.merchant_set_order_status(
  p_order_id UUID,
  p_status   TEXT,
  p_reason   TEXT DEFAULT NULL
) returns JSONB
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_order   public.orders%rowtype;
  v_item    record;
  v_allowed text[];
  v_actor   uuid := auth.uid();
  v_task_id uuid;
  v_payment public.payments%rowtype;
  v_next_status text;
  v_wallet_refund_coins integer := 0;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;

  /* The shop moves an order through accept → pack → ready. It does not deliver:
     `delivered` is the rider's handover, and letting the shop set it would post
     a settlement for goods that never left the counter. */
  if p_status is null or p_status not in ('accepted', 'preparing', 'ready_for_pickup', 'cancelled') then
    raise exception 'status_not_allowed: %', coalesce(p_status, 'null')
      using errcode = 'insufficient_privilege',
            hint = 'A shop can accept, pack, mark ready for pickup, or cancel. Delivery is the rider''s step, and refunds are the office''s.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'no_data_found';
  end if;

  if not (public.is_merchant_owner_of_store(v_order.store_id) or public.is_admin()) then
    raise exception 'not_your_order' using errcode = 'insufficient_privilege';
  end if;

  if v_order.status = p_status then
    return jsonb_build_object('ok', true, 'status', p_status, 'unchanged', true);
  end if;

  /* Forward only. A cancelled or delivered order cannot be revived by a shop,
     because both have already had money consequences (stock released, or a
     settlement posted). */
  v_allowed := case v_order.status
    when 'placed'           then array['accepted', 'cancelled']
    when 'accepted'         then array['preparing', 'cancelled']
    when 'preparing'        then array['ready_for_pickup', 'cancelled']
    when 'ready_for_pickup' then array['cancelled']
    when 'rider_assigned'   then array['cancelled']
    else array[]::text[]
  end;

  if not (p_status = any (v_allowed)) then
    raise exception 'status_transition: cannot move from % to %', v_order.status, p_status
      using errcode = 'insufficient_privilege',
            hint = 'An order only moves forward. Reload it — the rider or the office may already have advanced it.';
  end if;

  if p_status = 'cancelled' then
    /* Give the reserved stock back, wrapped per line like the payment-window
       sweeper (010): a line already released elsewhere must not block the rest
       of the cancellation. */
    for v_item in
      select store_product_id, qty
        from public.order_items
       where order_id = p_order_id
       order by store_product_id
    loop
      begin
        perform public.release_inventory(
          v_item.store_product_id,
          v_item.qty,
          p_order_id,
          'merchant_cancelled'
        );
      exception when others then
        null;
      end;
    end loop;

    /* A paid cancellation is a refund, not merely a status. Mirror
       cancel_order_and_release_stock (093): captured/authorized Razorpay money
       becomes refund_pending and a captured payment gets its refund claim in
       the same transaction; the delivery task dies with the order. */
    select * into v_payment
      from public.payments
     where order_id = p_order_id
     order by created_at desc
     limit 1;

    if found and v_payment.provider = 'razorpay'
       and v_payment.status in ('authorized', 'captured') then
      v_next_status := 'refund_pending';
      update public.payments
         set status = 'refund_pending'
       where id = v_payment.id;
    else
      v_next_status := 'cancelled';
    end if;

    update public.orders
       set status = v_next_status,
           cancellation_reason = coalesce(
             nullif(btrim(coalesce(p_reason, '')), ''),
             'Cancelled by the shop'
           ),
           cancelled_at = now(),
           cancelled_by = v_actor
     where id = p_order_id
     returning * into v_order;

    if v_next_status = 'refund_pending' and v_payment.status = 'captured' then
      perform public.claim_order_refund(v_order.id);
    end if;

    update public.delivery_tasks
       set status = 'cancelled', updated_at = now()
     where order_id = p_order_id
       and status in ('unassigned', 'assigned', 'accepted', 'en_route_pickup', 'arrived_store');

    if v_order.wallet_coins_used > 0 then
      begin
        v_wallet_refund_coins := public.wallet_credit(
          v_order.customer_id,
          v_order.wallet_coins_used,
          'refund',
          'Order ' || v_order.order_number || ' cancelled refund',
          180,
          'order',
          v_order.id,
          true
        );
      exception when others then
        /* A coin-pot refusal must not strand the stock release or the payment
           refund above. The failed return is visible in the audit trail below. */
        v_wallet_refund_coins := 0;
      end;
    end if;
  else
    update public.orders
       set status = p_status
     where id = p_order_id
     returning * into v_order;
  end if;

  if p_status = 'ready_for_pickup' then
    /* Ready is a custody boundary: the order needs a task a rider can accept
       and OTPs the vault trigger can hash. Auto-assignment is best-effort — if
       no rider is on duty the task stays unassigned for the pool, exactly as
       the edge-function path left it. */
    select id into v_task_id
      from public.delivery_tasks
     where order_id = p_order_id;

    if not found then
      insert into public.delivery_tasks (order_id, store_id, status)
      values (p_order_id, v_order.store_id, 'unassigned')
      returning id into v_task_id;
    end if;

    insert into public.delivery_handover_otps (task_id, pickup_otp, delivery_otp)
    values (
      v_task_id,
      lpad((1000 + floor(random() * 9000))::int::text, 4, '0'),
      lpad((1000 + floor(random() * 9000))::int::text, 4, '0')
    )
    on conflict (task_id) do nothing;

    perform public.auto_assign_delivery_task(v_task_id);
  end if;

  perform public.record_audit_log(
    v_actor, 'merchant', 'order_status_set', 'orders', p_order_id,
    null,
    jsonb_build_object('status', v_order.status, 'reason', p_reason, 'wallet_refund_coins', v_wallet_refund_coins)
  );

  return jsonb_build_object('ok', true, 'status', v_order.status, 'wallet_refund_coins', v_wallet_refund_coins);
end;
$$;

comment on function public.merchant_set_order_status(uuid, text, text) is
  'The only write path from the seller app to an order. Owns the transition table, stock release on cancel, and delivery-task + OTP creation on ready_for_pickup.';

revoke all on function public.merchant_set_order_status(uuid, text, text) from public, anon;
grant execute on function public.merchant_set_order_status(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. rider_confirm_pickup — task and order advance together
-- ---------------------------------------------------------------------------
create or replace function public.rider_confirm_pickup(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_uid  uuid := auth.uid();
    v_task public.delivery_tasks%rowtype;
    v_order_status text;
begin
    if v_uid is null then
        raise exception 'Authentication required' using errcode = 'insufficient_privilege';
    end if;
    if not public.has_role('rider') then
        raise exception 'Rider role required' using errcode = 'insufficient_privilege';
    end if;

    select * into v_task
      from public.delivery_tasks
     where id = p_task_id
       for update;

    if not found or v_task.rider_id is distinct from v_uid then
        raise exception 'Task is not available to you' using errcode = 'insufficient_privilege';
    end if;

    if v_task.status = 'picked_up' then
        select status into v_order_status from public.orders where id = v_task.order_id;
        return jsonb_build_object(
            'task_id', v_task.id,
            'status', v_task.status,
            'order_status', v_order_status,
            'picked_up_at', v_task.picked_up_at,
            'idempotent', true
        );
    end if;

    if v_task.status not in ('accepted', 'en_route_pickup') then
        raise exception 'Pickup needs an accepted task (status: %)', v_task.status
            using errcode = 'invalid_parameter_value';
    end if;

    update public.delivery_tasks
       set status = 'picked_up',
           picked_up_at = now()
     where id = v_task.id;

    /* Custody moved, so the order moves with it. Before 211 this left the order
       at rider_assigned while the task said picked_up. */
    update public.orders
       set status = 'picked_up'
     where id = v_task.order_id
       and status in ('ready_for_pickup', 'rider_assigned')
    returning status into v_order_status;

    if v_order_status is null then
        select status into v_order_status from public.orders where id = v_task.order_id;
    end if;

    perform public.record_audit_log(
        v_uid, 'rider', 'delivery_task.picked_up', 'delivery_tasks', v_task.id,
        jsonb_build_object('status', v_task.status),
        jsonb_build_object('status', 'picked_up'),
        jsonb_build_object('order_id', v_task.order_id)
    );

    return jsonb_build_object(
        'task_id', v_task.id,
        'status', 'picked_up',
        'order_status', v_order_status,
        'picked_up_at', (select picked_up_at from public.delivery_tasks where id = v_task.id),
        'idempotent', false
    );
end;
$$;

comment on function public.rider_confirm_pickup(uuid) is
  'Rider confirms pickup of an accepted task. Stamps picked_up_at with the server clock and advances the order to picked_up in the same transaction.';

revoke all on function public.rider_confirm_pickup(uuid) from public, anon;
grant execute on function public.rider_confirm_pickup(uuid) to authenticated;
