-- 060: external repo audit (d2a8de1) remediation — findings 2,5,6,7,8
-- EXTAUDIT-2: report_service_no_show / mark_service_satisfied read-then-wrote
--   without a row lock; two concurrent no-shows could both wallet_credit.
--   Fix: SELECT ... FOR UPDATE + conditional transition + row-count check;
--   compensation credited ONLY when THIS call performed the transition.
-- EXTAUDIT-5: verification_requests INSERT policy + grant let any
--   authenticated user forge status='approved' rows. Client uses the RPCs
--   only — direct table inserts revoked.
-- EXTAUDIT-6: merchants owner-update policy covered the WHOLE row incl.
--   kyc_status/commission_bps/is_active. Column grants now restrict owners
--   to profile/business fields only.
-- EXTAUDIT-8: UNIQUE (user_id, kind, status) blocked a SECOND rejection;
--   dropped (partial pending index uq_verification_pending stays).
-- EXTAUDIT-7: orders.payload_hash column — checkout persists a canonical
--   request hash so key-reuse with a different payload is a hard 409.

-- ---------- EXTAUDIT-2a: satisfy ----------
create or replace function public.mark_service_satisfied(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_user uuid := auth.uid();
    v_req  public.service_requests%rowtype;
    v_rows int := 0;
begin
    if v_user is null then
        raise exception 'Authentication required';
    end if;

    -- lock the row: concurrent satisfy/no-show calls serialize on current state
    select * into v_req from public.service_requests
    where id = p_request_id
    for update;
    if not found then
        raise exception 'Request not found';
    end if;
    if v_req.customer_id <> v_user then
        raise exception 'Only the job owner can mark Satisfy';
    end if;
    if v_req.status <> 'accepted' then
        raise exception 'Job not in accepted state (current: %)', v_req.status;
    end if;
    if v_req.satisfied_at is not null then
        raise exception 'Job already marked Satisfy';
    end if;

    update public.service_requests
    set status = 'closed', satisfied_at = now(), updated_at = now()
    where id = p_request_id and status = 'accepted';
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
        raise exception 'Job not in accepted state (concurrent transition)';
    end if;

    perform public.record_audit_log(
        v_user, 'customer', 'service_satisfied', 'service_requests', p_request_id,
        jsonb_build_object('status', 'accepted'),
        jsonb_build_object('accepted_price_paise', v_req.accepted_price_paise,
                           'no_show_count', v_req.no_show_count)
    );
    return jsonb_build_object('ok', true, 'status', 'closed', 'satisfied_at', now());
end;
$function$;

-- ---------- EXTAUDIT-2b: no-show (compensation race) ----------
create or replace function public.report_service_no_show(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_user uuid := auth.uid();
    v_req  public.service_requests%rowtype;
    v_coins integer;
    v_rows int := 0;
begin
    if v_user is null then
        raise exception 'Authentication required';
    end if;

    -- lock the row; wallet credit happens ONLY if THIS call transitioned
    select * into v_req from public.service_requests
    where id = p_request_id
    for update;
    if not found then
        raise exception 'Request not found';
    end if;
    if v_req.customer_id <> v_user then
        raise exception 'Only the job owner can report a no-show';
    end if;
    if v_req.status <> 'accepted' then
        raise exception 'Job not in accepted state (current: %)', v_req.status;
    end if;

    update public.service_requests
    set status = 'open',                 -- free rebooking per doc §15
        accepted_quote_id = null,
        accepted_price_paise = null,
        no_show_count = v_req.no_show_count + 1,
        updated_at = now()
    where id = p_request_id and status = 'accepted';
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
        raise exception 'Job not in accepted state (concurrent transition)';
    end if;

    update public.service_quotes
    set status = 'declined'
    where request_id = p_request_id and status = 'accepted';

    -- Doc §15: customer gets Rs.50 wallet + free re-booking; provider gets the
    -- warning (provider-side strike policy lands with provider console).
    v_coins := public.wallet_credit(
        v_user, 500, 'refund', 'Service no-show compensation (Rs.50)',
        null, 'service_request', p_request_id, true
    );

    perform public.record_audit_log(
        v_user, 'customer', 'service_no_show', 'service_requests', p_request_id,
        jsonb_build_object('status', 'accepted'),
        jsonb_build_object('no_show_count', v_req.no_show_count + 1,
                           'compensation_coins', v_coins)
    );
    return jsonb_build_object('ok', true, 'status', 'open',
                              'no_show_count', v_req.no_show_count + 1,
                              'compensation_coins', v_coins);
end;
$function$;

-- ---------- EXTAUDIT-5: no forged verification inserts ----------
drop policy if exists verification_requests_insert_own on public.verification_requests;
revoke insert on public.verification_requests from authenticated;

-- ---------- EXTAUDIT-6: merchants owner updates = business fields only ----------
revoke update on public.merchants from authenticated;
grant update (business_name, legal_name, gstin, fssai_license, phone, email)
    on public.merchants to authenticated;

-- ---------- EXTAUDIT-8: allow repeat rejections ----------
alter table public.verification_requests
    drop constraint if exists verification_requests_one_pending;

-- ---------- EXTAUDIT-7: canonical request hash on orders ----------
alter table public.orders add column if not exists payload_hash text;
