-- ============================================================================
-- 097_product_photo_attachment.sql — a product's photo is a registered asset
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- 095 built the registry and the gateway filled it: every merchant photo now has
-- a `media_assets` row with a sha256, a provider, a visibility and a retention
-- date. Nothing yet *used* one. `store_products` had no way to say "this is the
-- picture of this product", so the app could upload a photo and forget it the
-- moment the screen unmounted.
--
-- The obvious shortcut — an `image_url text` column — is the one this schema
-- exists to prevent. A URL is not a reference to anything: it survives the asset
-- being purged, rejected or moved to another provider, and the row then points at
-- a 404 that no query can see. So the column is a foreign key to `media_assets`,
-- and everything else follows from that.
--
-- WHAT IS ENFORCED, AND WHERE
-- ---------------------------
-- Two layers, because they answer different questions:
--
--   1. `attach_store_product_photo()` — the client-facing path. Returns precise,
--      actionable error codes (`ASSET_NOT_READY`, `NOT_STORE_OWNER`, …) and
--      writes the audit row. This is what the app calls.
--
--   2. `store_products_photo_guard()` — a BEFORE trigger on the table. The RPC
--      is a convenience; the trigger is the law. A merchant's UPDATE on
--      `store_products` can still touch this column by hand (the existing RLS
--      lets an owner update their own row), so a rule that only lived in the RPC
--      would be a rule nobody has to obey. The trigger therefore applies to
--      service_role too: these are facts about the data, not about the caller.
--
-- THE FIVE FACTS THE TRIGGER INSISTS ON
-- -------------------------------------
--   ready         a quarantined or rejected asset may not be published
--   product_image a shop logo is not a product photo
--   public        a private-namespace asset may never be served from a CDN
--   same owner    the asset's owner must be the store's merchant
--   same product  when the upload named an entity, it must be THIS product
--
-- The last one is what stops the classic mix-up: two photos uploaded seconds
-- apart, attached to the wrong two rows, discovered by a customer.
--
-- SAFETY
-- ------
-- Additive only. One nullable column, one index, one widened CHECK on an append-only
-- log table (no rows are touched), two functions, one trigger, one view. Nothing
-- is dropped except a constraint that is immediately recreated wider.
-- ============================================================================

-- ════════════════════════════════════════════════════════════════════════════
-- 1. The link
-- ════════════════════════════════════════════════════════════════════════════

alter table public.store_products
  add column if not exists primary_image_asset_id uuid
    references public.media_assets (id) on delete set null;

comment on column public.store_products.primary_image_asset_id is
  'The registered asset that is this product''s photo. FK, not a URL: a URL outlives a purge and 404s silently. NULL = no photo (the card falls back to bundled pack art).';

/*
 * Partial index: the read path that matters is "photos for these store products",
 * and the vast majority of rows have none.
 */
create index if not exists store_products_primary_image_idx
  on public.store_products (primary_image_asset_id)
  where primary_image_asset_id is not null;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. The audit vocabulary grows by two words
-- ════════════════════════════════════════════════════════════════════════════
/*
 * `media_access_logs` recorded minting and confirms. Attaching a photo to a
 * product is the moment an asset becomes *public surface* — a customer's home
 * grid now shows it — and that is exactly the kind of change an audit trail is
 * for. Widening the CHECK is additive: existing rows already satisfy the wider
 * set, so nothing is rewritten.
 */
alter table public.media_access_logs
  drop constraint if exists media_access_logs_action_check;

alter table public.media_access_logs
  add constraint media_access_logs_action_check
  check (action in ('signed_read', 'download', 'upload_init', 'confirm', 'attach', 'detach'));

-- ════════════════════════════════════════════════════════════════════════════
-- 3. The guard — the actual rule
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.store_products_photo_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_asset public.media_assets%rowtype;
  v_store_owner uuid;
  v_catalogue_product uuid;
begin
  /*
   * Only a *change* matters. On INSERT there is no OLD, so the comparison is
   * guarded by TG_OP — referencing OLD in an INSERT trigger raises "record old is
   * not assigned yet", and a guard that throws on every insert would break the
   * catalogue import.
   */
  if tg_op = 'UPDATE'
     and new.primary_image_asset_id is not distinct from old.primary_image_asset_id then
    return new;
  end if;

  /* Detaching is always allowed; nothing can be published by clearing a column. */
  if new.primary_image_asset_id is null then
    return new;
  end if;

  select * into v_asset from public.media_assets where id = new.primary_image_asset_id;
  if not found then
    raise exception 'ASSET_NOT_FOUND: no media asset %', new.primary_image_asset_id
      using errcode = '23503';
  end if;

  if v_asset.status <> 'ready' then
    raise exception 'ASSET_NOT_READY: asset % is %, not ready', v_asset.id, v_asset.status
      using errcode = '22023';
  end if;

  if v_asset.purpose <> 'product_image' then
    raise exception 'ASSET_PURPOSE_MISMATCH: asset % is a %, not a product_image', v_asset.id, v_asset.purpose
      using errcode = '22023';
  end if;

  /*
   * Namespace/visibility: a product photo is served from the catalogue CDN, so a
   * private asset here would be a row that cannot legally be rendered. The 095
   * CHECK already keeps private namespaces private; this keeps them out of the
   * product grid as well.
   */
  if v_asset.visibility <> 'public' or v_asset.namespace <> 'catalog' then
    raise exception 'ASSET_NOT_PUBLIC: asset % is % / %, which may not be served on a product card',
      v_asset.id, v_asset.namespace, v_asset.visibility
      using errcode = '22023';
  end if;

  /* Whose store is this row, and who owns the asset? */
  select m.owner_user_id, sp2.product_id
    into v_store_owner, v_catalogue_product
  from public.store_products sp2
  join public.stores s on s.id = sp2.store_id
  join public.merchants m on m.id = s.merchant_id
  where sp2.id = new.id;

  /*
   * `owner_erased_at` is set when a profile was deleted and the asset became a
   * tombstone. Such an asset has no owner, and attaching it would publish a photo
   * of a person who asked to be forgotten.
   */
  if v_asset.owner_user_id is null then
    raise exception 'ASSET_OWNER_ERASED: asset % has no owner and may not be attached', v_asset.id
      using errcode = '22023';
  end if;

  if v_store_owner is null or v_asset.owner_user_id <> v_store_owner then
    raise exception 'ASSET_NOT_STORE_OWNERS: asset % belongs to %, store belongs to %',
      v_asset.id, v_asset.owner_user_id, v_store_owner
      using errcode = '42501';
  end if;

  if v_asset.entity_type is not null and v_asset.entity_type <> 'product' then
    raise exception 'ASSET_ENTITY_MISMATCH: asset % is attached to a %', v_asset.id, v_asset.entity_type
      using errcode = '22023';
  end if;

  if v_asset.entity_id is not null and v_asset.entity_id <> v_catalogue_product then
    raise exception 'ASSET_ENTITY_MISMATCH: asset % was uploaded for product %, row is product %',
      v_asset.id, v_asset.entity_id, v_catalogue_product
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists store_products_photo_guard on public.store_products;
create trigger store_products_photo_guard
  before insert or update on public.store_products
  for each row execute function public.store_products_photo_guard();

/* Trigger functions are not client API. */
revoke all on function public.store_products_photo_guard() from public, anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. The client-facing path
-- ════════════════════════════════════════════════════════════════════════════

/*
 * `attach_store_product_photo` is deliberately thin: it checks *who is asking*
 * (the trigger cannot, because it must stay true for service_role too), then
 * defers the facts about the asset to the trigger by doing a plain UPDATE.
 *
 * Calling it twice with the same asset is not an error — the app may retry a
 * confirm that already succeeded. The audit row is only written when something
 * actually changed.
 */
create or replace function public.attach_store_product_photo(
  p_store_product_id uuid,
  p_asset_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_store_owner uuid;
  v_before uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED: sign in to attach a photo' using errcode = '28000';
  end if;

  select m.owner_user_id
    into v_store_owner
  from public.store_products sp
  join public.stores s on s.id = sp.store_id
  join public.merchants m on m.id = s.merchant_id
  where sp.id = p_store_product_id;

  if not found then
    raise exception 'STORE_PRODUCT_NOT_FOUND: no store product %', p_store_product_id
      using errcode = 'P0002';
  end if;

  if v_store_owner is distinct from v_uid and not public.is_admin() then
    raise exception 'NOT_STORE_OWNER: this product belongs to another merchant'
      using errcode = '42501';
  end if;

  select primary_image_asset_id into v_before
  from public.store_products where id = p_store_product_id;

  if v_before is not distinct from p_asset_id then
    return p_asset_id;
  end if;

  update public.store_products
     set primary_image_asset_id = p_asset_id,
         updated_at = now()
   where id = p_store_product_id;

  insert into public.media_access_logs (asset_id, accessed_by_user_id, action)
  values (p_asset_id, v_uid, 'attach');

  return p_asset_id;
end;
$$;

create or replace function public.detach_store_product_photo(p_store_product_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_store_owner uuid;
  v_before uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED: sign in to remove a photo' using errcode = '28000';
  end if;

  select m.owner_user_id into v_store_owner
  from public.store_products sp
  join public.stores s on s.id = sp.store_id
  join public.merchants m on m.id = s.merchant_id
  where sp.id = p_store_product_id;

  if not found then
    raise exception 'STORE_PRODUCT_NOT_FOUND: no store product %', p_store_product_id
      using errcode = 'P0002';
  end if;

  if v_store_owner is distinct from v_uid and not public.is_admin() then
    raise exception 'NOT_STORE_OWNER: this product belongs to another merchant'
      using errcode = '42501';
  end if;

  select primary_image_asset_id into v_before
  from public.store_products where id = p_store_product_id;

  if v_before is null then
    return;
  end if;

  update public.store_products
     set primary_image_asset_id = null,
         updated_at = now()
   where id = p_store_product_id;

  insert into public.media_access_logs (asset_id, accessed_by_user_id, action)
  values (v_before, v_uid, 'detach');
end;
$$;

/*
 * Postgres grants EXECUTE on a new function to PUBLIC, so a function that only
 * revokes from `anon` stays callable by everyone. Revoke first, then grant.
 */
revoke all on function public.attach_store_product_photo(uuid, uuid) from public, anon;
revoke all on function public.detach_store_product_photo(uuid) from public, anon;
grant execute on function public.attach_store_product_photo(uuid, uuid) to authenticated, service_role;
grant execute on function public.detach_store_product_photo(uuid) to authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- 5. The read path
-- ════════════════════════════════════════════════════════════════════════════
/*
 * A view, not a denormalised column, and not a URL: the client asks for the
 * object key and mints the URL it is allowed to have. `security_invoker = true`
 * means the caller's own RLS applies to both tables — a customer sees photos of
 * products they may see, a merchant sees their own, and nothing here widens a
 * policy that already exists.
 *
 * `ready` is filtered here rather than left to the client: a purged or rejected
 * asset must degrade to "no photo" so the card falls back to bundled pack art
 * instead of rendering a broken image.
 */
create or replace view public.store_product_photos
with (security_invoker = true) as
select
  sp.id            as store_product_id,
  sp.store_id      as store_id,
  ma.id            as asset_id,
  ma.bucket_name   as bucket_name,
  ma.object_key    as object_key,
  ma.width_px      as width_px,
  ma.height_px     as height_px
from public.store_products sp
join public.media_assets ma on ma.id = sp.primary_image_asset_id
where ma.status = 'ready';

comment on view public.store_product_photos is
  'Product photo pointers: object keys, never URLs. security_invoker, so the caller''s RLS decides which rows exist; only `ready` assets appear, so a purged photo degrades to bundled art instead of a broken tile.';

revoke all on public.store_product_photos from public, anon, authenticated;
grant select on public.store_product_photos to anon, authenticated, service_role;
