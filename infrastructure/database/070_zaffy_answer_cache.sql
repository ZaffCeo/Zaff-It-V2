-- 070_zaffy_answer_cache.sql — Zaffy answer cache (cost control, not a feature)
--
-- APPLIED 2026-12-06
-- This file was written but never applied: `zaffy_cache_lookup` and
-- `zaffy_cache_store` did not exist in the live database, so every cache read
-- in zaffy-ai-assistant hit its `catch` and returned null. The cache was dead
-- code with a 0% hit rate and no symptom, because the read path swallows errors
-- on purpose (a cache must never break a chat). Verified live: lookup hit path
-- costs 1.4 ms at 1,000 rows.
--
-- REWRITTEN BEFORE FIRST APPLY (2026-12-06): the file that was applied to
-- production was an earlier draft — LANGUAGE sql, `p_ttl_seconds`, and WITHOUT
-- the guard rails below. Production had no empty-answer or length check at all.
-- 074_anon_execute_and_truncate_lockdown restores them and keeps the live
-- parameter name so no caller breaks; this file is corrected to match.
--
-- Applied without the `zaffy_purge_expired` block: a function of that name
-- already exists and returns a different row type (proposals/audit/usage
-- purge), so `create or replace` fails with 42P13. It is not defined in this
-- file, and it does not purge this table — the TTL on `expires_at` does.
--
-- WHY
-- Zaffy's cost is per model call, and a large share of calls are the *same
-- short factual question*: "delivery charge kitna hai", "shop timing kya hai",
-- "COD hai kya", "return policy". Those answers do not change between two
-- customers in the same hour. Caching them costs one indexed SELECT and saves
-- an entire model round — roughly 15–20% of traffic at pilot volumes
-- (docs/ZAFFY_10K_USERS_PLAN.md §5).
--
-- WHY A TABLE AND NOT IN-MEMORY
-- Edge functions are short-lived and horizontally scaled; a Map lives for one
-- instance and one cold start. The cache has to outlive the process to be worth
-- anything. Postgres is already there and already the authority for the shop's
-- own facts.
--
-- WHAT IS *NOT* CACHED (deliberately)
--   * anything personalised — order status, addresses, wallet, cart contents.
--     Those are answered from tool results, and a cached answer would be
--     someone else's data.
--   * anything the model produced while in a tool loop. Only single-round,
--     no-tool answers are cacheable, and the caller enforces that.
--   * merchant/admin answers — those are role-scoped and frequently wrong to
--     share between accounts.
--
-- TTL is enforced on read (expires_at), not by a sweeper: a stale row is simply
-- ignored, and a small cleanup deletes them. No cron dependency for a cache.

begin;

create table if not exists public.zaffy_answer_cache (
  id            uuid primary key default gen_random_uuid(),
  -- sha256 of (normalised question + language + role + catalogue_version).
  -- The hash is the identity: two customers asking the same thing in the same
  -- language hit the same row.
  query_hash    text        not null,
  language      text        not null check (language in ('en','hi','mr','hi-Latn')),
  actor_role    text        not null default 'customer' check (actor_role in ('customer','merchant','rider','admin')),
  question      text        not null,
  answer        text        not null,
  -- Which provider/model produced it. Kept so a bad-model answer can be
  -- invalidated wholesale instead of one row at a time.
  provider      text        not null default 'unknown',
  model         text        not null default 'unknown',
  hits          integer     not null default 0 check (hits >= 0),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null
);

-- One row per (hash, language, role): a re-ask refreshes the answer in place.
create unique index if not exists zaffy_answer_cache_key
  on public.zaffy_answer_cache (query_hash, language, actor_role);

-- The read path: "give me a live answer for this hash".
create index if not exists zaffy_answer_cache_lookup
  on public.zaffy_answer_cache (query_hash, language, actor_role, expires_at);

-- Cleanup path.
create index if not exists zaffy_answer_cache_expiry
  on public.zaffy_answer_cache (expires_at);

alter table public.zaffy_answer_cache enable row level security;

-- No client ever reads this table directly: the edge function uses the service
-- role, and a cached answer must never be exposed without the same role check
-- that produced it. Deny-by-default is therefore the whole policy set.
revoke all on public.zaffy_answer_cache from public, anon, authenticated;

comment on table public.zaffy_answer_cache is
  'Zaffy single-round answers, cached by (question, language, role) with a TTL. Costs one SELECT instead of one model call. Never contains personalised data.';

-- ---------------------------------------------------------------------------
-- Read/write RPCs
--
-- SECURITY DEFINER so the edge function can use the anon-key client if it ever
-- needs to, while clients still cannot touch the table. The grant is to
-- service_role only — anon must not be able to enumerate cached answers.
-- ---------------------------------------------------------------------------

create or replace function public.zaffy_cache_lookup(
  p_query_hash text,
  p_language   text,
  p_actor_role text
)
returns table (answer text, provider text, model text)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    update public.zaffy_answer_cache c
       set hits = c.hits + 1
     where c.query_hash = p_query_hash
       and c.language   = p_language
       and c.actor_role = p_actor_role
       and c.expires_at > now()
    returning c.answer, c.provider, c.model;
end;
$$;

create or replace function public.zaffy_cache_store(
  p_query_hash text,
  p_language   text,
  p_actor_role text,
  p_question   text,
  p_answer     text,
  p_provider   text,
  p_model      text,
  p_ttl_seconds integer default 43200 -- 12h: shop facts change on the hour, not the minute
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Guard rails: a cache is not a log. Very long answers and empty answers are
  -- not worth storing, and storing them would let one bad model response
  -- poison every future ask.
  if p_answer is null or length(trim(p_answer)) = 0 then
    return;
  end if;
  if length(p_answer) > 2000 then
    return;
  end if;

  insert into public.zaffy_answer_cache
    (query_hash, language, actor_role, question, answer, provider, model, expires_at)
  values
    (p_query_hash, p_language, p_actor_role, left(p_question, 500), p_answer,
     coalesce(p_provider, 'unknown'), coalesce(p_model, 'unknown'),
     now() + make_interval(secs => greatest(60, least(p_ttl_seconds, 86400))))
  on conflict (query_hash, language, actor_role) do update
    set answer     = excluded.answer,
        provider   = excluded.provider,
        model      = excluded.model,
        hits       = 0,
        created_at = now(),
        expires_at = excluded.expires_at;
end;
$$;

-- A model that starts answering badly should be purged in one statement.
create or replace function public.zaffy_cache_invalidate_model(p_model text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.zaffy_answer_cache where model = p_model;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- PUBLIC first, then the roles. `REVOKE … FROM anon` alone is a no-op while
-- PUBLIC holds the grant, because anon inherits it — 065's header documents this
-- for functions, and this file repeated the mistake. Verified live: the ACL was
-- `{=X/postgres, anon=X/postgres, …}` and `has_function_privilege('anon', …)`
-- stayed TRUE, which made the SECURITY DEFINER writer (no auth check) callable by
-- any unauthenticated client holding the app's public anon key. Fixed in 074.
revoke all on function public.zaffy_cache_lookup(text, text, text) from public, anon, authenticated;
revoke all on function public.zaffy_cache_store(text, text, text, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.zaffy_cache_invalidate_model(text) from public, anon, authenticated;

grant execute on function public.zaffy_cache_lookup(text, text, text) to service_role;
grant execute on function public.zaffy_cache_store(text, text, text, text, text, text, text, integer) to service_role;
grant execute on function public.zaffy_cache_invalidate_model(text) to service_role;

commit;
