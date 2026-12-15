-- ===========================================================================
-- ZAFF-IT Migration 159: RLS calls that should be evaluated once, not per row
-- ---------------------------------------------------------------------------
-- `auth.uid()` inside a policy is a function call. Postgres may evaluate it for
-- every row it tests, which is why the published Supabase measurement for a
-- scanned table goes 171 ms → under 0.1 ms once the call is an InitPlan
-- (`(select auth.uid())`) instead of a bare one. The same paper shows the
-- compound case: `is_admin() OR auth.uid() = …` at 11,000 ms versus 10 ms.
--
-- This migration rewrites **every policy in `public`** that calls one of the
-- row-independent helpers, so each becomes a single InitPlan per statement:
--
--   auth.uid()            →  ( SELECT auth.uid() AS uid)
--   auth.role()           →  ( SELECT auth.role() AS role)
--   is_admin()            →  ( SELECT is_admin() AS is_admin)
--   has_role('literal')   →  ( SELECT has_role('literal') AS has_role)
--
-- ## What is deliberately NOT wrapped
--
-- `is_merchant_owner_of_store(store_id)` and `is_rider_for_order(order_id)` take
-- a **column** of the row being tested. Wrapping those would turn a per-row
-- function call into a per-row *correlated subquery* — more work, not less — so
-- they are left exactly as they are. A policy that needs those to be cheap needs
-- an index on the column they receive, which migration 158 audited.
--
-- ## Why the expressions are rewritten instead of hand-edited
--
-- There are 109 `auth.uid()`, 106 `is_admin()` and 13 `has_role()` policies on
-- production. Hand-editing 197 policies across 158 migrations is how a policy
-- silently changes meaning. This reads `pg_policies`, rewrites the *deparsed*
-- expression text, and recreates the policy with the same name, permissive flag,
-- command and roles — so the only thing that changes is the call's evaluation.
--
-- `scripts/check-rls-initplan.mjs` is the gate: it fails if any policy in
-- `public` still contains a bare row-independent call. `scripts/test-sql-rls.mjs`
-- and the rest of the SQL suite prove the policies still return the same rows.
--
-- ## Idempotency
--
-- Every already-wrapped call is protected by a token before the bare form is
-- rewritten, so running this twice does not produce `( SELECT ( SELECT …))`.
--
-- Reversal: the rewrite is not lossy — a bare call is semantically identical, so
-- reverting means running the inverse replacement on the same set of policies.
-- ===========================================================================

do $$
declare
    r record;
    v_exprs text[];
    v_q text;
    v_c text;
    v_roles text;
    v_made int := 0;
    i int;
    e text;
begin
    for r in
        select tablename, policyname, permissive, roles, cmd, qual, with_check
        from pg_policies
        where schemaname = 'public'
          and (
              coalesce(qual, '') ~ '(auth\.uid\(\)|auth\.role\(\)|is_admin\(\)|has_role\()'
              or coalesce(with_check, '') ~ '(auth\.uid\(\)|auth\.role\(\)|is_admin\(\)|has_role\()'
          )
    loop
        v_exprs := array[r.qual, r.with_check];

        for i in 1..2 loop
            e := v_exprs[i];
            continue when e is null;

            /* --- auth.uid() -------------------------------------------------- */
            e := replace(e, 'SELECT auth.uid() AS uid', '@@UID@@');
            e := replace(e, 'auth.uid()', '( SELECT auth.uid() AS uid)');
            e := replace(e, '@@UID@@', 'SELECT auth.uid() AS uid');

            /* --- auth.role() ------------------------------------------------- */
            e := replace(e, 'SELECT auth.role() AS role', '@@ROLE@@');
            e := replace(e, 'auth.role()', '( SELECT auth.role() AS role)');
            e := replace(e, '@@ROLE@@', 'SELECT auth.role() AS role');

            /* --- is_admin() -------------------------------------------------- */
            e := replace(e, 'SELECT is_admin() AS is_admin', '@@ADM@@');
            e := replace(e, 'is_admin()', '( SELECT is_admin() AS is_admin)');
            e := replace(e, '@@ADM@@', 'SELECT is_admin() AS is_admin');

            /* --- has_role('literal') ----------------------------------------- */
            e := replace(e, 'SELECT has_role(', '@@HRS@@');
            e := regexp_replace(
                e,
                'has_role\(''([a-zA-Z_]+)''(::text)?\)',
                '( SELECT has_role(''\1''\2) AS has_role)',
                'g'
            );
            e := replace(e, '@@HRS@@', 'SELECT has_role(');

            v_exprs[i] := e;
        end loop;

        v_q := v_exprs[1];
        v_c := v_exprs[2];

        select string_agg(quote_ident(x), ', ') into v_roles from unnest(r.roles) as x;

        execute format('drop policy %I on public.%I', r.policyname, r.tablename);
        execute format(
            'create policy %I on public.%I as %s for %s to %s%s%s',
            r.policyname,
            r.tablename,
            case when r.permissive = 'RESTRICTIVE' then 'restrictive' else 'permissive' end,
            r.cmd,
            v_roles,
            case when v_q is not null then ' using (' || v_q || ')' else '' end,
            case when v_c is not null then ' with check (' || v_c || ')' else '' end
        );

        v_made := v_made + 1;
    end loop;

    raise notice '159: % policies rewritten with InitPlan calls', v_made;
end;
$$;
