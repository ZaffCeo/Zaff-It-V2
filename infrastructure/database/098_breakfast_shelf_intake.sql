-- ============================================================================
-- 098_breakfast_shelf_intake.sql — put the breakfast shelf INTO the pipeline
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- 012 built the whole catalogue-intake machine — the queue, the provenance ledger,
-- the `needs_review` gate, the AI-never-invents-a-barcode rule — and then nothing
-- ever put anything in the queue. The breakfast rail renders what the catalogue
-- has, so an empty catalogue is an empty rail, and "add breakfast items" is not a
-- UI problem at all: it is a data-supply problem.
--
-- The other tempting answer is to type the products in by hand (or have a model
-- type them). Both are refused, and not out of fussiness:
--
--   * A hand-typed product has no barcode, no weight, no brand source and no
--     licence. It cannot be checked against anything, so a wrong pack size becomes
--     an order the shop cannot fulfil.
--   * A model-invented barcode is worse: it *looks* verifiable. There is no
--     process that can ever tell it apart from a real one afterwards.
--
-- So this migration only *asks the pipeline to go and find out*: one `off_search`
-- job per shelf name, and the worker does the rest with the existing guards.
--
-- WHAT THE WORKER DOES WITH EACH JOB
-- ----------------------------------
--   off_search  →  real OFF records, real barcodes
--              →  one `off_barcode` job per unknown barcode (see catalog-ingest)
--   off_barcode →  provenance row (ODbL attribution), one image row if licensed
--              →  verification_status = needs_review unless provably complete
--
-- Nothing here creates a product. `needs_review` rows are invisible to customers
-- by construction, so an admin decides what the shop actually sells.
--
-- SAFETY
-- ------
-- Idempotent: an existing pending/processing/done search for the same term is
-- skipped, so re-running the migration does not flood the queue. Additive only:
-- one index and rows in a service-role-only table.
-- ============================================================================

/* The worker filters on `payload->>'query'`; without this index every claim pass
 * scans the whole queue. Partial, because only search jobs carry a query. */
create index if not exists catalog_queue_search_query_idx
  on public.catalog_ingest_queue ((payload ->> 'query'))
  where job_type = 'off_search';

do $$
declare
  /*
   * The breakfast shelf, in the words a label would carry. No fruit and no
   * vegetables — the rail is breakfast (see morningEssentials.ts) and this list is
   * the same decision expressed as data.
   */
  v_terms constant text[] := array[
    'poha',
    'idli batter',
    'dosa batter',
    'upma rava',
    'oats',
    'corn flakes',
    'muesli',
    'bread',
    'pav',
    'butter',
    'paneer',
    'curd',
    'lassi',
    'buttermilk',
    'jam',
    'honey',
    'tea',
    'coffee',
    'besan',
    'vermicelli'
  ];
  v_term text;
  v_pending integer;
  v_inserted integer := 0;
begin
  select count(*) into v_pending
    from public.catalog_ingest_queue
   where status = 'pending';

  /*
   * A guard, not a limit: 500 pending jobs already means the worker has stopped
   * running, and adding 20 more would hide that behind a bigger number.
   */
  if v_pending > 500 then
    raise notice '098: % jobs already pending — not adding the breakfast shelf', v_pending;
    return;
  end if;

  foreach v_term in array v_terms loop
    insert into public.catalog_ingest_queue (job_type, payload, priority)
    select
      'off_search',
      jsonb_build_object('query', v_term, 'shelf', 'breakfast', 'requested_by', '098_breakfast_shelf_intake'),
      /* After anything already queued by a human, before bulk re-ingestion. */
      60
    where not exists (
      select 1
        from public.catalog_ingest_queue q
       where q.job_type = 'off_search'
         and q.payload ->> 'query' = v_term
         and q.status in ('pending', 'processing', 'done')
    );

    if found then
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  raise notice '098: enqueued % breakfast shelf search(es)', v_inserted;
end $$;
