# ZaffCoin — Profit-Funded Rewards Engine

**Status:** design locked for v1.0 · **Migration:** `090_zaffcoin_funding_engine.sql`
**Supersedes:** the "10% of cart" mental model. 10% is now a *ceiling*, not a promise.

---

## The one sentence

**No funding, no reward. No safe allowance, no redemption.**

Every coin in circulation is backed by a rupee that someone has already committed.
If that sentence is false, ZaffCoin is not a loyalty programme — it is an unbudgeted
discount liability with a mascot.

---

## What already exists (measured 2026-12-09, not assumed)

Before designing anything, the repository was read. Most of ZaffCoin v1 already
ships, and this document does not re-invent it:

| Piece | Where | Notes |
|---|---|---|
| Coin ledger | `wallet_ledger` (009), extended by 025 | `balance_after` on every row; INSERT/UPDATE/DELETE revoked; writes only through SECURITY DEFINER RPCs |
| Lot-based expiry | `025` | `expires_at`, `remaining_coins`, `source_type`; daily `pg_cron` sweep at 00:10 IST with per-user advisory lock; FIFO consume |
| Redemption cap | `025` R1 | `LEAST(spendable, FLOOR(subtotal_paise / 100))` = 10% of product value |
| Wallet cannot pay fees | `025` R5 | wallet debits only product payable |
| Referrals | `026` | `referral_codes`, `referrals`, `referral_tier_grants`, `wallet_credit` |
| Risk engine | `084` ZAFF SHIELD | 0–100 score, capped signals, unverified ⇒ weight 0 |
| Sponsored ads | `028` | `ad_campaigns` with `budget_paise` / `spent_paise` — **CPC/CPM ads, not coin funding** |

**The gap is exactly one thing: nothing tracks who funded a coin.** `wallet_ledger`
knows a coin exists; it does not know who paid for it. That is what this migration
adds, and it is why "10% of cart" was margin-blind: the cap asked *how much* the
customer could spend, never *whose money* it was.

---

## The formula

```
R = min( C × 0.10 ,  W ,  F ,  S )
```

| Symbol | Meaning | Where it comes from |
|---|---|---|
| `C` | eligible cart value after discounts | cart subtotal − coupon |
| `W` | customer's available coin value | funded lots, unexpired, minus reservations |
| `F` | **funded** coin value available for redemption | `SUM(remaining_coins)` over funded lots × 10 paise |
| `S` | safe allowance for this order | `coin_platform_config` (see below) |
| `R` | actual redeemable amount | — |

Coins consumed = `R / 10`.

A customer with 10,000 coins and a ₹500 cart does **not** get ₹50. They get
`min(₹50, ₹1000, F, S)`. If `F` is ₹15 because no campaign funded the rest, they
get ₹15.

### `S` — the honest version

The brief's `S` is "order's safe, approved discount allowance". Zaff-It has **no
per-product cost of goods** today: `mrp_paise` vs `selling_price_paise` is a
retail discount, not a margin. So `S` cannot be a real margin calculation, and
pretending otherwise would be the most dangerous thing in this document.

v1.0 therefore makes `S` an explicit platform policy, not an inferred number:

```
coin_platform_config
  max_redemption_paise_per_order   -- default 5000 (₹50)
  min_cart_paise_for_redemption    -- default 19900 (₹199)
  redemption_enabled               -- default true, admin kill-switch
```

When real COGS lands, `S` becomes `gross_margin × margin_share_bp / 10000` and
`coin_platform_config` gains those two columns. The formula does not change —
only the source of the fourth term. That is deliberate: swapping the definition of
`S` must not require touching the redemption engine.

---

## Funding sources

Four, and there will not be a fifth without a migration that names it:

| `funder_kind` | Who pays | When it is released |
|---|---|---|
| `seller` | the shop whose products are promoted | after an explicit agreement; settlement adjustment |
| `zaff_campaign` | Zaff-It marketing budget | from the campaign's allocated budget |
| `referral` | acquisition budget | after a successful qualifying first order |
| `service_recovery` | goodwill budget | admin-approved, capped |

**Golden rule, enforced in SQL:** `zaffcoin_issue_coins()` refuses to issue a coin
without a `funding_lot_id` that has `remaining_paise > 0`. There is no code path
that creates a coin out of nothing. An admin cannot press a button and mint
currency; they can only allocate an existing budget line.

---

## Schema

```
coin_campaigns           -- the offer: funder, budget, reward size, scope, window
  id, funder_kind, store_id?, name, budget_paise, coins_per_reward,
  max_rewards, starts_at, ends_at, status, product_ids uuid[]
    ↓ 1:N
coin_funding_lots        -- APPEND-ONLY money in. The vault.
  id, campaign_id, committed_paise, collected_paise, reference, created_at
    ↓ 1:N
wallet_ledger            -- existing. Gains campaign_id, funding_lot_id
```

**Why the funding record is separate from the ledger rather than duplicated into
it:** a funding lot is *money in*; a ledger row is *coins out*. They have
different grains, different lifecycles, and different auditors. Merging them would
mean a rupee and a coin share a primary key, which is how double-counting starts.

### Liability, computed not stored

```
outstanding_coins(lot) = SUM(wallet_ledger.remaining_coins WHERE funding_lot_id = lot)
outstanding_paise(lot) = outstanding_coins(lot) × 10
```

Derived, never a column. A stored `outstanding` is a cache that goes stale during a
partial failure; a derived one cannot. The cost is a `SUM` over an indexed column —
measured below.

### Expired is not profit

The brief is right and this schema makes it structural: `coin_funding_lots` has no
`profit` column, and `outstanding_coins` drops when coins expire because
`remaining_coins` drops. Nothing recognises revenue. Whether an expired funded
rupee may ever be recognised is an **accounting decision under contract terms**, and
the code deliberately has no opinion — there is nowhere to write it down.

---

## Expiry policy (decision)

Source-wise, per the brief. Existing behaviour is preserved where data exists.

| `source_type` | Expiry | Change |
|---|---|---|
| `campaign` (new) | **30 days** | new |
| `earn` (shopping) | 90 days | unchanged (025) |
| `refund` | 180 days | unchanged (025) — it is the customer's own money |
| `referral` | 90 days | unchanged (026) |
| `service_recovery` (new) | 90 days | new |
| `adjust` (admin) | campaign-defined | unchanged |

**Campaign coins expire fastest, on purpose.** A merchant's budget is reserved
against a promotion window. Leaving the liability open for 90 days makes the
merchant's next campaign look worse than it was, and a merchant who sees that once
does not fund twice.

**No backfill.** Coins already issued keep their current expiry. Re-dating live
customer balances to satisfy a new policy is a trust event, not a migration.

Redemption order is **earliest-expiring first** — already implemented by 025's FIFO
lot consumption.

---

## Redemption policy (decision)

`R = min(C × 0.10, W, F, S)`, floored to whole coins, and never more than the
product payable after coupon (025 R5 is preserved: coins never pay delivery or
handling).

The 10% stays because it is a **customer-facing promise about the shape of the
programme**, not about any given order. It is a ceiling. The brief is right that
displaying it as a discount would be a lie; the app therefore labels it
"up to" and shows the funded amount, not the ceiling.

---

## Loyalty levels — and a bug this document found

`apps/mobile/src/shared/utils/zCoinTiers.ts` computes the customer's tier from
**lifetime earned coins, on the client**. Two problems:

1. Client-side tier is a display value that the client owns. Any manipulable
   state that gates a benefit is a bug, not a feature.
2. Earned coins ≠ loyalty. Referral and bonus coins count toward the same total,
   so a customer can reach the top tier without buying anything.

**Decision:** tier must be computed server-side from verified commercial activity —
delivered orders, distinct stores, months active — not from a coin balance.
Scheduled as its own phase; the current client value must not be presented as an
achievement until then. **Not fixed in this commit** — it changes what customers see,
and that deserves its own PR.

---

## Admin controls

| Action | Guard |
|---|---|
| Create campaign | `is_admin()`, budget > 0, funder named |
| Record collected funding | `is_admin()`, append-only lot |
| Pause / resume campaign | `is_admin()`, audited |
| Manual coin adjustment | `is_admin()` **and** an approval row — no direct ledger write |
| Kill switch | `coin_platform_config.redemption_enabled = false` disables all redemption instantly |

Every admin action writes an `admin_audit_logs` row. The ledger stays append-only:
a reversal is a new row, never an edit.

---

## What this commit does and does not do

**Does:** schema, the four funding sources, the redemption formula as a callable
function, the funding-aware checkout path, and the three screens that call it.

**Does not** (each is a separate, reviewable change):
- Seller-funded campaign creation UI (needs merchant onboarding first)
- Missions, win-back, multipliers
- Loyalty tiers server-side
- Referral policy changes (026 already ships a working ladder)

Writing this down is part of the deliverable. A loyalty engine that grows by
accident becomes a liability engine.

---

## The engine could not issue a coin (found 2026-12-14, fixed in 129)

Two applied migrations disagreed about what a credit row is, and the disagreement was
invisible because no test ran them together.

| Where | Said |
|---|---|
| `025` `wallet_ledger_credit_chk` | a positive row's `source_type` must be one of `earn`, `bonus`, `refund`, `topup` |
| `090` `zaffcoin_issue_coins()` | writes `source_type = 'campaign'` |
| `025–058b` `wallet_spendable()` | sums rows whose `source_type` is one of those same four |

So the funded path failed at the insert, and — had it succeeded — the coins would have
been invisible to the balance, to `redeem_coins()`, to the expiry sweep and to the
summary RPC. `source_type` is what the *balance engine* filters on; provenance is
`campaign_id` + `funding_lot_id`, which the row already carries. 129 makes the engine
write `'earn'` and leaves the reader graph alone.

The second half of the same file:

`090` also added `wallet_ledger_funded_chk` — a credit must name a `funding_lot_id`,
unless it predates **2026-12-09**. The legacy ladder (`wallet_credit()` → referral 026,
ratings, refunds) never names a lot. 090's own note says those paths "migrate to the
funded path when their campaigns are built, not by breaking them here" — no campaign
was ever built, so from that date every `award_coins()` call is refused with a raw
constraint error.

129 keeps the rule and gives the ladder a funder instead of exempting it.

### The house campaign

`platform_house_campaign()` returns the newest active `zaff_campaign` that has
**collected** money behind it. `wallet_credit()` attaches that campaign and its
earliest lot, and refuses by name when there is none:

```
wallet_credit: no funded platform campaign can pay for this credit
HINT: Create a zaff_campaign with a collected coin_funding_lot (docs/ZAFFCOIN_FUNDING_ENGINE.md).
```

**Still a founder decision:** the size of that pot. Nothing in 129 invents a budget.
To open the ladder:

```sql
-- 1. the campaign that funds referral / review / refund credits
insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
values ('zaff_campaign', 'Platform loyalty pot', 500000, 10, 'active')  -- ₹5,000
returning id;

-- 2. the money behind it (committed == collected once it is actually secured)
insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise, reference)
values ('<id from step 1>', 500000, 500000, 'founder transfer 2026-12-15');

-- 3. check the ladder
select public.wallet_credit('<a test user>', 10, 'bonus', 'smoke test');
```

`budget_paise` is the ceiling on coins the platform can grant from this pot: 500000
paise = 50,000 coins = ₹5,000 of redemption liability. When it runs dry the ladder
refuses with `platform coin budget exhausted` rather than quietly creating unfunded
coins — that is the vault working, not a bug.

### What is now enforced by tests

`scripts/test-sql-coin-funding.mjs` (17 assertions) runs the real functions:
`zaffcoin_issue_coins` issues and names its lot; the ladder refuses without a pot and
credits with one; a pot too small refuses; an unfunded insert is still refused; and —
the guard for the original mistake — **every `source_type` the credit constraint allows
must move the spendable balance**, so a future source cannot be added to the schema
without teaching the balance functions about it.
