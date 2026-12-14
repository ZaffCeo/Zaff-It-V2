# Local PostgreSQL, in the sandbox, with no laptop and no server

`@electric-sql/pglite` is PostgreSQL 16 compiled to WebAssembly. It is not an emulation —
it is Postgres. That means the repository's own migrations, RLS policies and SQL functions
can be executed by Node alone, which is what `scripts/sql-local.mjs` does.

```
npm run sql:local            # apply every migration, print what applied and what failed
node scripts/sql-local.mjs --list
```

## The result, first run

```
applied        106 of 120 migrations
tables         128 created
RLS enabled    127 of 128
functions      233 created
```

Fourteen migrations fail, and every failure is a **Supabase runtime**, not our schema:

| Failure                                     | Why                                                                                                                           |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `extension "pg_cron" is not available`      | the cron extension is not part of the PGlite contrib set; the harness stubs `cron.schedule()` but not the extension itself    |
| `relation "storage.buckets" does not exist` | Supabase Storage's schema; the harness creates a minimal stub                                                                 |
| the remaining twelve                        | newer Supabase-only objects (sweep leases, service-only RPC grants, maintenance functions) that assume the full Supabase host |

## What is stubbed, and only this

- roles `anon`, `authenticated`, `service_role`
- `auth.users` / `auth.identities` (the shape our foreign keys point at)
- `auth.uid()`, `auth.role()`, `auth.jwt()` reading a session variable, so a policy can be
  exercised from both sides by setting `request.jwt.claim.sub`
- `storage.buckets`, `cron.schedule()`
- contrib extensions the migrations ask for: `pgcrypto`, `uuid-ossp`, `pg_trgm`, `citext`,
  `btree_gin`, `btree_gist`, `unaccent`

The extensions have to be **imported**, not merely enabled — that detail cost the first run
an hour of looking like the schema was broken when the harness was.

## What this unlocks

Until today, every database claim in this repository ended with "verified in CI". Now the
schema can be built and queried in the same session as the code that reads it, which means
the next migrations — inventory reservation, ledger invariants, serviceability — can be
tested before they are pushed, and a failure costs a minute instead of a round trip.

**Honest limit:** 106/120 is not the same as the CI suite, which runs Supabase's real
Postgres and its real extensions. This harness is for _shape and logic_, not for proving
that a policy behaves under Supabase's auth. Both exist now, and they answer different
questions.

## Tests, not just counts

```bash
npm run test:sql     # 26 assertions, ~4 seconds, real Postgres
```

`scripts/test-sql-inventory.mjs` proves the inventory claims the launch board makes:

| Claim                                        | How it is proven                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Last unit cannot be sold twice               | two `reserve_inventory` calls on one unit — the second raises `Insufficient stock`      |
| Abandoned checkout releases itself           | hold deadline pushed into the past, sweep run, unit sellable again                      |
| Retries do not move stock twice              | `close_inventory_reservation` called twice — second returns `changed: false`            |
| Confirmed order deducts on-hand              | consume moves `on_hand_qty` down and clears the hold                                    |
| `reserved_qty` always equals open holds      | `inventory_reservation_drift()` returns a row when a leak is simulated, none when clean |
| Stock leaked before holds existed comes back | backfill + sweep returns stuck units to sale                                            |
| Holds are not readable across customers      | RLS enabled with a policy on `inventory_reservations`                                   |

The harness lives in `scripts/lib/pg-local.mjs`, shared with `sql:local` — the thing that
applies a migration is the same thing that tests it.

### Ledger invariants (`122_ledger_balance_invariants.sql`)

`npm run test:sql` also runs `scripts/test-sql-ledger.mjs` — **28 assertions**:

| Claim                                             | How it is proven                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| A running ZaffCoin balance cannot drift unnoticed | `award_coins` twice, then a forged row with `balance_after = 500` — `wallet_ledger_breaks()` names it `balance_chain` and reports the true total |
| Negative and sign-flipped entries are caught      | forged `-25` balance, forged `earn` with negative coins                                                                                          |
| Settlement arithmetic is checked per row          | `net ≠ gross − commission`, commission above gross, `settled` with no timestamp                                                                  |
| Payable is computable, not guessed                | `seller_payable_paise()` sums pending net; settled rows leave the total                                                                          |
| The ledger cannot be credited by nobody           | an insert with no `funding_lot_id` is refused (090), so a coin always names who paid for it                                                     |
| The chain has an order, even when the clock ties  | two entries stamped with the same `created_at` stay unbroken, because the window walks `seq` (127) and not a random UUID break on the timestamp   |
| Ops has one number to alert on                    | `ledger_health()` returns both break counts                                                                                                      |
| Money diagnostics are not customer-callable       | `has_function_privilege('authenticated', …)` is false for both break detectors                                                                   |

### Coin funding and wallet expiry (`129`, `128`)

Two more suites run the real functions end to end:

| Suite | Assertions | What it pins |
| --- | --- | --- |
| `scripts/test-sql-coin-funding.mjs` | 17 | the funded path can issue; the ladder attaches the platform's house campaign or refuses by name; a pot too small refuses; **every `source_type` the constraint allows must move the spendable balance** |
| `scripts/test-sql-wallet-expiry.mjs` | 12 | `get_z_coin_summary()` reports the 7-day and 30-day windows and the soonest expiry; spent coins, already-expired coins and other customers' coins are never counted |

### The harness applies what it tests

The stub for Supabase's runtime used to define `cron.schedule` and nothing else, so
every migration that *looks in* `cron.job` before scheduling was skipped — including
`025`, where the wallet gains `expires_at` and `remaining_coins`. The suite was testing
a wallet schema without the wallet rules in it. `scripts/lib/pg-local.mjs` now stubs
`cron.job` + both `cron.unschedule` overloads, `storage.buckets` with its limits
columns, and `auth.sessions`: **127 of 128 migrations apply** (only `010` needs the
real `pg_cron` extension).

That change is what surfaced the coin-engine defects above — they were invisible
precisely because the migrations that define the engine were never applied together.

Total: **143 assertions** across inventory, ledgers, coins, RLS, checkout and the kill
switch, about 25 seconds, no server.

### Row-level security (`scripts/test-sql-rls.mjs`, 15 assertions)

The harness now mirrors Supabase's **default privileges**, so a failing query fails
because a _policy_ denied it, never because a GRANT was missing. That distinction
matters: grants get fumbled back open, policies do not.

| Claim                                  | How it is proven                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| A customer sees only their own wallet  | two users, `SET ROLE authenticated` + `request.jwt.claim.sub`, row counts compared                            |
| Anonymous sees nothing                 | same query as `anon` returns zero rows                                                                        |
| A customer cannot mint coins           | insert into `wallet_ledger` raises `row-level security`                                                       |
| A customer cannot delete their history | the DELETE succeeds with `affectedRows = 0`; the row is still there                                           |
| Money diagnostics stay internal        | `wallet_ledger_breaks()` → `permission denied` for `authenticated`                                            |
| Service role sees everything           | 3 of 3 ledger rows, detector runs clean                                                                       |
| No public table is left open           | `123_rls_every_public_table.sql` enables RLS on anything missing it, and the test asserts the result is empty |

This found a real hole on its first run: **`notify_sweep_state` had RLS off** — the
notification dispatcher's cursor and lease state was readable and writable by any
authenticated client. Migration 123 fixes it as a ratchet over the catalog, not a
patch on one table name.
