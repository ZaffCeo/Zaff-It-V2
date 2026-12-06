-- 072_sms_hook_attempts.sql — the last few OTP delivery attempts, written by the
-- Send SMS hook itself.
--
-- WHY THIS TABLE EXISTS
-- A failing OTP has two possible authors and they are indistinguishable from the
-- app: Fast2SMS rejecting the send, and our own function answering 401 because
-- the hook signature did not verify. Supabase Auth reports both as "Unexpected
-- status code returned from hook" — a 502 with no detail — because the line that
-- tells them apart is written on Auth's side, not ours.
--
-- The function log has the answer, but reading it means opening a separate
-- service, finding the right invocation, and matching a timestamp by hand. So
-- every attempt now records ONE row: what arrived, whether it verified, and what
-- Fast2SMS said if it got that far.
--
-- The probe in `send-sms-hook` can then read the newest rows and answer "what
-- actually happened to the last request" without anyone opening a log viewer.
--
-- WHAT IS NOT STORED (deliberately, see AUDIT_2026-12-02 LOW-2)
--   * the OTP, ever — not even hashed, not even truncated
--   * the full phone number — only first 2 + last 2 digits, matching safeLog
--   * the request body — it contains the OTP
--   * any header value — `webhook-signature` is a valid HMAC for that payload and
--     is as good as a credential for replay within its window
-- The point is to record outcomes, not traffic.
--
-- RETENTION
-- This is debug state, not history. The function deletes rows older than 7 days
-- on write (a delete on an unindexed-by-time table with a handful of rows is
-- cheaper than a cron job nobody remembers to check). 7 days covers "the OTP
-- stopped working last week" with room to spare.

create table if not exists public.sms_hook_attempts (
  id uuid primary key default gen_random_uuid(),

  -- Monotonic clock for "what happened most recently". now() is transaction time,
  -- which is what an operator means by "when".
  attempted_at timestamptz not null default now(),

  -- Which branch of the handler ran. Constrained so a typo in the function is a
  -- write failure instead of a silently unreadable row.
  outcome text not null check (outcome in (
    'signature_failed',   -- our 401: the common cause of a "502" nobody can explain
    'bad_payload',        -- verified, but phone/otp missing or unparseable
    'dry_run',            -- SEND_SMS_DRY_RUN swallowed it on purpose
    'sent',               -- Fast2SMS accepted it
    'rejected'            -- Fast2SMS refused it; see upstream_reason
  )),

  -- First 2 + last 2 only. Enough to confirm "this was my number", useless as a
  -- contact list if the table leaks.
  phone_masked text,

  -- HTTP status Fast2SMS returned (200 even on most rejections — it reports
  -- failure in the body). Null when we never got that far.
  upstream_status integer,

  -- Fast2SMS's own words. This is the whole point of the table: it is the answer
  -- to "is it my DLT template, my wallet, or my number being DND".
  upstream_reason text,

  -- Route actually used, resolved by the same function the sender uses. Not "what
  -- the config says" — what was on the wire.
  route text,

  -- Function build marker, so an old row can be recognised as old behaviour
  -- rather than a fresh bug.
  function_version text
);

-- The probe always asks for the newest rows; without this it is a full scan that
-- gets slower forever.
create index if not exists sms_hook_attempts_recent_idx
  on public.sms_hook_attempts (attempted_at desc);

-- Deny-all by default, like every other internal table here. Only the service
-- role (the edge function) reads or writes it. RLS on with zero policies is
-- deliberate: there is no legitimate anon or user path to this data, and a table
-- of delivery failures keyed by masked phone is exactly the kind of thing a
-- permissive policy would leak.
alter table public.sms_hook_attempts enable row level security;

-- Revoke the default grants explicitly. Supabase's `postgres` role carries
-- DEFAULT PRIVILEGES that hand `anon` ALL on every new table in `public`, so a
-- table created after 065 gets the grant back unless it is revoked here. 073
-- revoked it in production; without this line, applying 072 from scratch on a
-- clean database re-opens the same hole. PUBLIC goes first — anon inherits it.
revoke all on public.sms_hook_attempts from public, anon, authenticated;

comment on table public.sms_hook_attempts is
  'Send SMS hook attempt ledger. Written by the send-sms-hook edge function with the service role; read by its ?check=1 probe. Never stores OTPs or full phone numbers. 7-day retention, pruned on write.';
