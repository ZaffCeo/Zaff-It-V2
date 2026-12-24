-- 223: notify_sweep_state.receipt_cursor (row 44, 2026-12-22 scan).
--
-- notify-sweep reads and advances a rotating receipt cursor on
-- notify_sweep_state (063l in production), but 063l was never committed to
-- this repo, so a database built from the repo has no such column and the
-- receipt pass fails. Add it here with the production meaning: integer
-- offset into the unchecked-receipts window, 0 = start.
--
-- Note: 063k (select_sweep_candidates v3, session-gated selection) is also
-- listed as applied in docs/database-migrations.md but absent from the repo.
-- 063f/063j in the repo cover candidate selection and renewal gating; the
-- v3 selection tightening still needs its real source recovered from
-- production before it can be ported faithfully.

alter table public.notify_sweep_state
    add column if not exists receipt_cursor integer not null default 0;
