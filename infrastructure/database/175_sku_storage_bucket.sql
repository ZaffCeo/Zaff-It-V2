-- 175 — the bucket the SKU pipeline uploads into.
--
-- Round 58 added the pipeline; this is the place its WebP output actually lives.
-- Supabase Storage, not a new vendor: the app already talks to this project, the
-- uploader already supports it (`--provider supabase`), and one fewer company to
-- be billed by is worth more than a marginally better CDN for 300 product tiles.
--
-- Three properties matter and each is deliberate:
--
--   * `public = true` — a product photograph is not private. Public means the
--     storage CDN URL is stable and cacheable with no signed-token dance on every
--     menu load.
--   * `file_size_limit` 2 MB — the pipeline's own ceiling is 220 KB for the
--     1200 px variant. A 2 MB cap is a guard against a mis-run writing a raw
--     camera JPEG into the bucket, not a target.
--   * `allowed_mime_types` webp only — the whole point of the conversion step is
--     that a card never downloads a 400 KB PNG. The bucket refuses to hold one,
--     so a bug upstream cannot smuggle one in later.
--
-- Writes stay service-role-only: there is deliberately no INSERT policy for anon
-- or authenticated. A seller uploading their own photo goes through the app's
-- edge function with its own validation, not straight into this bucket.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sku-images',
  'sku-images',
  true,
  2097152,
  array['image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public read for the object path the app renders. Harmless on a public bucket
-- and explicit is better than implied: it documents that the read is intended.
drop policy if exists sku_images_public_read on storage.objects;
create policy sku_images_public_read on storage.objects
  for select
  using (bucket_id = 'sku-images');
