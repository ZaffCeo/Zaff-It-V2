-- 071_marwari_language_key.sql — Marwari's key is `mwr`, not `mr`
--
-- WHY
-- `mr` means **Marathi** in BCP-47. This product used it for **मारवाड़ी
-- (Marwari)** by its own convention, and that convention cost us twice before
-- anyone outside the codebase read it:
--
--   * Pass 8 shipped a device-language detector that deliberately refused to
--     match `mr`, reasoning that a Marathi speaker would get Marwari copy.
--     Result: every Marwari household had to find the language chip by hand.
--   * Pass 10 fixed the behaviour but had to carry a paragraph in three files
--     explaining why the key lied about what language it was.
--
-- `mwr` is the ISO 639-3 code for Marwari. The code key is `mwr` from here on.
--
-- WHAT THIS MIGRATION DOES, AND WHAT IT DELIBERATELY DOES NOT
-- The check constraint on `zaffy_answer_cache.language` was
-- `('en','hi','mr','hi-Latn')`. It becomes `('en','hi','mwr','hi-Latn','mr')`
-- and then rewrites the one row-form that exists in the wild.
--
-- `mr` stays **accepted** for now rather than being dropped:
--
--   1. Edge functions are deployed separately from the database. Between this
--      migration and the function deploy there is a window where the old
--      function still writes `mr`; a stricter constraint would turn every cache
--      store in that window into a 23514 error (silently swallowed by
--      `writeAnswerCache`, so a cache miss nobody would notice for a day).
--   2. Existing rows are rewritten below, so keeping the value legal costs
--      nothing and removes a deploy-order dependency.
--
-- It should be narrowed to just the new set in a later migration once the new
-- function has been live for a full release.

begin;

-- 1. Widen first, so the data update below cannot violate the old constraint.
alter table public.zaffy_answer_cache
  drop constraint if exists zaffy_answer_cache_language_check;

alter table public.zaffy_answer_cache
  add constraint zaffy_answer_cache_language_check
  check (language in ('en', 'hi', 'mwr', 'hi-Latn', 'mr'));

-- 2. Rewrite existing rows.
--
-- The cache is keyed on (query_hash, language, actor_role) and the question is
-- hashed *with* the language, so every `mr` row now has a hash that will never
-- be produced again — the key included the old string. Rewriting the column
-- would leave dead rows that can never be hit, so they are deleted instead.
-- Losing cached answers costs one model call per question; keeping unreachable
-- rows costs a table that grows without ever being read.
delete from public.zaffy_answer_cache where language = 'mr';

comment on column public.zaffy_answer_cache.language is
  'Shipped language code. mwr = मारवाड़ी (Marwari, ISO 639-3) — not mr, which is Marathi. mr is still accepted for the deploy window of 071 and is deleted, not migrated.';

commit;
