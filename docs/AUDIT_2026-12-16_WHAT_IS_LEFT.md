# What is left — audit, 2026-12-16

Written after [#336](https://github.com/ZaffCeo/Zaff-It-V2/pull/336) and
[#337](https://github.com/ZaffCeo/Zaff-It-V2/pull/337) were merged (main = `a332cda`).
Every number below was measured on that commit or on the production project
(`mglypwlmwzktxnvlomke`) the same day; nothing here is an estimate.

## 1. The pipeline is red, and it was red before today's work

The CI job is _named_ "TypeScript check (apps/mobile)" but it runs about a dozen gates,
so the name hides which one failed. Local `tsc --noEmit` is clean. What is actually red:

| Gate                      | Finding                                          | Where                                                                                                                                                                                              |
| ------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check-db-invariants.mjs` | 3 problems                                       | `public._off_req` and `public._off_stage` never enable RLS; `public.external_lookup_cache` has RLS but no policy                                                                                   |
| `check-grant-hygiene.mjs` | 6 problems                                       | `144`, `145`, `146`, `157`, `174` create public tables without `revoke … from public, anon, authenticated`; `169` revokes from a role without `PUBLIC` (a no-op)                                   |
| SQL tamper suites (PG 16) | red on `main` before this branch                 | CI logs were not retrievable (blob EOF); a local rerun needs a Postgres 16 service                                                                                                                 |
| Semgrep SAST              | red on `main` before this branch                 | same                                                                                                                                                                                               |
| `node --test`             | **11 of 1471** fail                              | 8 boundary self-tests (`BND-3/6/7/8/9/11` accept-cases), `the real migrations pass`, `hi-Latn does not quietly fall back to English`, `the committed query is current with the migrations on disk` |
| Jest / RNTL               | **2 fail** in `product-card-stage.rntl.test.tsx` | the "no stage when the platform has no blur" branch                                                                                                                                                |

Nine of the fifteen failures are DB hygiene and are fixable **in one migration**; the
rest are the boundary fixtures and two Gen-AI/security jobs that need a root cause
before anyone touches them.

## 2. ReUse is built and has no supply

All six ReUse tables are **empty in production**:

| Table                 | Rows |
| --------------------- | ---- |
| `reuse_listings`      | 0    |
| `reuse_offers`        | 0    |
| `reuse_deals`         | 0    |
| `reuse_rentals`       | 0    |
| `reuse_handshakes`    | 0    |
| `reuse_chat_messages` | 0    |

`ReuseEntry.tsx` returns `null` when it has no listings, so **the banner and the rail are
invisible on the live app**, and `/reuse` opens on an empty hub. Two rounds of that work
— hub, filters, item sheet, Tap-to-Offer, floor, sell sheet, masking, tests — currently
reach zero customers.

Still unbuilt on top of the schema: the three Safe Pay Hold screens, the rentals flow
(dates, deposit, 2 before + 2 after photos, `Return OK`), the 4-digit handshake PIN UI,
the masked chat screen, `Live Photo` capture and the sell photo upload.

## 3. Data that exists and reaches no screen

| Backend                                    | State today                                  | On screen                                          |
| ------------------------------------------ | -------------------------------------------- | -------------------------------------------------- |
| `price_history`                            | **192 changes, 89 SKUs, all inside 30 days** | nothing — no customer RPC exists                   |
| `promo_campaigns` / `promo_campaign_codes` | 1 live campaign, 4 codes                     | a raster slider with `CODE: WELCOME` in the pixels |
| `get_recommended_products`                 | repeat purchases, then bestsellers           | Buy Again is computed from local history instead   |
| `get_active_flash_sales()`                 | returns `[]`                                 | nothing — correctly, there is no sale              |
| `mandi_prices`                             | 0 rows                                       | nothing                                            |
| `rider_live_position`                      | 0 rows                                       | no live tracking                                   |
| `notification_dispatches`                  | 0 rows                                       | no inbox                                           |

## 4. Catalogue and copy

- **54 of 295 SKUs have no photograph.** The drawn art carries them, which is why the
  home still looks finished, but a grown-up catalogue needs the pictures.
- **4 of 20 active categories have no stock in any active store**, and the home still
  advertises 16 tiles — the "Soon" pill is honest, but the tier underneath it is thin.
- **2 active stores** serve the whole town.
- Product detail still lacks the Food Safety block, Ratings & Reviews, Frequently Bought
  Together and the hero carousel dots.
- The home body paragraph "…categories are coming to Makrana soon. Tap one and Zaffy
  will search nearby stores for you." is still there, in English.
- 6 English-only strings sit at the i18n baseline; the `hi-Latn` fallback test is red.

## 5. The order I would do it in

| #   | Work                                                                                                                                 | Why this order                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| P0  | One migration: RLS on `_off_req`/`_off_stage`, a policy for `external_lookup_cache`, the five missing revokes, and `169`'s `public,` | Un-reds nine of fifteen failures and closes a real anon-write hole, in one file |
| P1  | ReUse supply: seed 12–20 real listings **and** an empty state that asks for the first one                                            | Two rounds of work are invisible to customers until there is supply             |
| P2  | The remaining ReUse screens: Safe Pay Hold ×3, rentals, handshake PIN, masked chat, `Live Photo`, sell photo upload                  | The half of the feature the schema is waiting on                                |
| P3  | Price drops: `get_price_drops(limit)` + "₹7 less since 14 Nov" + a rail                                                              | 192 real rows already waiting                                                   |
| P4  | Product detail: Ratings & Reviews, Frequently Bought Together, Food Safety                                                           | The page customers check before trusting a new shop                             |
| P5  | Server-side Buy Again; welcome-offer redemption; flash-sale rail when a sale is live                                                 | Existing backend, existing screens, no new schema                               |
| P6  | Photography for the 54 SKUs                                                                                                          | A catalogue problem, not an engineering one                                     |
| P7  | Root-cause Semgrep and the SQL tamper suites; fix the boundary fixtures and the `hi-Latn` fallback                                   | Real, but none of it is customer-visible                                        |

Not worth doing: a screen over `mandi_prices`, `rider_live_position` or
`notification_dispatches` while they hold zero rows.
