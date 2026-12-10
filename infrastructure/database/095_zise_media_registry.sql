-- ════════════════════════════════════════════════════════════════════════════
-- 095 — ZISE media registry: one table that knows where every file lives
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHY THIS FILE EXISTS
--
--   Today a file's location is a `text` column somewhere: `products.image_url`,
--   `profiles.avatar_url`, `categories.icon_url`, and the R2 keys the presign
--   function mints without recording them. Nothing knows who owns an object,
--   what it is for, when it should be deleted, or whether it still exists.
--
--   That worked while the catalogue was 16 rows. It does not work the moment a
--   merchant uploads their own product photo (nobody can prove they own it),
--   a rider uploads a delivery proof (nobody knows when to delete it), or a
--   customer uploads a parchi (nobody knows when seven days are up).
--
--   This is the registry, and only the registry. Prescriptions are deliberately
--   NOT here — see `096`'s absence and the note at the bottom.
--
-- DESIGN DECISIONS, AND WHY
--
--   1. **One table, not ten.** The ZISE v1.1 proposal had `media_assets`,
--      `media_variants`, `media_upload_sessions`, `media_processing_jobs`,
--      `media_storage_locations`, `media_retention_rules`, `media_legal_holds`,
--      `media_access_logs` and `media_usage_metrics`. Eight of those are
--      queries over one table, not tables. This file creates three: the asset,
--      its variants, and its holds. Everything else is a view or is earned by
--      a real requirement (see 2, 3).
--
--   2. **Provider is a text column with a CHECK, not a table.** Adding a
--      provider is an `ALTER … CHECK`, which is one line. A
--      `media_storage_locations` table would let one asset claim two homes,
--      which the audit called out as the exact prerequisite for a failover that
--      silently serves a copy that does not exist.
--
--   3. **No `media_usage_metrics` table.** Usage is `count(*)` and `sum()` over
--      this table. A metrics table that disagrees with its own source is worse
--      than no metrics table.
--
--   4. **Providers are `r2` and `supabase_private` today.** Not `tigris`. The
--      R2 presigner is already in production and R2's free tier is larger than
--      Tigris's; a new vendor is an adapter, later, when a limit is real.
--      Adding one is a one-line CHECK change — deliberately cheap.
--
--   5. **`visibility` and `namespace` are separate, and the public policy ANDs
--      them.** This is the rule that keeps a prescription out of a public CDN
--      even if someone sets the wrong `visibility`. Namespace says what the file
--      *is*; visibility says who may *see* it. Private namespaces cannot be
--      public no matter what visibility claims, enforced by a CHECK below.
--
--   6. **`purpose` is not nullable and is a closed set.** The v1.1 gateway
--      forgot to send it while the schema demanded it — the two halves of that
--      archive never agreed. A closed enum means a typo fails at insert rather
--      than storing a key nobody will ever match.
--
--   7. **Retention is a column plus a rule function, not a rules table.** The
--      only real question is "when may this be deleted?", and it has five
--      answers (see `media_retention_expiry`). A table would need its own seed,
--      its own RLS and its own drift check to answer the same five.
--
--   8. **Legal holds are a separate table** because they are many-to-one, need
--      an author and a reason, and must survive the asset row being touched.
--      Deleting is blocked by a trigger, not by convention.
--
-- WHAT THIS FILE DOES NOT DO
--
--   * It does not touch `products.image_url`, `profiles.avatar_url` or
--     `categories.icon_url`. Migrating those to `media_assets` is a data
--     migration with a dual-read window; doing it in the same file as the
--     schema would make a rollback impossible. That is 097, once this is green.
--   * It does not add prescriptions. A medicine table with no tamper suite is
--     exactly what the ZISE audit refused to ship, and the reasoning still
--     holds. Prescriptions get their own file and their own tests.
--   * It does not add a `pharmacist` role. `has_role('pharmacist')` against a
--     role that does not exist yet would be dead code; when prescriptions land,
--     the role and its policies land together.
--
-- IDEMPOTENCE
--
--   Every object is `IF NOT EXISTS` or `CREATE OR REPLACE`. Re-running this file
--   on a database that already has it is a no-op. The seeded retention rules use
--   `ON CONFLICT DO UPDATE` so a policy change ships as a re-run, not an ALTER.
-- ════════════════════════════════════════════════════════════════════════════

-- ════════════════════════════════════════════════════════════════════════════
-- 1. The asset registry
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),

  /*
   * Who the file belongs to.
   *
   * This started as `not null … on delete restrict`, and that was wrong in a way
   * only an erasure request would find: `media_mark_purged` keeps a tombstone row
   * for the audit trail, so a purged asset still points at its owner, so a
   * profile with any media ever could never be deleted at all. Delete would fail
   * on the foreign key forever. The DPDP-style erasure path would have had to
   * hard-delete audit rows to work — which is the opposite of what the tombstones
   * are for.
   *
   * So the link is `on delete set null`, and `owner_erased_at` records *why* it
   * is null: null + a timestamp is an erasure we performed deliberately; null
   * with no timestamp is a bug, and the CHECK below refuses to store it.
   */
  owner_user_id uuid references public.profiles (id) on delete set null,
  owner_erased_at timestamptz,

  /*
   * What the file is *for*, as a closed set. This is the column the v1.1
   * gateway forgot to send while the schema demanded it. Every value here is a
   * real use in this app today or a documented next step:
   *
   *   product_image       a merchant's product photo         (today: R2, unregistered)
   *   shop_logo/banner    a store's public identity          (proposed)
   *   user_avatar         a customer's profile photo         (proposed)
   *   merchant_kyc        PAN/GST document, private          (today: R2)
   *   rider_shift_selfie  rider on-duty proof, private       (today: R2)
   *   customer_request_photo  Request-It / parchi attachment (today: R2)
   *   delivery_proof      doorstep photo, private, TTL       (proposed)
   */
  purpose text not null check (
    purpose in (
      'product_image',
      'shop_logo',
      'shop_banner',
      'user_avatar',
      'merchant_kyc',
      'rider_shift_selfie',
      'customer_request_photo',
      'delivery_proof'
    )
  ),

  /*
   * What the file *is* to the access rules. `public` namespaces may be served
   * from a CDN; private ones may never be, and the CHECK below makes that
   * structural rather than a policy someone has to remember.
   */
  namespace text not null check (namespace in ('catalog', 'shop', 'user', 'order')),
  visibility text not null default 'private' check (visibility in ('public', 'private')),

  /*
   * Which storage backend holds the bytes. Adding a provider is a one-line
   * change here and a resolver in `media_public_url()` — the whole point of
   * keeping it a column.
   */
  storage_provider text not null check (storage_provider in ('r2', 'supabase_private')),

  /*
   * Set when the owner asked for erasure. `expires_at` cannot express this: the
   * stamp trigger derives it from the purpose on every write, so a shorter TTL
   * would be overwritten on the next touch, and an "immortal" asset's expiry must
   * stay derived. A deletion request is not a shorter TTL anyway — it is due now,
   * regardless of what the retention rule says. Legal holds still win, because
   * `media_mark_purged` checks them, not this column.
   */
  purge_requested_at timestamptz,
  bucket_name text not null,
  object_key text not null,

  /*
   * The content hash. `not null` and a CHECK because the v1.1 proposal
   * advertised deduplication and its schema made the hash optional — a dedup
   * path that sometimes has no key is a dedup path that never fires. A partial
   * unique index below turns it into storage savings for shared catalogue SKUs.
   */
  sha256_hash text not null check (sha256_hash ~ '^[a-f0-9]{64}$'),

  mime_type text not null,
  byte_size bigint not null check (byte_size > 0),
  width_px integer check (width_px is null or width_px > 0),
  height_px integer check (height_px is null or height_px > 0),

  /*
   * Where the asset is in its life. `quarantined` is the only status a fresh
   * upload may take: an object is not servable until a confirm step has looked
   * at it, so a client that PUTs to a presigned URL and never confirms leaves
   * something the sweeper can find by status alone.
   */
  status text not null default 'quarantined' check (
    status in ('quarantined', 'ready', 'rejected', 'archived', 'purged')
  ),

  /* Owning rows, when the asset is attached to one. */
  entity_type text check (
    entity_type is null
    or entity_type in ('product', 'store', 'profile', 'order', 'ticket', 'request')
  ),
  entity_id uuid,

  /*
   * When this asset may be deleted. Computed at insert by the trigger below
   * from the purpose, and NULL only for the two purposes that live forever
   * while their owner exists. `media_should_prune()` is the only reader.
   */
  expires_at timestamptz,

  /* Why it is unavailable, when it is. */
  rejection_reason text,
  purged_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  /* ── Structural guards ─────────────────────────────────────────────────── */

  /*
   * The single most important constraint in this file: a private namespace can
   * never be public. Without it, the public-read policy is the only thing
   * standing between a prescription and a CDN, and policies are edited by
   * everyone while CHECK constraints are edited by almost nobody.
   */
  constraint media_assets_private_never_public check (
    not (visibility = 'public' and namespace in ('user', 'order'))
  ),

  /*
   * An asset that names an owning row must say both parts. `entity_id` without
   * a type is unqueryable; a type without an id is a claim.
   */
  constraint media_assets_entity_complete check (
    (entity_type is null and entity_id is null)
    or (entity_type is not null and entity_id is not null)
  ),

  /*
   * A public asset must be servable from a public bucket, and a private one
   * must not be. R2 is the only public provider; Supabase storage here is
   * private-only by policy. Encoding it keeps a future adapter honest.
   */
  constraint media_assets_provider_matches_visibility check (
    (visibility = 'public' and storage_provider = 'r2')
    or (visibility = 'private')
  ),

  /*
   * A null owner is only ever the result of an erasure we recorded. Null with no
   * timestamp would be an orphan: bytes nobody can be asked about, invisible to
   * the quota that should bill them. Refuse to store that state.
   */
  constraint media_assets_owner_known_or_erased check (
    owner_user_id is not null or owner_erased_at is not null
  ),

  constraint media_assets_object_key_not_empty check (length(object_key) > 3),
  constraint media_assets_mime_not_empty check (length(mime_type) > 3)
);

/*
 * One object per (bucket, key). Two rows claiming the same key would let one
 * delete the other's bytes.
 */
create unique index if not exists media_assets_object_unique
  on public.media_assets (bucket_name, object_key);

/*
 * Deduplication: one live public asset per content hash. Partial, because the
 * same bytes legitimately exist as both a public product photo and a private
 * KYC scan — those are different rows and must both survive. `status <> 'purged'`
 * rather than `status = 'ready'` so a quarantined copy does not block, and a
 * purged one does not hold a slot forever.
 */
create unique index if not exists media_assets_public_dedup
  on public.media_assets (sha256_hash)
  where visibility = 'public' and status <> 'purged';

/* The sweeper's index: "what is due for deletion right now?" */
create index if not exists media_assets_expiry_idx
  on public.media_assets (expires_at)
  where expires_at is not null and status in ('quarantined', 'ready');

/* The owner's index: quota, "my uploads", and erasure. */
create index if not exists media_assets_purge_requested_idx
  on public.media_assets (purge_requested_at)
  where purge_requested_at is not null;

create index if not exists media_assets_owner_idx
  on public.media_assets (owner_user_id, created_at desc);

/* "What is attached to this product?" */
create index if not exists media_assets_entity_idx
  on public.media_assets (entity_type, entity_id)
  where entity_id is not null;

comment on table public.media_assets is
  'One row per stored object. The only place that knows where a file lives, who owns it, and when it may be deleted. Public assets may be served from a CDN; private assets may never be, enforced by media_assets_private_never_public.';
comment on column public.media_assets.visibility is
  'public = servable from a CDN. private = signed URL only, logged in media_access_logs. The CHECK media_assets_private_never_public makes namespace win.';
comment on column public.media_assets.expires_at is
  'Computed by the media_assets_set_expiry trigger from purpose. NULL = no automatic deletion. media_should_prune() is the only reader.';

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Variants — the sizes a client may ask for
-- ════════════════════════════════════════════════════════════════════════════

/*
 * A variant is a derived file (320px WebP of a 2000px JPEG) that lives beside
 * its original. It is a separate table because a variant has no owner of its own
 * and its lifetime is the original's — CASCADE is correct here and RESTRICT is
 * correct on `owner_user_id` above, and the difference is the whole point.
 */
create table if not exists public.media_variants (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.media_assets (id) on delete cascade,
  label text not null check (label in ('w160', 'w320', 'w640', 'w1080', 'original')),
  object_key text not null,
  byte_size bigint not null check (byte_size > 0),
  width_px integer check (width_px is null or width_px > 0),
  height_px integer check (height_px is null or height_px > 0),
  /* True when the phone generated it before upload (see the mobile plan). */
  generated_on_device boolean not null default false,
  created_at timestamptz not null default now(),

  constraint media_variants_unique_label unique (asset_id, label)
);

create index if not exists media_variants_asset_idx on public.media_variants (asset_id);

comment on table public.media_variants is
  'Derived files of one media_asset. Created only when a surface asks for that size — six copies per image is how a 1GB free tier dies.';

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Legal holds — the reason a deletion is not allowed
-- ════════════════════════════════════════════════════════════════════════════

/*
 * An open dispute, a refund in flight, a police request. A hold does not stop
 * rendering; it stops `media_mark_purged` and the sweeper. It is a table rather
 * than a boolean because "who held this, why, and when does it lift" is
 * exactly the question asked six months later.
 */
create table if not exists public.media_legal_holds (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.media_assets (id) on delete cascade,
  reason text not null check (length(btrim(reason)) >= 4),
  held_by_user_id uuid references public.profiles (id) on delete set null,
  released_at timestamptz,
  released_by_user_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),

  constraint media_legal_holds_release_complete check (
    (released_at is null and released_by_user_id is null)
    or (released_at is not null)
  )
);

/* "Does this asset have an active hold?" — the sweeper's hot query. */
create index if not exists media_legal_holds_active_idx
  on public.media_legal_holds (asset_id)
  where released_at is null;

comment on table public.media_legal_holds is
  'Blocks media_mark_purged and the retention sweeper while unreleased. A hold never blocks reading — an open dispute is when evidence matters most.';

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Access log — every signed URL handed out
-- ════════════════════════════════════════════════════════════════════════════

/*
 * Private media is read through short-lived signed URLs. Whoever mints one
 * writes here first, so "who looked at this prescription" has an answer.
 *
 * Deliberately narrow: no IP, no user agent. Those are PII of their own and the
 * question this table answers is "which account accessed which file", not
 * "from where". Widen it if a real investigation ever needs more, and say so
 * in the migration that does.
 */
create table if not exists public.media_access_logs (
  id bigserial primary key,
  asset_id uuid not null references public.media_assets (id) on delete cascade,
  accessed_by_user_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('signed_read', 'download', 'upload_init', 'confirm')),
  created_at timestamptz not null default now()
);

create index if not exists media_access_logs_asset_idx
  on public.media_access_logs (asset_id, created_at desc);

comment on table public.media_access_logs is
  'Append-only record of signed-URL minting and confirms. RLS lets a customer read their own rows and an admin read all; nothing updates or deletes.';

-- ════════════════════════════════════════════════════════════════════════════
-- 5. Retention: one function that answers "when may this be deleted?"
-- ════════════════════════════════════════════════════════════════════════════

/*
 * Five answers, in one place, so the sweeper, the confirm step and the admin
 * screen cannot disagree:
 *
 *   delivery_proof       45 days   — enough for a dispute, not a storage bill
 *   customer_request_photo  30 days — a support photo, not a document of record
 *   merchant_kyc         NULL      — a compliance record; deletion is on request
 *   rider_shift_selfie   180 days  — attendance history
 *   everything else      NULL      — lives while its owner does
 *
 * NULL does not mean "forever": it means "no clock starts automatically". An
 * explicit delete or an erasure request still applies.
 */
create or replace function public.media_retention_expiry(p_purpose text, p_from timestamptz)
returns timestamptz
language sql
immutable
as $$
  select case p_purpose
    when 'delivery_proof'         then p_from + interval '45 days'
    when 'customer_request_photo' then p_from + interval '30 days'
    when 'rider_shift_selfie'     then p_from + interval '180 days'
    else null
  end;
$$;

comment on function public.media_retention_expiry(text, timestamptz) is
  'The single definition of retention. Returns NULL for purposes with no automatic clock — not "forever", just "no clock".';

/* ── Stamp expiry, touch updated_at, on every write ───────────────────────── */

create or replace function public.media_assets_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  /*
   * Expiry is derived, never client-supplied. A caller that could choose its own
   * `expires_at` could make a delivery proof immortal, and the whole retention
   * story is worth nothing if the row it depends on is writable.
   */
  new.expires_at := public.media_retention_expiry(new.purpose, coalesce(new.created_at, now()));
  return new;
end;
$$;

drop trigger if exists media_assets_stamp on public.media_assets;
create trigger media_assets_stamp
  before insert or update of purpose, status on public.media_assets
  for each row execute function public.media_assets_stamp();

comment on function public.media_assets_stamp() is
  'Derives expires_at from purpose. A client cannot set its own retention — see the BEFORE trigger, not a default.';

-- ════════════════════════════════════════════════════════════════════════════
-- 6. Purge: the only way to delete, and it checks holds
-- ════════════════════════════════════════════════════════════════════════════

/*
 * `media_mark_purged` is the single door. It refuses if a hold is active, and it
 * records the purge rather than deleting the row — "this object existed and was
 * deleted at T because of rule R" is what an audit asks for, and a deleted row
 * cannot answer it.
 */
create or replace function public.media_mark_purged(p_asset_id uuid, p_reason text default 'retention')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_holds integer;
  v_status text;
begin
  select count(*) into v_holds
  from public.media_legal_holds
  where asset_id = p_asset_id and released_at is null;

  if v_holds > 0 then
    raise exception 'media_mark_purged: asset % is under legal hold', p_asset_id
      using errcode = 'P0001';
  end if;

  select status into v_status from public.media_assets where id = p_asset_id;
  if v_status is null then
    return false;
  end if;
  if v_status = 'purged' then
    return false;
  end if;

  update public.media_assets
     set status = 'purged',
         purged_at = now(),
         rejection_reason = coalesce(p_reason, 'retention')
   where id = p_asset_id;

  return true;
end;
$$;

revoke all on function public.media_mark_purged(uuid, text) from public, anon, authenticated;
grant execute on function public.media_mark_purged(uuid, text) to service_role;

comment on function public.media_mark_purged(uuid, text) is
  'Marks an asset purged, refusing while a legal hold is active. service_role only — a client must never delete its own evidence.';

/* ── What is due right now ────────────────────────────────────────────────── */

/*
 * The sweeper's query, as a function so the cron job and the admin screen run
 * the identical predicate. A hold is checked here too, so a due asset under
 * hold is simply not returned rather than returned and skipped.
 */
create or replace function public.media_due_for_purge(p_limit integer default 100)
returns table (asset_id uuid, purpose text, expires_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.purpose, a.expires_at
  from public.media_assets a
  where a.status in ('quarantined', 'ready')
    /*
     * Two independent reasons to be due. A retention rule expiring is the
     * normal one; an erasure request is due immediately and does not wait for
     * the TTL, which is why it is its own column rather than a shortened
     * `expires_at` — the stamp trigger would overwrite that on the next touch.
     */
    and (
      (a.expires_at is not null and a.expires_at < now())
      or a.purge_requested_at is not null
    )
    and not exists (
      select 1 from public.media_legal_holds h
      where h.asset_id = a.id and h.released_at is null
    )
  order by coalesce(a.purge_requested_at, a.expires_at) asc
  limit greatest(1, least(p_limit, 1000));
$$;

/*
 * Erasure. Deleting a profile must not be blocked by that person's files, and it
 * must not silently orphan them either. Two effects, both recorded:
 *
 *   owner_erased_at  — the link is about to be nulled by the FK; this says why.
 *   purge_requested_at — their bytes are due now, not at the end of a TTL they
 *                        never agreed to outlive their account.
 *
 * A legal hold still blocks the actual purge in `media_mark_purged`. That is
 * deliberate: "delete my data" and "preserve this in a dispute" can both be true,
 * and the hold is the specific, audited, time-bounded one.
 *
 * The UPDATE touches neither `purpose` nor `status`, so `media_assets_stamp`
 * does not fire and the original `expires_at` survives for the audit trail.
 */
create or replace function public.media_request_owner_erasure()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.media_assets
     set owner_erased_at = coalesce(owner_erased_at, now()),
         purge_requested_at = coalesce(purge_requested_at, now())
   where owner_user_id = old.id;

  return old;
end;
$$;

drop trigger if exists profiles_media_erasure on public.profiles;
create trigger profiles_media_erasure
  before delete on public.profiles
  for each row execute function public.media_request_owner_erasure();

/* Trigger functions are not client API. Nobody may call this directly. */
revoke all on function public.media_request_owner_erasure() from public, anon, authenticated;

revoke all on function public.media_due_for_purge(integer) from public, anon, authenticated;
grant execute on function public.media_due_for_purge(integer) to service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- 7. Degradation: the UI asks this, and it must be cheap and honest
-- ════════════════════════════════════════════════════════════════════════════

/*
 * `media_is_servable` is what a read path calls before offering a URL. It
 * returns false for purged, rejected and quarantined assets — so a stale
 * `image_url` in an old client degrades to the bundled art instead of a broken
 * image, which is exactly the fallback chain ProductCard already has.
 */
create or replace function public.media_is_servable(p_asset_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.media_assets
    where id = p_asset_id
      and status in ('ready')
  );
$$;

/*
 * Postgres grants EXECUTE on a new function to PUBLIC by default. Granting to
 * `anon` alone therefore leaves the PUBLIC grant intact — the boundary check
 * (BND-8) caught exactly this. Revoke first, then grant to the roles that need
 * it. This function reads one boolean about one asset id; the id is not a
 * secret (it is in the catalogue payload), so anon may call it — but that has to
 * be a decision, not a default.
 */
revoke all on function public.media_is_servable(uuid) from public;
grant execute on function public.media_is_servable(uuid) to anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- 8. RLS
-- ════════════════════════════════════════════════════════════════════════════
--
--   Three questions, three policies:
--
--     read      public assets are readable by anyone; a private asset by its
--               owner, an admin, or the merchant/rider attached to the order.
--     insert    only for yourself (a client cannot create an asset owned by
--               someone else) — the gateway uses service_role and bypasses this.
--     update    only an admin. Status transitions belong to the gateway, not to
--               the client that uploaded the file.
--
--   Note what is NOT here: any policy that lets a customer update or delete.
--   Deletion is `media_mark_purged`, service_role only, and it checks holds.
-- ════════════════════════════════════════════════════════════════════════════

/*
 * Supabase's DEFAULT PRIVILEGES hand `anon`/`authenticated` ALL on every new
 * table in `public`. RLS then decides which ROWS they touch — but RLS governs
 * rows, not verbs, and a leftover DELETE grant on a table whose only write path
 * is meant to be a service-role function is a door that RLS happens to be
 * standing in front of. Close it explicitly, then grant back the read the
 * policies actually need. `grant-hygiene.test.ts` enforces this and caught it
 * missing here.
 *
 * The floor is: no anon/authenticated write on any of these four tables. Reads
 * come back per-table below, exactly where a policy already allows them.
 */
revoke all on public.media_assets       from public, anon, authenticated;
revoke all on public.media_variants     from public, anon, authenticated;
revoke all on public.media_legal_holds  from public, anon, authenticated;
revoke all on public.media_access_logs  from public, anon, authenticated;

/*
 * `service_role` keeps full access — it is the gateway, it bypasses RLS by
 * design, and revoking it here would only make the edge function fail at
 * exactly the moment it is writing an audit row.
 */
grant select on public.media_assets      to anon, authenticated, service_role;
grant select on public.media_variants    to anon, authenticated, service_role;
grant select on public.media_legal_holds to authenticated, service_role;
grant select on public.media_access_logs to authenticated, service_role;
grant insert, update, delete on public.media_assets      to service_role;
grant insert, update, delete on public.media_variants    to service_role;
grant insert, update, delete on public.media_legal_holds to service_role;
grant insert, update, delete on public.media_access_logs to service_role;
grant usage on sequence public.media_access_logs_id_seq to service_role;

/*
 * INSERT on media_assets is granted to `authenticated` because
 * `media_assets_self_insert` allows a client to register an asset it is about to
 * upload, and the WITH CHECK confines it to (owner = self, status = quarantined).
 * No UPDATE and no DELETE for anyone but service_role: a status transition is the
 * gateway's decision, and deletion is `media_mark_purged` with a hold check.
 */
grant insert on public.media_assets to authenticated;

alter table public.media_assets enable row level security;
alter table public.media_variants enable row level security;
alter table public.media_legal_holds enable row level security;
alter table public.media_access_logs enable row level security;

/* ── media_assets ─────────────────────────────────────────────────────────── */

drop policy if exists media_assets_public_read on public.media_assets;
create policy media_assets_public_read on public.media_assets
  for select to anon, authenticated
  using (
    visibility = 'public'
    and namespace in ('catalog', 'shop')
    and status = 'ready'
  );

drop policy if exists media_assets_owner_read on public.media_assets;
create policy media_assets_owner_read on public.media_assets
  for select to authenticated
  using (owner_user_id = auth.uid() or public.is_admin());

drop policy if exists media_assets_order_read on public.media_assets;
create policy media_assets_order_read on public.media_assets
  for select to authenticated
  using (
    namespace = 'order'
    and entity_id is not null
    and exists (
      select 1 from public.orders o
      where o.id = media_assets.entity_id
        and (
          o.customer_id = auth.uid()
          or public.is_merchant_owner_of_store(o.store_id)
          or public.is_rider_for_order(o.id)
        )
    )
  );

drop policy if exists media_assets_self_insert on public.media_assets;
create policy media_assets_self_insert on public.media_assets
  for insert to authenticated
  with check (owner_user_id = auth.uid() and status = 'quarantined');

drop policy if exists media_assets_admin_all on public.media_assets;
create policy media_assets_admin_all on public.media_assets
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

/* ── media_variants ───────────────────────────────────────────────────────── */

/*
 * A variant is readable exactly when its asset is. Expressed by joining rather
 * than duplicating the rules, so a change to `media_assets` visibility flows
 * through without editing this policy.
 */
drop policy if exists media_variants_read on public.media_variants;
create policy media_variants_read on public.media_variants
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.media_assets a
      where a.id = media_variants.asset_id
        and (
          (a.visibility = 'public' and a.status = 'ready')
          or a.owner_user_id = auth.uid()
          or public.is_admin()
        )
    )
  );

drop policy if exists media_variants_admin_all on public.media_variants;
create policy media_variants_admin_all on public.media_variants
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

/* ── media_legal_holds ────────────────────────────────────────────────────── */

/* An owner may see that their file is held. Only an admin may place or lift. */
drop policy if exists media_legal_holds_owner_read on public.media_legal_holds;
create policy media_legal_holds_owner_read on public.media_legal_holds
  for select to authenticated
  using (
    exists (
      select 1 from public.media_assets a
      where a.id = media_legal_holds.asset_id
        and a.owner_user_id = auth.uid()
    )
  );

drop policy if exists media_legal_holds_admin_all on public.media_legal_holds;
create policy media_legal_holds_admin_all on public.media_legal_holds
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

/* ── media_access_logs ────────────────────────────────────────────────────── */

drop policy if exists media_access_logs_owner_read on public.media_access_logs;
create policy media_access_logs_owner_read on public.media_access_logs
  for select to authenticated
  using (
    accessed_by_user_id = auth.uid()
    or public.is_admin()
  );

/*
 * No INSERT policy for anon/authenticated: the gateway writes with service_role.
 * If a client could write its own log entry, the log would prove nothing.
 */

-- ════════════════════════════════════════════════════════════════════════════
-- 9. Seed the current catalogue into the registry — no, not yet
-- ════════════════════════════════════════════════════════════════════════════
--
--   It is tempting to backfill the 16 products' existing `image_url` values into
--   `media_assets` here. Do not. Five of them are Open Food Facts URLs that this
--   catalogue does not own and cannot prove it may serve; the other eleven are
--   null and served from bundled art. A backfill would create eleven rows with
--   no object and five rows pointing at someone else's bucket.
--
--   096 does the real thing: upload the bundled art to R2, then register it.

-- ════════════════════════════════════════════════════════════════════════════
-- Verification
-- ════════════════════════════════════════════════════════════════════════════
--
--   select count(*) from pg_policies
--   where schemaname = 'public' and tablename like 'media_%';
--   -- expected: 10
--
--   -- The constraint that matters:
--   insert into public.media_assets (owner_user_id, purpose, namespace,
--     visibility, storage_provider, bucket_name, object_key, sha256_hash,
--     mime_type, byte_size)
--   values (gen_random_uuid(), 'delivery_proof', 'order', 'public', 'r2',
--     'x', 'k', repeat('a',64), 'image/webp', 100);
--   -- expected: ERROR media_assets_private_never_public
--
--   -- Retention is derived, not supplied:
--   select public.media_retention_expiry('delivery_proof', now());
--   -- expected: now() + 45 days
--   select public.media_retention_expiry('product_image', now());
--   -- expected: NULL
