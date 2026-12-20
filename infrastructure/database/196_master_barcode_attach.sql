-- 196 — a barcode is a fact, and a fact still has a source
--
-- `171_campa_ladder.sql` is the only file that ever filled `catalogue_master.barcode`:
-- eleven pack sizes whose EAN-13s came from Open Food Facts, and whose *names and
-- photographs* came with them. That row is `source_system = 'openfoodfacts'` and
-- carries an ODbL credit, which is correct — the name and the picture are the
-- licensed part.
--
-- The other two hundred and nineteen rows have no barcode, so a merchant scanning
-- Amul butter is told it is "not in the catalogue" while the catalogue has a row
-- with that exact name on the shelf.
--
-- ── The distinction this file adds ───────────────────────────────────────────
--
-- A barcode printed on a packet is a fact about a product, not creative content:
-- the digits cannot be licensed, and Open Food Facts claiming to be the "source"
-- of `8902080000227` is not the same thing as it being the source of the *name,
-- the description and the photograph*.
--
-- Until now one column had to mean both, which forced a bad choice: either mark a
-- curated row as imported (and credit Open Food Facts under our own name and
-- price), or leave the barcode out entirely. `barcode_source` separates them:
--
--   * `source_system`         — where the row's name, pack and picture came from.
--                               Unchanged by this file. Still decides whether the
--                               app prints a credit under the photo.
--   * `barcode_source`        — where the *number* came from: 'packet' (an
--                               operator read it off the shelf), 'openfoodfacts'
--                               (we looked it up), or 'import' (a bulk feed).
--
-- `attach_master_barcode()` is the only supported way to fill it, and it refuses
-- the four ways this goes wrong: a number that is not a valid GTIN, a second row
-- claiming a packet another row already claims, a look-up with no URL to show
-- where it came from, and the same row being re-pointed at a different packet.
--
-- ROLLBACK
--   DROP TRIGGER IF EXISTS trg_catalogue_master_barcode_source ON public.catalogue_master;
--   DROP FUNCTION IF EXISTS public.catalogue_master_barcode_source();
--   DROP FUNCTION IF EXISTS public.attach_master_barcode(text, text, text, text);
--   ALTER TABLE public.catalogue_master DROP CONSTRAINT IF EXISTS catalogue_master_barcode_source_ck,
--     DROP COLUMN IF EXISTS barcode_source;

-- ── 1. Where the number came from ───────────────────────────────────────────
alter table public.catalogue_master
  add column if not exists barcode_source text;

comment on column public.catalogue_master.barcode_source is
  'Where the barcode itself came from: packet (operator read it), openfoodfacts, or '
  'import. Separate from source_system, which is where the name/pack/photo came from — '
  'a barcode is a fact and carries no licence of its own.';

-- The thirteen rows that already have one: 171's, which came from OFF with the rest
-- of the row. Anything else with a barcode predates the distinction.
update public.catalogue_master
   set barcode_source = case
                          when source_system = 'openfoodfacts' then 'openfoodfacts'
                          else 'import'
                        end
 where barcode is not null
   and barcode_source is null;

/* A barcode without a source is a number nobody can audit, and a source without a
 * barcode is a note about nothing. Both halves or neither. */
alter table public.catalogue_master
  drop constraint if exists catalogue_master_barcode_source_ck;
alter table public.catalogue_master
  add constraint catalogue_master_barcode_source_ck check (
    (barcode is null) = (barcode_source is null)
    and (barcode_source is null or barcode_source in ('packet', 'openfoodfacts', 'import'))
  );

-- ── 2. A number that arrives with a row keeps the row's source ──────────────
/*
 * `catalogue_record_barcode()` (193) is the Open Food Facts ingest, and it knows
 * nothing about `barcode_source` — it was written before the column existed. With
 * the constraint above in place, every row that ingest creates would fail on the
 * next import, and the failure would name a constraint nobody at the ingest has
 * heard of.
 *
 * So the provenance is derived where it is obvious: a barcode that arrives with an
 * imported row came from wherever that row came from. `attach_master_barcode()`
 * always sets the column itself (including 'packet', which nothing can derive), and
 * the constraint stays as the second line — an `update` that blanks the source on a
 * row that keeps its barcode is still refused.
 */
create or replace function public.catalogue_master_barcode_source()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.barcode is not null and new.barcode_source is null then
    new.barcode_source := case
                            when new.source_system = 'openfoodfacts' then 'openfoodfacts'
                            else 'import'
                          end;
  end if;
  return new;
end;
$$;

comment on function public.catalogue_master_barcode_source() is
  'Derives barcode_source for rows that arrive with one already (193''s ingest writes '
  'barcodes and has no opinion about where they came from). attach_master_barcode() '
  'sets it explicitly instead — nothing can derive "a person read it off the carton".';

drop trigger if exists trg_catalogue_master_barcode_source on public.catalogue_master;
create trigger trg_catalogue_master_barcode_source
  before insert or update of barcode, source_system on public.catalogue_master
  for each row execute function public.catalogue_master_barcode_source();

-- ── 3. The writer ───────────────────────────────────────────────────────────
/*
 * Attach a packet to a row we already stock.
 *
 * The catalogue is curated first and imported second: a row's name, pack size and
 * price are ours, and a barcode lookup must not create a second row beside it. So
 * this takes the *SKU*, not the product name — the caller decides which row, and
 * the function's job is to refuse every way that decision can be wrong.
 */
create or replace function public.attach_master_barcode(
  p_sku        text,
  p_barcode    text,
  p_source     text,
  p_source_url text default null
)
returns table (master_sku text, gtin14 text, attached boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gtin   text := public.gtin14(p_barcode);
  v_row    public.catalogue_master%rowtype;
  v_holder public.catalogue_master%rowtype;
begin
  if v_gtin is null then
    raise exception 'attach_master_barcode: % is not a valid GTIN (length or check digit)', p_barcode
      using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('packet', 'openfoodfacts', 'import') then
    raise exception 'attach_master_barcode: source must be packet, openfoodfacts or import (got %)', p_source
      using errcode = '22023';
  end if;
  /* A looked-up number has a page behind it. Without the URL the next person cannot
   * check the number, and "we think it is this" is how a catalogue gets two Brinjals. */
  if p_source = 'openfoodfacts' and nullif(btrim(p_source_url), '') is null then
    raise exception 'attach_master_barcode: an openfoodfacts source needs p_source_url'
      using errcode = '22023';
  end if;

  select * into v_row from public.catalogue_master m where m.sku = p_sku;
  if not found then
    raise exception 'attach_master_barcode: no catalogue row with sku %', p_sku
      using errcode = 'P0002';
  end if;

  /* Re-pointing a row at a different packet is how a curated product silently
   * becomes a different product. A correction is an operator decision, not a
   * side effect of a look-up. */
  if v_row.barcode is not null and v_row.barcode <> v_gtin then
    raise exception 'attach_master_barcode: % already claims % (asked for %)',
      p_sku, v_row.barcode, v_gtin using errcode = '23505';
  end if;

  select * into v_holder from public.catalogue_master m where m.barcode = v_gtin;
  if found and v_holder.sku <> p_sku then
    raise exception 'attach_master_barcode: % is already on %, not %',
      v_gtin, v_holder.sku, p_sku using errcode = '23505';
  end if;

  if v_row.barcode is not null then
    -- Already attached to this packet and this row: an idempotent no-op, so a
    -- migration or an ingest can be re-run without a second write.
    return query select p_sku, v_gtin, false;
    return;
  end if;

  update public.catalogue_master m
     set barcode        = v_gtin,
         barcode_source = p_source,
         source_url     = coalesce(nullif(btrim(p_source_url), ''), m.source_url),
         updated_at     = now()
   where m.sku = p_sku;

  return query select p_sku, v_gtin, true;
end;
$$;

comment on function public.attach_master_barcode(text, text, text, text) is
  'Attach a GTIN to an existing catalogue row (service role). Refuses invalid check '
  'digits, a packet another row already claims, a look-up with no source URL, and '
  're-pointing a row at a different packet. Idempotent.';

revoke all on function public.attach_master_barcode(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.attach_master_barcode(text, text, text, text)
  to service_role;

-- ── 4. The first row filled this way ────────────────────────────────────────
/*
 * Sting Energy, 250 ml. Our row is `BEV-STING-250` — curated: our name, our ₹20
 * price, our category, no OFF credit anywhere on it. The packet's number is
 * `8902080000227`, read off Open Food Facts' record for "Sting Energy, 250 ml,
 * PepsiCo"; it is the only Sting entry at that size in the Indian dataset, and the
 * quantity matches ours exactly, which is the check that matters — a 330 ml or
 * 500 ml code on a 250 ml row is a wrong price for a right-looking scan.
 *
 * Attached through the function above, not by `update`, so the same four refusals
 * apply to this row as to every later one.
 */
do $$
declare
  v_attached boolean;
begin
  select attached into v_attached from public.attach_master_barcode(
    'BEV-STING-250',
    '8902080000227',
    'openfoodfacts',
    'https://world.openfoodfacts.org/product/8902080000227'
  );
  raise notice '196: Sting 250 ml barcode attached = %', coalesce(v_attached, false);
exception
  when others then
    /* A fresh database runs this file before the beverage seeds in a broken build;
     * a deployed one already has the row. Either way the failure of *this* step must
     * not hide the function above, which is the part every later ingest needs. */
    raise notice '196: BEV-STING-250 not attached (%): %', sqlstate, sqlerrm;
end $$;
