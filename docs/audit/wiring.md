# Wiring audit — backend, frontend, UI/UX

Run it yourself: `node scripts/audit-features.mjs` (read-only; it never deletes
anything). This page is what the numbers mean, measured on 2026-12-14.

## The four questions, answered

| Question | Answer |
| --- | --- |
| Screens built but unreachable? | **0 of 49** |
| RPCs the app calls that SQL does not define? | **0 of 102 calls** |
| Client-callable RPCs with no client caller? | **40 of 127** (38 of them used by other SQL, 2 by nobody) |
| Edge functions with no caller at all? | **0 of 19** (10 called from the app, 9 server-to-server: webhooks + cron) |

So the app is not a set of disconnected parts. The gaps are narrower and more
specific than "backend done, frontend missing".

### What "40 with no client caller" actually is

Almost all of them are **infrastructure that was made callable by mistake**: `is_admin`,
`has_role`, `shield_assert_admin`, `tables_without_rls`, `ledger_health`,
`settle_seller_batch`, `reconcile_settlements`. A `SECURITY DEFINER` helper does not
need a grant to `authenticated`; the grant is a door for a client that will never
knock. That is a hygiene problem (`npm run check:grants` covers part of it), not a
missing feature.

The genuinely unwired **customer-facing** ones are few, and they are what this page
exists to name:

| RPC | What it would give | State |
| --- | --- | --- |
| `get_active_flash_sales()` | live sale windows with `store_product_ids` | **no UI** — flag `catalog.flash_sales` also exists and is read by nothing |
| `get_recommended_products()` | repeat-purchase suggestions | **no UI** |
| `my_cash_position()` | the ops-side cash position, including a shortfall | **wired 2026-12-26** — the shortfall line inside the rider's "Cash in hand" card. The totals still come from `my_rider_earnings`: one number, one source |
| `get_dark_store_readiness_metrics()` | ops readiness board | no UI (admin) |
| `set_laundry_status()`, `set_medicine_status()` | staff transitions for vertical orders | **wired 2026-12-26** — "Vertical orders" section on the ops board (Radar), with the next legal step per row |

## Under development, measured honestly

`node scripts/audit-features.mjs` counts TODO/FIXME comments, `ComingSoon` components
and "coming soon" copy: **20 markers in 16 files**. The largest are
`features/home/components/HomeHeader.tsx` (4) and `ZaffIdScreen.tsx` (2). Everything
else is one marker.

That is a small number, and it is not where the product is thin. The thin places are
*buildable but unbuilt*, in this order:

1. **Merchandising rails** — flash sales and recommendations are queryable, flag-gated
   and unrendered. They need seed data before they are worth a screen.
2. **Multi-store cart** — `checkout_groups` (104) and `multiStorePlan.ts` exist; the
   cart store refuses a second store by design, so the plan is dead code until the
   client model changes.
3. **Merchant KYC** — blocked on document storage, not on code.

## UI/UX: what cannot be checked from here

Nothing in this audit is a visual judgement. Every claim above is about references
between files. The design system has budgets (accent %, surface %, type floor), the
copy has four locales, and the pressables have labels — but **no 360dp screenshot has
ever been reviewed by the agent writing this**. Until someone renders the app, "UI/UX
is fine" is an untested claim, and this page will keep saying so.

## Fixed by this audit

- The report itself was lying three ways: admin screens were called unreachable
  (it did not scan `variants/`), `cart-preview` and the three checkout functions were
  called "uncalled" (it only looked for `functions.invoke`), and the grant parser
  applied every revoke after every grant, so it found 12 client-callable RPCs instead
  of 127 while printing "0 missing".
- `my_cash_position()` is now wired: the rider's "Cash in hand" card grows a shortfall
  line when ops says the deposit came up short. That is the one number the order list
  cannot supply, and it blocks new COD orders, so it is drawn above the amounts. The
  read is allowed to fail quietly — the earnings read owns the screen.
- `set_laundry_status()` / `set_medicine_status()` are now wired. The ops board carries
  a **Vertical orders** queue (laundry + medicine, oldest first) and offers exactly the
  transitions the migrations accept: laundry one step forward, medicine the server's own
  CASE, including `rejected` for a missing Schedule H prescription. A laundry order
  could not be picked up, washed or delivered by anyone before this; the customer could
  only cancel it.
- Two gates that were red on the branch are green: a `no-useless-assignment` in
  `scripts/test-sql-coin-funding.mjs`, and a real import cycle between
  `welcomeOffersConfig` and `welcomeOfferData` (the type moved to the data module, which
  is the direction the dependency is allowed to run).
