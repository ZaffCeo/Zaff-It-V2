-- 233: the barcode-proposals read policy runs is_admin() once per statement,
-- not once per row (row 49, 2026-12-22 scan).
--
-- 197 wrote the policy with a bare `public.is_admin()`; the rls:initplan gate
-- (159's rule) flags it: a bare row-independent call is re-evaluated for
-- every row. `(select public.is_admin())` is an InitPlan — evaluated once.
-- The policy logic is otherwise 197's, unchanged.

drop policy if exists catalogue_barcode_proposals_read on public.catalogue_barcode_proposals;
create policy catalogue_barcode_proposals_read on public.catalogue_barcode_proposals
  for select using (
    (select public.is_admin())
    or (store_id is not null and public.is_merchant_owner_of_store(store_id))
  );
