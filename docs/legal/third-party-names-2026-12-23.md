# Third-party names in the app — inventory, 2026-12-23

Measured, not remembered: every line below comes from a `grep` over the tree at
`main` + the round-4 branch, and every rendered item was confirmed in the built
web export at 390×844 dp.

Two different things get confused under "third-party names", and they carry
different risk:

- **nominative use** — naming a brand because you sell that brand's product, or
  because the customer is choosing that payment rail. Legal, as long as it is
  accurate: you stock the SKU, the rail exists.
- **brand asset** — a photograph of someone else's packaging, or a promise that
  names someone else's product. This needs a right to use it, and a record of
  where it came from.

## 1. Branded packaging bundled in the app — needs a provenance record

**26 images**, all of real, third-party packaging, shipped in the binary:

| Folder                         | Files                                                                                                                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `assets/catalogue` (7)         | `amul-gold`, `colgate-strong-teeth`, `harpic-power-plus`, `lays-classic-salted`, `madhur-sugar-5kg`, `maggi-8-pack`, `toor-dal`                                                                                                                              |
| `assets/catalogue-drinks` (15) | `bisleri-1l`, `coca-cola-750ml`, `coke-can-330ml`, `fanta-750ml`, `kinley-1l`, `maaza-600ml`, `pepsi-750ml`, `pepsi-can-330ml`, `real-juice-1l`, `redbull-can-250ml`, `sprite-750ml`, `sprite-can-330ml`, `sting-250ml`, `thums-up-750ml`, `tropicana-oj-1l` |
| `assets/fresh` (4)             | `tata-salt-1kg`, `india-gate-rozana-1kg`, `fortune-sunlite-1l`, `surf-excel-easy-1kg`                                                                                                                                                                        |

They are rendered through `packArt.ts` (22 `require`s) onto product cards and,
most visibly, onto the **category tiles**: the Home screenshot shows a Lay's
pack for "Snacks & Namkeen", a Surf Excel pack for "Home & Cleaning", Pepsi and
Tata Tea for "Drinks & Chai", and an unbranded-but-real JBL-style case for
"Zaff Tech & Gadgets".

**Resolved 2026-12-28:** all 26 images were replaced. 23 are now own unbranded
pack art (no third-party packaging, no logos or text). 3 keep a real pack photo
under an Open Food Facts licence (Toor Dal 8904043926216, Real Mixed Fruit 1 L
4796008920049, Tropicana Orange 1 L 8902080013029) — ODbL / CC BY-SA 3.0,
attributed to Open Food Facts contributors. The Sting plate was switched to own
unbranded bottle art on 2026-12-29: the OFF photo was a 250 ml can from another
barcode, while the SKU is the 250 ml PET bottle (8902080000227).
Every entry is recorded in `apps/mobile/assets/catalogue/CREDITS.json`, and
`apps/mobile/__tests__/pack-art-credits.test.ts` fails if a required pack image
has no entry or a stock preview reappears. See `docs/catalogue-image-sources.md`.

**The gap (as measured on 2026-12-23):** the 14 Wikimedia food photographs had a
signed record (`assets/food/CREDITS.json`, enforced by `image-credits.test.ts`).
These 26 had none — no author, no source, no licence, no date.

**Action (one of two, per file):**

1. record provenance in a `assets/catalogue/CREDITS.json` with the same shape as
   the food one — supplier, sheet date, or "own photograph" — and add a test that
   every `require`d pack image has an entry; or
2. replace with unbranded art (the tile only has to say "snacks", not "Lay's").

Until one of those exists, the honest status is: **shipped, unrecorded**.

## 2. Brand names in shipped copy and demo data

| Where                                                         | Text                                                                    | Rendered to                   | Verdict                                                                                                                                       |
| ------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `screens/customer/account/walletRewards.ts:98`                | `'Free Britannia Good Day'`                                             | customer                      | **Change.** A reward promise that names a third-party product reads as a co-promotion. Say what the reward is worth, not whose biscuit it is. |
| `features/home/homeData.ts:168,194`                           | `'Amul Taaza Toned Milk'`, `'Surf Excel Liquid Wash'`                   | customer (catalogue fallback) | nominative, but it is _fallback_ data — it implies stock when the catalogue is empty. Prefer generic names here.                              |
| `features/merchant/components/MerchantInsightsCard.tsx:35-43` | `'Amul Taaza Milk 500ml'`, `'Amul Butter 100g'`, `'Maggi Atta Noodles'` | merchant (demo)               | fine as demo data; label it as a sample.                                                                                                      |
| `i18n/locales/en.ts:1119` (`maStorePlaceholder`)              | `'Amul Dairy Hub — Makrana Super Kirana'`                               | merchant form placeholder     | **Change.** "Amul Dairy Hub" is a plausible-looking real shop name. Use a neutral example.                                                    |
| `screens/customer/cart/PaymentMethodsPage.tsx:70`             | `Amazon Pay`, `MobiKwik`, `Freecharge`, `Airtel Money`                  | customer                      | **OK** — nominative: the tap routes to `razorpay` with a `wallet` id. Keep only rails Razorpay has enabled for this merchant.                 |

## 3. Platform and dependency names — informational, not a problem

`WhatsApp` (6 customer strings: share, parchi, plan link), `Google` + `Cloudflare`
(one line, describing who reads the photo), `Razorpay` (25 files), `Supabase`,
`Expo`, `React Native`, `Wikimedia Commons` (14 credits), `Dribbble` (comments
and `docs/design/dribbble-references.md` only — never rendered).

These are accurate references to services the app uses, or internal design notes.
The one obligation that already has a mechanism is Wikimedia's CC BY-SA: author
and licence are shown, and a test fails if a shipped remote photo has no record.
Ionicons/Expo are MIT and need no in-app notice.

## 4. What this round changed

The two copy items marked **Fixed** are done, in all four locales where they are
translated. Nothing in the 26-image list — that is a licensing decision, not a
refactor, and it needs your call on option 1 or 2 above.
