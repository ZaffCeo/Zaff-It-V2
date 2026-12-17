# User-ready by 20 January — CTO plan

**Written 2026-11-26.** Today → 20 Jan is **8 weeks / 55 days**. This is the plan I would
put in front of the founder, in the order I would spend the money.

## Where the product actually stands (measured today, not estimated)

| Layer | State |
| --- | --- |
| Mobile/web app | 92 screens, 489 files, doctor **0 errors / 0 warnings**, tsc/eslint/structure/i18n all green |
| Database | **93 tables**, 26 edge functions, RLS + grant audits in CI |
| Catalogue | **462 products** live, 167 of them `unverified` (queue built, no UI yet) |
| Orders | cart → checkout → COD + Razorpay order flow built; payments **fail-closed** without live keys |
| ReUse | 6 tables built, **0 rows** — no supply |
| Perf | `jsTotalKB` 4734/4800 ✓, locales 834/900 ✓, images 3071/2700 ✗ |
| Observability | `app_events` live end-to-end (as of today) |

**Backend built but not on any screen** — 7 of 24 functions are never called from the app:
`catalog-enrich`, `catalog-ingest`, `sku-image-ingest`, `pack-specs`, `notify-sweep`,
`send-sms-hook`, `razorpay-reconcile`. Each one is a feature that exists on paper and is
invisible to a user.

## The honest read

The code is in better shape than the product. Nothing is on fire; **nothing is finished
either**. For a 20 Jan launch the constraint is not features — it is **four loops that do
not close**: catalogue → shelf, order → notification, money → ledger, ReUse → supply.

## Four weeks of work, in order

**Week 1 (27 Nov – 3 Dec) — close the catalogue loop.**
Wire `CatalogReviewScreen` to `admin_catalogue_review` + `admin_catalogue_decide`; list
the top ~120 SKUs on the Zaff Fresh godown with merchant rate; seller photo uploader using
`variantKeys()` (Supabase Storage now, R2 the day creds land). *Exit test:* a customer
opens Home, taps a category, sees a real photo, adds to cart, and the item is in stock.

**Week 2 (4 – 10 Dec) — close the money loop.**
Razorpay LIVE keys + one real ₹1 order + refund + `razorpay-reconcile` wired to the
payments screen; F9 payment screen finished; COD round-trip on a device. *Exit test:*
money in, money back out, both visible in admin with a reference id.

**Week 3 (11 – 17 Dec) — close the order loop.**
Notifications: token registration + status push + WhatsApp/SMS fallback (`notify-sweep`,
`send-sms-hook` are already written — call them). Rider dispatch: assignment, reassign,
one order at a time. *Exit test:* a customer places an order and never has to open the app
to know what happened.

**Week 4 (18 – 24 Dec) — close ReUse + hardening.**
ReUse supply (founder: 20 real listings with real photos), report/block, chat safety;
backup restore drill; `imagesTotalKB` to green. *Exit test:* a real second-hand item is
listed, searched, and messaged about without any manual step.

**Weeks 5–7 (25 Dec – 14 Jan) — user-readiness, not features.**
Empty/error/offline states on all 92 screens; i18n pass (Hindi review by a native
speaker, not a machine); first-run onboarding in under 60 seconds; Play Store assets,
privacy policy, data-deletion path; crash-free session measurement from `app_events`;
load test with 50 real users from Makrana.

**Week 8 (15 – 20 Jan) — freeze.**
No new code after 15 Jan. Bug-fix only, daily device sweep, store submission, and a
rollback plan that someone other than the founder has read.

## What I would *not* build before launch

Group orders, ZAFF Move, print/xerox, eco-bag hub, city expansion, EMI screen, tier
celebrations. All six are in the backlog and all six cost more than they return in a
single-city pilot. They are also the fastest way to miss 20 January.

## Risks, ranked

1. **Payments keys** — nothing customer-visible ships without them. Founder-only, week 2.
2. **Catalogue depth** — 16 listed SKUs is not a grocery app. Week 1 is the whole bet.
3. **Notifications** — an unannounced delivery is a support call, and there is one rider.
4. **ReUse supply** — code is done; without 20 real listings the feature is a museum.
5. **`imagesTotalKB`** — a gate, not a customer problem. Green by week 4 or accept in
   writing.
