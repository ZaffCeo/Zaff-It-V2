-- 244: allow one active cart PER STORE, not one active cart per user.
--
-- 001 created `uq_carts_one_active_per_user` as a partial unique index on
-- (user_id) WHERE status = 'active'. That forbids a customer from holding an
-- active basket at more than one shop at a time — but the checkout and quote
-- paths upsert a cart per (user_id, store_id) (see 014_e2e_fixes.sql, which adds
-- the unconditional `carts_user_store_uq` on (user_id, store_id)). The two rules
-- contradict each other: a second-shop basket hit the partial index and 409'd, so
-- a customer could never shop two shops in one session.
--
-- `carts_user_store_uq` (014) already guarantees at most one cart row per
-- (user, store), so dropping the per-user partial index leaves exactly the
-- intended invariant — one active basket per shop — without allowing two baskets
-- in the same shop.

DROP INDEX IF EXISTS public.uq_carts_one_active_per_user;
