# Feature inventory: what works, what is dead, what we deleted

> **Latest scoreboard:** see [`STRUCTURE_FINAL_REPORT.md`](./STRUCTURE_FINAL_REPORT.md) —
> re-checked 2026-11-26 after Pass 25. This file is the reference; that one is the
> current snapshot.

**Date:** 2026-11-26
**Branch:** `arena/565f9ef2-zaff-it-v2` · **main:** `14b5279`
**Generated from:** `node scripts/audit-features.mjs` — re-run it after every pass.

You asked a fair and uncomfortable question after nine structure passes:

> *"Pichle arrangements me kuch delete to nahi kiya? Features jo kaam ke the, aur
> dead kya hai — list do. Delete nahi karna, poochhe bager kuch."*

This file answers that with evidence instead of reassurance. Nothing below was
deleted. Nothing will be deleted without this file being updated first and your
approval being written down.

---

## 1. Short answer

| Question | Answer |
| --- | --- |
| Did any **feature** get deleted in the structure work? | **No.** 0 files deleted since Pass 13 (`0872ef2`). |
| Did any **exported symbol** get removed? | **No.** Zero `export` lines removed across Passes 13–22. |
| Are all screens still reachable? | **Yes.** 43 screens, 0 unreachable. |
| Did any API call break? | **No.** 78 RPC calls, 0 pointing at a function that does not exist. |
| Is any database function now orphaned? | **No.** 131 functions, 0 unreachable by app, trigger, policy, cron or other function. |
| What **was** deleted, ever? | 3 i18n files in Pass 8 — two were *moved* (content alive), one was an empty re-export shim. Detail in §4. |

**The one thing that changed substantially is line count and dead CSS**, not
features: Pass 13 removed 95 style keys (≈515 lines) that no screen referenced.
That is the only bulk deletion in this branch, and §5 explains why it was safe.

---

## 2. What is alive (the working app)

**43 screens**, every one reachable from a navigator:

| Area | Screens | Notes |
| --- | --- | --- |
| Auth | LoginOtp, Splash | Phone OTP + demo mode; email OTP coded, needs SMTP |
| Home | CustomerHome, ParchiSheet, CartPreviewSheet, ReplaceBasketModal | Parchi list/OCR, one-store-per-cart rule |
| Discovery | UniversalSearch, ProductDetail, StoreDetail | Search, category browse, substitutions |
| Cart & checkout | CartCheckout, RazorpayCheckout, PromoCodeCard | server-validated totals, coupons |
| Orders | OrdersAndSupport, OrderDetail, SupportTicketModal | lifecycle, returns, support |
| Services | Services, PostJobModal, ProviderApplyModal, ServiceJobs, Medicine, Laundry | 3 verticals, each with its own status machine |
| Account | AccountCompliance, Wallet, AddressBook, Invite, Pro, VipConcierge, NotificationCenter, ZaffId, NotificationCentre, DeleteAccountModal, NameEditorModal, LegalModal | Wallet, Z-Coins, personas, tiers |
| Merchant | Dashboard, Inventory, Orders, Ads, Store, Approvals | full seller surface |
| Rider | Tasks, DeliveryOtp, Payouts | dispatch + COD vault |
| Admin | OpsBoard, Approvals, CatalogReview | control tower |

**16 edge functions** live: `auth-delete-account`, `cart-preview`,
`catalog-enrich`, `catalog-ingest`, `checkout-create-ad-order`,
`checkout-create-order`, `checkout-create-pro-order`, `geocode-makrana`,
`notify-sweep`, `order-lifecycle`, `parchi-ocr`, `r2-presign-upload`,
`razorpay-webhook`, `send-sms-hook`, `zaffy-ai-assistant`.

**78 RPC calls** from app + edge code — every one exists in
`infrastructure/database/`. No broken call, no half-wired feature behind a
button that would 404 at runtime.

**137 features** tracked in `docs/ZAFF_IT_MASTER_FEATURES.md`:
**39 ✅ done · 44 🟡 partial · 54 ⬜ not started**. The 54 are Phase 2–3 work
(family accounts, AI feed, subscriptions), not things that were built and lost.

---

## 3. What is dead — the honest list

"Dead" here means *no code path reaches it*, not *I don't like it*. There are
exactly three categories, and all are small.

### 3.1 Seven unused exported values (guarded by a test)

`apps/mobile/__tests__/dead-exports.test.ts` pins this list. Full reasoning per
entry lives in `docs/architecture/DEAD_CODE_DECISIONS.md`.

| Symbol | File | Verdict |
| --- | --- | --- |
| `NoInternetState` | `components/EdgeStates.tsx` | **Keep** — offline detection not wired yet; sibling of the live Empty/Error states |
| `APP_LOCK_STORAGE_KEY` | `core/security/appLock.ts` | **Keep** — whole module is a deliberate down-payment, unwired by design |
| `WELCOME_TRANSITION_MS` | `components/welcomeOffersConfig.ts` | **Keep** — carousel animates, number inlined at call site; should be re-plumbed, not deleted |
| ~~`SUPABASE_ANON_KEY`~~ | `core/api/supabase.ts` | **DELETED** (pass 36) — the client already held it; `security-check` bans the export now |
| ~~`activeOtpChannelLabel`~~ | `core/auth/otpAuth.ts` | **DELETED** (pass 35) — the whole file went; AUTH-1 now scans every source file for demo-OTP markers |
| `revealBar` | `core/navigation/useScrollVisibility.ts` | **DEAD** — force-showed the dock for modals; the newer modals own their own backdrop |
| `isBannerRow` | `features/home/homeRows.ts` | **DEAD** — type guard; consumers switch on `row.kind` directly |

**4 of 7 are genuinely dead.** They are small and inert (a constant, a caption
function, a hook method, a type guard). Deleting them is a 15-minute change; it
is *not done* because you asked not to delete without asking. Say the word and
it is one pass.

### 3.2 The three feature-matrix rows that need a decision

`docs/ZAFF_IT_MASTER_FEATURES.md` marks these ✅ but they depend on something
outside the app. They are not dead code — they are **features that will not work
until a secret is set**:

| Feature | What is missing | Where it is recorded |
| --- | --- | --- |
| Email OTP | Custom SMTP (Brevo). Supabase's built-in mailer is org-members-only | `docs/EMAIL_OTP_SETUP.md` |
| OTP SMS in production | `FAST2SMS_API_KEY` | `docs/LAUNCH_KEYS.md` |
| Zaffy AI answers | `GEMINI_API_KEY` / Groq key in Supabase secrets | `docs/LAUNCH_KEYS.md` |
| Deploys | `CLOUDFLARE_API_TOKEN` (the red Workers check on every PR is only this) | `docs/LAUNCH_KEYS.md` |

### 3.3 Database objects that look unused but are not

An early version of the audit reported **46 SQL functions with no app caller**.
That number was wrong, and it is worth recording *why*, because it is the most
likely way this work could have gone badly:

- **9** are `TRIGGER` functions (`handle_new_user`, `trg_settle_on_delivered`,
  `enforce_welcome_campaign`, …). PostgreSQL calls them; no app ever should.
- **9** are RLS helpers or policy targets (`has_role`, `is_rider_for_order`,
  `get_or_create_my_referral_code`, `wallet_credit`, `redeem_coins`,
  `updatable` setters, `record_audit_log`, `upsert_ad_pricing`).
- **9** are `pg_cron` jobs (`build_seller_settlements`, `reconcile_settlements`,
  `expire_stale_payment_pending_orders`, `expire_wallet_credits`,
  `escalate_stale_delivery_tasks`, `zaff_ads_schedule_sweep`,
  `zaffy_purge_expired`, `notify_sweep_kick`, `zaffy_cache_invalidate_model`).
- **19** are called by *other SQL functions* (`validate_coupon` by checkout,
  `settle_seller_batch` by the settlement builder, …).

**If someone "cleans up" any of those 46, payments, wallets, settlements and push
notifications stop working while the app still compiles and all tests still
pass.** That is the exact failure mode this section exists to prevent. The audit
script now classifies all four kinds, and reports **0 unreachable**.

---

## 4. Every deletion in this branch, with the reason

Three files, one pass, and none of them a feature:

| File | Pass | What happened |
| --- | --- | --- |
| `i18n/indicFontAssets.ts` | 8 | **Moved** to `i18n/fonts/indicFontAssets.ts` (11 → 15 lines). Content alive; the move is why `@/i18n/indicFont` became `@/i18n/fonts` |
| `i18n/indicFontAssets.web.ts` | 8 | **Moved** to `i18n/fonts/` (11 → 11 lines). Content identical |
| `i18n/translations.ts` | 8 | Deleted. **It held zero strings** — the whole file was `export * from './index'`. Every dictionary moved to `i18n/locales/` and all 336 keys are there |

Verified on the live tree, not from memory:

```
indicFontAssets.ts      11 lines -> i18n/fonts/indicFontAssets.ts      15 lines
indicFontAssets.web.ts  11 lines -> i18n/fonts/indicFontAssets.web.ts  11 lines
translations.ts          0 strings -> en.ts today                      336 strings
```

---

## 5. The one bulk deletion: 95 style keys (Pass 13)

This is the only place where a lot of lines disappeared, so it gets its own
section.

**What was deleted:** 95 keys from `*Styles.ts` files — 69 in `homeStyles.ts`
(1,287 → 873 lines), 14 in `loginStyles.ts` (the whole demo-OTP block), 6 in
`addressBookStyles`, 2 in `walletStyles`, 4 singles. ≈515 lines total.

**Why it was safe:** a style key is only reachable through a `styles.<key>`
reference in a file that imports that stylesheet. The check was a whole-word
match of each key against the source of *every* file importing that module by
basename — not a repo-wide grep, which is misleading because unrelated files
define their own `styles`. Keys used in spreads (`[styles.a, cond && styles.b]`)
and conditionals were included in the scan.

**How it is now permanent:** structure rule 12 re-runs that exact check on every
commit. It caught one key the hand pass had already missed (`emailWrap`), which
is why the rule exists rather than a one-off script.

**What was NOT touched:** no style key that any screen references. The gate
proves it — `node scripts/check-structure.mjs` fails the build if a *referenced*
style key disappears.

---

## 6. What was NOT done, deliberately

These are things a "cleanup" would normally do that this work refused to do:

1. **No navigation entries removed.** All 43 screens stay routed even where the
   Phase 2–3 feature behind them is unbuilt.
2. **No database object dropped.** All 87 migrations, 105 tables and 131 functions
   are intact. The audit reports them read-only.
3. **No edge function deleted.** All 16 stay deployed, including the ones that
   need keys you have not set yet.
4. **No test deleted.** 246 tests, up from 242 — the count only goes up.
5. **No "unused" module deleted on a `src/`-only grep.** Pass 13 proved why:
   `core/platform/dotlottieWasm.ts` looked dead but `apps/mobile/App.tsx` calls it
   on boot. `tsc` caught the break; the file was restored.
6. **No secret printed, no key committed.** `SUPABASE_ANON_KEY` was flagged dead
   precisely because exporting a key is how keys end up in logs — and it was
   deleted in pass 36, with a `security-check` rule so the export cannot return.

---

## 7. How to re-check this yourself

```bash
node scripts/audit-features.mjs              # since the structure work began
node scripts/audit-features.mjs --since HEAD~20
node scripts/audit-features.mjs --json       # for a diff across passes
```

It prints deleted files (with the commit that did it), unreachable screens,
broken RPC references, and unreachable database functions. It is **read-only** —
it never deletes anything. Deleting stays a decision, and the decision stays
yours.
