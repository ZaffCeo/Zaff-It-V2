-- ============================================================================
-- 254 — Launch parity RPCs and order substitution preference column.
--
-- Adds:
--   1. public.orders.allow_substitutions BOOLEAN NOT NULL DEFAULT true
--      Matching checkout-create-order payload & Customer CartItemsCard toggle.
--   2. public.admin_decide_barcode_proposal(p_id, p_decision, p_sku, p_note)
--      Admin-gated SECURITY DEFINER wrapper over 197's service-role-only
--      apply_catalogue_barcode_proposal / reject_catalogue_barcode_proposal.
--   3. public.public_laundry_rates()
--      Read-only SECURITY DEFINER rate list for signed-out guests browsing
--      LaundryScreen (private customer rows remain strictly protected).
-- ============================================================================

-- ── 1. Order substitution preference ─────────────────────────────────────────
alter table public.orders
  add column if not exists allow_substitutions boolean not null default true;

comment on column public.orders.allow_substitutions is
  'Whether customer opted into store substituting unavailable items (true by default).';

-- ── 2. Admin wrapper for catalogue barcode proposals ─────────────────────────
create or replace function public.admin_decide_barcode_proposal(
  p_id       uuid,
  p_decision text,
  p_sku      text default null,
  p_note     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_decision text := lower(btrim(coalesce(p_decision, '')));
  v_sku      text := nullif(btrim(coalesce(p_sku, '')), '');
  v_note     text := nullif(btrim(coalesce(p_note, '')), '');
  v_applied  record;
  v_rejected record;
begin
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  if v_decision not in ('apply', 'reject') then
    raise exception 'decision must be apply or reject' using errcode = '22023';
  end if;

  if v_decision = 'apply' then
    if v_sku is null then
      raise exception 'p_sku is required when applying a barcode proposal' using errcode = '22023';
    end if;
    select a.proposal_id, a.master_sku, a.attached
      into v_applied
      from public.apply_catalogue_barcode_proposal(p_id, v_sku) a;
    return jsonb_build_object(
      'ok', true,
      'proposal_id', v_applied.proposal_id,
      'decision', 'apply',
      'master_sku', v_applied.master_sku,
      'attached', v_applied.attached
    );
  end if;

  select r.proposal_id, r.state
    into v_rejected
    from public.reject_catalogue_barcode_proposal(p_id, v_note) r;
  return jsonb_build_object(
    'ok', true,
    'proposal_id', v_rejected.proposal_id,
    'decision', 'reject',
    'state', v_rejected.state
  );
end;
$$;

comment on function public.admin_decide_barcode_proposal(uuid, text, text, text) is
  'Admin-only wrapper to apply or reject a merchant-scanned barcode proposal through 197.';

revoke all on function public.admin_decide_barcode_proposal(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_decide_barcode_proposal(uuid, text, text, text)
  to authenticated, service_role;

-- ── 3. Public active laundry rate preview ────────────────────────────────────
create or replace function public.public_laundry_rates()
returns table (
  item_key    text,
  label       text,
  label_hi    text,
  category    text,
  price_paise integer,
  sort_order  integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.item_key, r.label, r.label_hi, r.category, r.price_paise, r.sort_order
    from public.laundry_item_rates r
   where r.is_active = true
   order by r.sort_order asc;
$$;

comment on function public.public_laundry_rates() is
  'Public read-only active laundry rate card for unauthenticated Makrana shoppers.';

revoke all on function public.public_laundry_rates()
  from public, anon, authenticated;
grant execute on function public.public_laundry_rates()
  to anon, authenticated, service_role;
