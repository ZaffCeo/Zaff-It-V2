-- 254_reuse_certificate.sql
-- Zaff ReUse Certified: inspection certificate for used electronics.
--
-- A seller (shop or individual) applies for a certificate on an electronics
-- listing. A Zaff ReUse Inspector visits, tests the device, and issues a
-- certificate recording the condition and the working status of every part.
-- The fee is ₹99 for devices up to ₹10,000 and ₹199 above that; collected
-- before the visit and recorded as platform revenue.

-- ── 1. inspectors (agents who issue certificates) ────────────────────────
create table if not exists public.reuse_inspectors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  name text not null,
  phone text,
  zone_id text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.reuse_inspectors enable row level security;

-- ── 2. certificates (one per listing, issued or in progress) ──────────────
create table if not exists public.reuse_certificates (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.reuse_listings(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  inspector_id uuid references public.reuse_inspectors(id) on delete set null,
  status text not null default 'requested'
    check (status in ('requested','assigned','inspected','issued','rejected','expired')),
  value_paise integer not null check (value_paise >= 0),
  fee_paise integer not null check (fee_paise >= 0),
  condition_grade text check (condition_grade in ('excellent','good','fair','poor')),
  parts_report jsonb not null default '{}'::jsonb,
  verdict text check (verdict in ('value_for_money','not_value_for_money')),
  notes text,
  issued_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (listing_id)
);

alter table public.reuse_certificates enable row level security;

create index if not exists reuse_certificates_seller_idx
  on public.reuse_certificates (seller_id);
create index if not exists reuse_certificates_status_idx
  on public.reuse_certificates (status);

-- ── 3. revenue ledger (extra revenue from certificates) ───────────────────
create table if not exists public.reuse_revenue_ledger (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('certificate','boost','commission')),
  certificate_id uuid references public.reuse_certificates(id) on delete set null,
  listing_id uuid references public.reuse_listings(id) on delete set null,
  amount_paise integer not null check (amount_paise >= 0),
  kind text not null default 'fee',
  created_at timestamptz not null default now()
);

alter table public.reuse_revenue_ledger enable row level security;

-- Supabase's default privileges hand anon ALL on every new public table. These
-- three are written and read only by the SECURITY DEFINER reuse_* RPCs below,
-- so the client roles get nothing (grant hygiene gate, 2026-12-29).
revoke all on public.reuse_inspectors from public, anon, authenticated;
revoke all on public.reuse_certificates from public, anon, authenticated;
revoke all on public.reuse_revenue_ledger from public, anon, authenticated;

-- ── 3b. listing columns for certificate state (must exist before issue RPC) ──
alter table public.reuse_listings
  add column if not exists certified boolean not null default false;

alter table public.reuse_listings
  add column if not exists certificate_id uuid
  references public.reuse_certificates (id) on delete set null;

create index if not exists reuse_listings_certified_idx
  on public.reuse_listings (certified) where certified = true;

-- ── 4. mark listing certified when a certificate is issued ────────────────
create or replace function public.reuse_issue_certificate(
  p_certificate_id uuid,
  p_condition_grade text,
  p_parts_report jsonb,
  p_verdict text,
  p_notes text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cert public.reuse_certificates%rowtype;
begin
  select * into v_cert from public.reuse_certificates where id = p_certificate_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_cert.status not in ('assigned','inspected','requested') then
    return jsonb_build_object('ok', false, 'reason', 'bad_status');
  end if;

  update public.reuse_certificates
     set status = 'issued',
         condition_grade = p_condition_grade,
         parts_report = coalesce(p_parts_report, '{}'::jsonb),
         verdict = p_verdict,
         notes = p_notes,
         issued_at = now(),
         expires_at = now() + interval '12 months',
         updated_at = now()
   where id = p_certificate_id;

  update public.reuse_listings
     set certified = true,
         certificate_id = p_certificate_id,
         updated_at = now()
   where id = v_cert.listing_id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.reuse_issue_certificate(uuid, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.reuse_issue_certificate(uuid, text, jsonb, text, text) to authenticated, service_role;

-- ── 5. request a certificate (seller) ─────────────────────────────────────
create or replace function public.reuse_request_certificate(
  p_listing_id uuid,
  p_value_paise integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing public.reuse_listings%rowtype;
  v_fee integer;
  v_cert_id uuid;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;
  select * into v_listing from public.reuse_listings where id = p_listing_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_listing.seller_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  if v_listing.status <> 'active' then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if exists (select 1 from public.reuse_certificates where listing_id = p_listing_id) then
    return jsonb_build_object('ok', false, 'reason', 'already_requested');
  end if;

  if p_value_paise <= 1000000 then v_fee := 9900; else v_fee := 19900; end if;

  insert into public.reuse_certificates (listing_id, seller_id, status, value_paise, fee_paise)
  values (p_listing_id, auth.uid(), 'requested', greatest(p_value_paise, 0), v_fee)
  returning id into v_cert_id;

  insert into public.reuse_revenue_ledger (source, certificate_id, listing_id, amount_paise, kind)
  values ('certificate', v_cert_id, p_listing_id, v_fee, 'fee');

  return jsonb_build_object('ok', true, 'certificate_id', v_cert_id, 'fee_paise', v_fee);
end;
$$;

revoke all on function public.reuse_request_certificate(uuid, integer) from public, anon;
grant execute on function public.reuse_request_certificate(uuid, integer) to authenticated, service_role;

-- ── 6. read a certificate (public, for badge display) ─────────────────────
create or replace function public.reuse_certificate_for_listing(p_listing_id uuid)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(
    (select jsonb_build_object(
       'id', c.id,
       'status', c.status,
       'condition_grade', c.condition_grade,
       'parts_report', c.parts_report,
       'verdict', c.verdict,
       'issued_at', c.issued_at,
       'expires_at', c.expires_at
     )
     from public.reuse_certificates c
     where c.listing_id = p_listing_id
     limit 1),
    jsonb_build_object('found', false)
  );
$$;

grant execute on function public.reuse_certificate_for_listing(uuid) to anon, authenticated, service_role;
