-- ============================================================================
-- 239_shopping_list.sql
-- Smart shopping list, stage 1: one default list per customer, and its items.
--
-- The brief's first feature is "monthly grocery list banao" — a list that
-- survives the conversation and can be turned into a cart. This migration is
-- the storage half. It deliberately does not add prices: a list line is a
-- *want*, and the price of a want is whatever the catalogue says at the moment
-- it is added to the cart. Storing a price here would be the same mistake as
-- storing one in memory.
--
-- Design notes:
--   * One default list per customer for now (`is_default`), but the table is
--     keyed by list, so "party list" later is a row rather than a migration.
--   * `zaffy_shopping_list_items.user_id` is denormalised on purpose: it makes
--     the RLS policy a single column comparison, which the `rls:indexes` gate
--     can index. A trigger keeps it equal to the list owner, so the copy cannot
--     drift.
--   * Deletion is real. A cleared list is gone, not flagged: "clear my list"
--     means clear it.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- A. The list
-- ---------------------------------------------------------------------------
create table if not exists public.zaffy_shopping_lists (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles (id) on delete cascade,
    title text not null default 'My list'
        check (char_length(btrim(title)) between 1 and 60),
    is_default boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

/* Exactly one default list per customer; the API always has somewhere to write. */
create unique index if not exists uq_zaffy_list_default
    on public.zaffy_shopping_lists (user_id)
    where is_default;

create index if not exists idx_zaffy_lists_user
    on public.zaffy_shopping_lists (user_id, created_at desc);

comment on table public.zaffy_shopping_lists is
    'A customer''s shopping lists. One default list per customer; items live in zaffy_shopping_list_items.';

-- ---------------------------------------------------------------------------
-- B. The items
-- ---------------------------------------------------------------------------
create table if not exists public.zaffy_shopping_list_items (
    id uuid primary key default gen_random_uuid(),
    list_id uuid not null references public.zaffy_shopping_lists (id) on delete cascade,
    user_id uuid not null references public.profiles (id) on delete cascade,
    name text not null check (char_length(btrim(name)) between 1 and 80),
    qty numeric(8, 2) not null default 1 check (qty > 0 and qty <= 999),
    unit text check (unit is null or char_length(btrim(unit)) between 1 and 12),
    product_id uuid references public.products (id) on delete set null,
    checked boolean not null default false,
    position integer not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

/* The list screen reads in insertion order; the index matches that read. */
create index if not exists idx_zaffy_list_items_list
    on public.zaffy_shopping_list_items (list_id, position, created_at);

/* Policy column, indexed so the policy does not become a scan (rls:indexes). */
create index if not exists idx_zaffy_list_items_user
    on public.zaffy_shopping_list_items (user_id);

comment on table public.zaffy_shopping_list_items is
    'Lines on a shopping list. No price is stored: the catalogue owns prices.';

-- ---------------------------------------------------------------------------
-- B2. Grants: anon gets nothing, a customer gets the four verbs RLS then filters
--
-- Supabase's DEFAULT PRIVILEGES hand `anon` and `authenticated` ALL on every new
-- table, so a policy is not the first line of defence here — the GRANT is. Both
-- statements are explicit rather than inherited.
-- ---------------------------------------------------------------------------
revoke all on public.zaffy_shopping_lists from public, anon, authenticated;
revoke all on public.zaffy_shopping_list_items from public, anon, authenticated;

grant select, insert, update, delete on public.zaffy_shopping_lists to authenticated;
grant select, insert, update, delete on public.zaffy_shopping_list_items to authenticated;

-- ---------------------------------------------------------------------------
-- C. Owner, on both tables
-- ---------------------------------------------------------------------------
alter table public.zaffy_shopping_lists enable row level security;
alter table public.zaffy_shopping_list_items enable row level security;

drop policy if exists zaffy_lists_own_select on public.zaffy_shopping_lists;
create policy zaffy_lists_own_select on public.zaffy_shopping_lists
    for select using (user_id = (select auth.uid()));

drop policy if exists zaffy_lists_own_insert on public.zaffy_shopping_lists;
create policy zaffy_lists_own_insert on public.zaffy_shopping_lists
    for insert with check (user_id = (select auth.uid()));

drop policy if exists zaffy_lists_own_update on public.zaffy_shopping_lists;
create policy zaffy_lists_own_update on public.zaffy_shopping_lists
    for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists zaffy_lists_own_delete on public.zaffy_shopping_lists;
create policy zaffy_lists_own_delete on public.zaffy_shopping_lists
    for delete using (user_id = (select auth.uid()));

drop policy if exists zaffy_list_items_own_select on public.zaffy_shopping_list_items;
create policy zaffy_list_items_own_select on public.zaffy_shopping_list_items
    for select using (user_id = (select auth.uid()));

drop policy if exists zaffy_list_items_own_insert on public.zaffy_shopping_list_items;
create policy zaffy_list_items_own_insert on public.zaffy_shopping_list_items
    for insert with check (user_id = (select auth.uid()));

drop policy if exists zaffy_list_items_own_update on public.zaffy_shopping_list_items;
create policy zaffy_list_items_own_update on public.zaffy_shopping_list_items
    for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists zaffy_list_items_own_delete on public.zaffy_shopping_list_items;
create policy zaffy_list_items_own_delete on public.zaffy_shopping_list_items
    for delete using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- D. The item's owner is the list's owner (the denormalised copy cannot drift)
-- ---------------------------------------------------------------------------
create or replace function public.zaffy_list_item_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    owner uuid;
begin
    select l.user_id into owner
      from public.zaffy_shopping_lists l
     where l.id = new.list_id;

    if owner is null then
        raise exception 'zaffy_list_item_no_list' using errcode = '23503';
    end if;
    if new.user_id is distinct from owner then
        raise exception 'zaffy_list_item_owner_mismatch' using errcode = '42501';
    end if;

    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists trg_zaffy_list_item_owner on public.zaffy_shopping_list_items;
create trigger trg_zaffy_list_item_owner
    before insert or update on public.zaffy_shopping_list_items
    for each row execute function public.zaffy_list_item_owner();

create or replace function public.zaffy_list_touch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists trg_zaffy_list_touch on public.zaffy_shopping_lists;
create trigger trg_zaffy_list_touch
    before update on public.zaffy_shopping_lists
    for each row execute function public.zaffy_list_touch();

-- ---------------------------------------------------------------------------
-- E. Audit, from a trigger so no writer can skip it
-- ---------------------------------------------------------------------------
create or replace function public.zaffy_list_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, old_data, new_data, metadata)
    values (
        coalesce((select auth.uid()), case when tg_op = 'DELETE' then old.user_id else new.user_id end),
        'customer',
        lower(tg_op),
        tg_argv[0],
        case when tg_op = 'DELETE' then old.id else new.id end,
        case when tg_op = 'INSERT' then null else to_jsonb(old) end,
        case when tg_op = 'DELETE' then null else to_jsonb(new) end,
        jsonb_build_object('table', tg_table_name)
    );
    return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_zaffy_list_audit on public.zaffy_shopping_lists;
create trigger trg_zaffy_list_audit
    after insert or update or delete on public.zaffy_shopping_lists
    for each row execute function public.zaffy_list_audit('zaffy_shopping_list');

drop trigger if exists trg_zaffy_list_item_audit on public.zaffy_shopping_list_items;
create trigger trg_zaffy_list_item_audit
    after insert or update or delete on public.zaffy_shopping_list_items
    for each row execute function public.zaffy_list_audit('zaffy_shopping_list_item');

-- ---------------------------------------------------------------------------
-- F. The default list exists before it is needed
--
-- The API can create it on demand, but a customer who opens the list screen
-- before saying anything should see an empty list, not an error.
-- ---------------------------------------------------------------------------
create or replace function public.zaffy_default_list()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    uid uuid := (select auth.uid());
    list_id uuid;
begin
    if uid is null then
        raise exception 'not authenticated' using errcode = '42501';
    end if;

    select id into list_id
      from public.zaffy_shopping_lists
     where user_id = uid and is_default
     limit 1;

    if list_id is null then
        insert into public.zaffy_shopping_lists (user_id, title, is_default)
        values (uid, 'My list', true)
        on conflict (user_id) where is_default do nothing
        returning id into list_id;

        if list_id is null then
            select id into list_id
              from public.zaffy_shopping_lists
             where user_id = uid and is_default
             limit 1;
        end if;
    end if;

    return list_id;
end;
$$;

revoke all on function public.zaffy_default_list() from public;
grant execute on function public.zaffy_default_list() to authenticated;

/* Same rule as 236/238 for the list triggers: none of these is callable. */
revoke all on function public.zaffy_list_item_owner() from public, anon, authenticated;
revoke all on function public.zaffy_list_touch() from public, anon, authenticated;
revoke all on function public.zaffy_list_audit() from public, anon, authenticated;
