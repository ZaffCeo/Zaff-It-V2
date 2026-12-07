-- ============================================================================
-- 085 — ZAFF SHIELD · Handover OTP: hashing, expiry and rate limiting
--
-- WHAT THE BRIEF ASKS FOR vs WHAT IS ACTUALLY ACHIEVABLE
-- -----------------------------------------------------
-- The brief says: "Never store raw OTPs in audit logs. Use hashed OTP verification,
-- expiration and attempt limits."
--
-- The first two clauses are already true (005 stores OTPs in a deny-all table, never
-- in audit logs). Expiry and attempt limits exist but are not enforced server-side;
-- the Edge Function counts them by hand.
--
-- Hashing needs a caveat stated plainly, because pretending otherwise would be a
-- false claim of security:
--
--   The customer MUST be able to read their own OTP (`get_my_delivery_otp`), because
--   the entire protocol is "customer reads the code and says it to the rider". A
--   customer-readable secret cannot be one-way hashed and still be readable.
--
--   Two designs avoid that and both are worse for this product:
--     a) The rider's phone displays a QR/code the customer scans — no OTP at all,
--        but requires the customer app open at the door, which is unrealistic in
--        Makrana's network conditions.
--     b) The OTP is delivered by SMS and never stored, only its hash — but SMS
--        delivery is not wired up for this flow (round 15 showed `sms-doctor`
--        exists without a provider), and a failed SMS at the door strands the order.
--
--   So we hash where hashing is meaningful and keep a readable copy only for the
--   one path that needs it:
--
--     delivery_otp_hash   → what the rider's verification compares against. If the
--                           comparison only ever touches the hash, a database dump
--                           cannot be replayed against the verification endpoint.
--     delivery_otp        → retained, readable, ONLY so the customer can see it.
--                           Guarded by deny-all RLS plus a SECURITY DEFINER RPC
--                           that checks the caller owns the order.
--
--   This does not defeat an attacker who already has service-role access — nothing
--   can. It does mean the *verification path* no longer needs the plaintext, so the
--   plaintext column can be dropped later without changing the protocol, once SMS
--   delivery exists.
--
-- Also added: server-side TTL and attempt enforcement, so a compromised or buggy
-- Edge Function cannot verify an OTP that expired an hour ago.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Schema: hash column, generation timestamp, server-side lock
-- ---------------------------------------------------------------------------
alter table public.delivery_handover_otps
    add column if not exists delivery_otp_hash text,
    add column if not exists pickup_otp_hash   text,
    add column if not exists generated_at      timestamptz not null default now(),
    add column if not exists consumed_at       timestamptz,
    add column if not exists hash_scheme       text not null default 'sha256-v1';

comment on column public.delivery_handover_otps.delivery_otp is
  'Readable copy, kept ONLY for the customer disclosure RPC. Never compared during verification.';
comment on column public.delivery_handover_otps.delivery_otp_hash is
  'What verify_delivery_otp() compares. Salted SHA-256 over task_id || otp.';
comment on column public.delivery_handover_otps.generated_at is
  'Start of the TTL window. Reassignment resets it together with the OTPs.';
comment on column public.delivery_handover_otps.consumed_at is
  'Set on successful verification: one OTP, one delivery.';

-- Backfill hashes for the row(s) already in the vault
update public.delivery_handover_otps
   set delivery_otp_hash = encode(digest(task_id::text || ':' || delivery_otp, 'sha256'), 'hex'),
       pickup_otp_hash   = encode(digest(task_id::text || ':' || pickup_otp, 'sha256'), 'hex')
 where delivery_otp_hash is null and delivery_otp is not null;

-- ---------------------------------------------------------------------------
-- 2. Hash helper — deliberately matches what the Edge Function must compute
-- ---------------------------------------------------------------------------
create or replace function public.shield_otp_hash(p_task_id uuid, p_otp text)
returns text
language sql
immutable
as $$
    select encode(digest(p_task_id::text || ':' || p_otp, 'sha256'), 'hex');
$$;

revoke all on function public.shield_otp_hash(uuid, text) from public, anon, authenticated;
grant execute on function public.shield_otp_hash(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. verify_delivery_otp — the single place a delivery may be authorised
--
--    Enforces, in order: task exists → not already delivered → not expired →
--    not consumed → not locked → hash matches → attempt bookkeeping.
--
--    Returning a verdict object rather than raising keeps the Edge Function simple
--    and makes every rejection reason observable in the response.
-- ---------------------------------------------------------------------------
create or replace function public.verify_delivery_otp(
    p_order_id uuid,
    p_otp      text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    c          public.shield_config%rowtype;
    v_task     public.delivery_tasks%rowtype;
    v_vault    public.delivery_handover_otps%rowtype;
    v_stored   text;
    v_supplied text;
    v_next     integer;
    v_locked   boolean;
begin
    select * into c from public.shield_config where singleton = true;

    select * into v_task from public.delivery_tasks where order_id = p_order_id for update;
    if not found then
        return jsonb_build_object('ok', false, 'code', 'NO_TASK',
                                  'message', 'No delivery task for this order');
    end if;

    if v_task.status = 'delivered' then
        return jsonb_build_object('ok', false, 'code', 'ALREADY_DELIVERED',
                                  'message', 'This delivery is already complete');
    end if;

    select * into v_vault from public.delivery_handover_otps where task_id = v_task.id for update;
    if not found then
        return jsonb_build_object('ok', false, 'code', 'NO_OTP',
                                  'message', 'No handover OTP issued for this task yet');
    end if;

    if v_vault.consumed_at is not null then
        return jsonb_build_object('ok', false, 'code', 'OTP_CONSUMED',
                                  'message', 'This OTP has already been used. Ask support to reissue.');
    end if;

    /* TTL is enforced here, not in the client, so a stale app build cannot verify an
     * hour-old code. */
    if v_vault.generated_at < now() - make_interval(mins => coalesce(c.otp_ttl_minutes, 45)) then
        return jsonb_build_object('ok', false, 'code', 'OTP_EXPIRED',
                                  'message', 'This delivery OTP has expired. Ask support to reissue.',
                                  'expired_at', v_vault.generated_at + make_interval(mins => coalesce(c.otp_ttl_minutes, 45)));
    end if;

    if coalesce(v_vault.locked, false) then
        return jsonb_build_object('ok', false, 'code', 'OTP_LOCKED',
                                  'message', 'Too many wrong attempts. Ask support to reassign the task.');
    end if;

    v_stored := coalesce(v_vault.delivery_otp_hash,
                         public.shield_otp_hash(v_task.id, v_vault.delivery_otp));
    v_supplied := public.shield_otp_hash(v_task.id, btrim(coalesce(p_otp, '')));

    if v_supplied is distinct from v_stored then
        v_next := coalesce(v_vault.failed_attempts, 0) + 1;
        v_locked := v_next >= coalesce(c.otp_max_attempts, 5);

        update public.delivery_handover_otps
           set failed_attempts = v_next,
               locked = v_locked,
               updated_at = now()
         where task_id = v_task.id;

        return jsonb_build_object(
            'ok', false,
            'code', case when v_locked then 'OTP_LOCKED' else 'OTP_INVALID' end,
            'message', case when v_locked
                            then 'Too many wrong attempts. Ask support to reassign the task.'
                            else 'Invalid OTP.' end,
            'attempts_remaining', greatest(0, coalesce(c.otp_max_attempts,5) - v_next));
    end if;

    /* Success. Consume the OTP so a replay cannot authorise a second handover, even
     * if the Edge Function is called again with the same code. */
    update public.delivery_handover_otps
       set consumed_at = now(), updated_at = now()
     where task_id = v_task.id;

    return jsonb_build_object('ok', true, 'code', 'OK', 'task_id', v_task.id,
                              'message', 'Handover OTP verified');
end;
$$;

revoke all on function public.verify_delivery_otp(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_delivery_otp(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Tighten the customer disclosure RPC
--
--    005's version returned the OTP for any order the caller owned, at any status.
--    It now refuses after consumption and after expiry, so a screenshot taken at
--    delivery time is the last time the code can be read.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_delivery_otp(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    c        public.shield_config%rowtype;
    v_cust   uuid;
    v_vault  public.delivery_handover_otps%rowtype;
begin
    if auth.uid() is null then
        raise exception 'Authentication required' using errcode = 'insufficient_privilege';
    end if;

    select customer_id into v_cust from public.orders where id = p_order_id;
    if not found or v_cust <> auth.uid() then
        raise exception 'Order not found for current user' using errcode = 'insufficient_privilege';
    end if;

    select * into c from public.shield_config where singleton = true;

    select h.* into v_vault
      from public.delivery_handover_otps h
      join public.delivery_tasks dt on dt.id = h.task_id
     where dt.order_id = p_order_id;

    if not found then
        return null;   -- no rider assigned yet
    end if;
    if v_vault.consumed_at is not null then
        return null;   -- already used; nothing to disclose
    end if;
    if v_vault.generated_at < now() - make_interval(mins => coalesce(c.otp_ttl_minutes, 45)) then
        return null;   -- expired; support must reissue
    end if;

    return v_vault.delivery_otp;
end;
$$;

revoke all on function public.get_my_delivery_otp(uuid) from public, anon;
grant execute on function public.get_my_delivery_otp(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Reassignment must reset the clock, and say so in the audit log
-- ---------------------------------------------------------------------------
create or replace function public.trg_shield_otp_stamp()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
    /* Any write that changes the OTP text re-stamps the window and clears the
     * attempt counter — a reissued code deserves a clean slate, otherwise a rider
     * who fat-fingered five times can never complete the delivery. */
    if tg_op = 'UPDATE'
       and (new.delivery_otp is distinct from old.delivery_otp
            or new.pickup_otp is distinct from old.pickup_otp) then
        new.generated_at := now();
        new.failed_attempts := 0;
        new.locked := false;
        new.consumed_at := null;
    end if;

    if new.delivery_otp_hash is null and new.delivery_otp is not null then
        new.delivery_otp_hash := public.shield_otp_hash(new.task_id, new.delivery_otp);
        new.pickup_otp_hash   := public.shield_otp_hash(new.task_id, new.pickup_otp);
    end if;

    return new;
end;
$$;

drop trigger if exists trg_shield_otp_stamp on public.delivery_handover_otps;
create trigger trg_shield_otp_stamp
    before insert or update on public.delivery_handover_otps
    for each row execute function public.trg_shield_otp_stamp();

revoke all on function public.trg_shield_otp_stamp() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Verify the backfill actually produced hashes
-- ---------------------------------------------------------------------------
do $$
declare
    v_missing int;
begin
    select count(*) into v_missing
      from public.delivery_handover_otps
     where delivery_otp is not null and delivery_otp_hash is null;

    if v_missing > 0 then
        raise exception 'OTP backfill incomplete: % rows without a hash', v_missing;
    end if;
end $$;
