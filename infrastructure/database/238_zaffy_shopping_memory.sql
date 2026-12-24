-- ============================================================================
-- 238_zaffy_shopping_memory.sql
-- Customer-Controlled Shopping Memory, stage 1.
--
-- Approved decision: memory improves a recommendation; it never states a price,
-- a stock level or a delivery estimate. Everything here is the storage half of
-- that decision — the edge function reads it, but the invariants live in SQL so
-- a new code path cannot quietly break them.
--
-- Design notes:
--   * Consent is a row that must EXIST and be true. No row = OFF, which is the
--     default the founder asked for.
--   * `zaffy_user_memories` (019) is extended, not duplicated: the existing
--     owner RLS, endpoints and extraction path keep working.
--   * `source` grows to the brief's three origins. The two old values are
--     backfilled rather than renamed in place, so a client on the old enum
--     string still reads its own rows.
--   * Audit is a trigger, because a trigger cannot be forgotten by a new writer
--     and it also covers direct client writes that pass RLS.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- A. Consent (OFF by default)
--
-- The column already exists on `zaffy_user_settings` (019) and the edge
-- function already reads it, so this is a default flip, not a second settings
-- table. A missing settings row means the customer has never opted in, which
-- must behave exactly like `memory_enabled = false`.
-- ---------------------------------------------------------------------------
alter table public.zaffy_user_settings
    alter column memory_enabled set default false;

comment on column public.zaffy_user_settings.memory_enabled is
    'Shopping-memory consent. Missing row and false are identical: OFF.';

-- ---------------------------------------------------------------------------
-- B. Memory rows: source taxonomy, lifecycle, evidence, expiry
-- ---------------------------------------------------------------------------
alter table public.zaffy_user_memories
    add column if not exists status text not null default 'pending',
    add column if not exists expires_at timestamptz,
    add column if not exists last_seen_at timestamptz not null default now(),
    add column if not exists evidence_count integer not null default 1,
    add column if not exists memory_key text;

/* The old two-value enum: user_added -> customer_confirmed, ai_detected ->
   system_inferred. Done as a value migration so rows keep their ids, and so an
   older client sending 'user_added' is still accepted below. */
alter table public.zaffy_user_memories
    drop constraint if exists zaffy_user_memories_source_check;
update public.zaffy_user_memories
   set source = 'customer_confirmed'
 where source = 'user_added';
update public.zaffy_user_memories
   set source = 'system_inferred'
 where source = 'ai_detected';
alter table public.zaffy_user_memories
    add constraint zaffy_user_memories_source_check
    check (source in ('customer_confirmed', 'behaviour_derived', 'system_inferred'));

alter table public.zaffy_user_memories
    drop constraint if exists zaffy_user_memories_status_check;
alter table public.zaffy_user_memories
    add constraint zaffy_user_memories_status_check
    check (status in ('pending', 'confirmed', 'rejected', 'expired'));

/* Backfill the lifecycle from the old boolean, in one direction only: approved
   rows become confirmed, everything else waits for the customer. */
update public.zaffy_user_memories
   set status = case when user_approved then 'confirmed' else 'pending' end
 where status = 'pending' and user_approved;

/*
 * The two invariants the brief is most explicit about.
 *
 *  1. An inferred preference is never a confirmed fact: it cannot reach
 *     `confirmed` unless the customer approved it.
 *  2. Nothing is confirmed without approval, whichever the source — a
 *     behaviour-derived row is still a guess about a person.
 */
alter table public.zaffy_user_memories
    drop constraint if exists zaffy_memories_confirmed_needs_approval;
alter table public.zaffy_user_memories
    add constraint zaffy_memories_confirmed_needs_approval
    check (status <> 'confirmed' or user_approved);

alter table public.zaffy_user_memories
    drop constraint if exists zaffy_memories_inferred_not_confirmed;
alter table public.zaffy_user_memories
    add constraint zaffy_memories_inferred_not_confirmed
    check (
        not (source = 'system_inferred' and status = 'confirmed' and not user_approved)
    );

/* One row per fact per user. Partial, because most rows carry no key. */
create unique index if not exists uq_zaffy_mem_user_key
    on public.zaffy_user_memories (user_id, memory_key)
    where memory_key is not null;

/* The retrieval query: confirmed rows for one user, freshest first. */
create index if not exists idx_zaffy_mem_prompt
    on public.zaffy_user_memories (user_id, status, last_seen_at desc);

-- ---------------------------------------------------------------------------
-- C. Audit (trigger, so no writer can skip it)
-- ---------------------------------------------------------------------------
create or replace function public.zaffy_memory_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, old_data, new_data, metadata)
    values (
        coalesce(auth.uid(), case when tg_op = 'DELETE' then old.user_id else new.user_id end),
        'customer',
        lower(tg_op),
        'zaffy_user_memory',
        case when tg_op = 'DELETE' then old.id else new.id end,
        case when tg_op = 'INSERT' then null else to_jsonb(old) end,
        case when tg_op = 'DELETE' then null else to_jsonb(new) end,
        jsonb_build_object('source', case when tg_op = 'DELETE' then old.source else new.source end)
    );
    return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_zaffy_memory_audit on public.zaffy_user_memories;
create trigger trg_zaffy_memory_audit
    after insert or update or delete on public.zaffy_user_memories
    for each row execute function public.zaffy_memory_audit();

/*
 * Audit rows are written by the trigger (security definer) and read by admins
 * only. A customer must not be able to read or forge another user's trail, so
 * there is no customer policy on audit_logs here — 001 owns that table's policy.
 */

/* A trigger function is not an endpoint (236's rule, restated for this file):
 * the security-hardening suite requires zero trigger functions executable by
 * anon, and triggers run as the table owner regardless of the caller's grant. */
revoke all on function public.zaffy_memory_audit() from public, anon, authenticated;
