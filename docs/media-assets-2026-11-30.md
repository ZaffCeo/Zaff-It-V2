# Drive Media → App Assets (Wave 20, 2026-11-30)

Source: founder's Google Drive `Zaff-It/` folder (staged to `google_drive/` via connector).
Processing: PIL — white-background removal (chroma+brightness keyed, bottom-zone shadow strip),
alpha feathering, circle mask (coin), square trim, right-side art crops (360×360), wide resize.

| Drive file | Processed asset | Used at |
| --- | --- | --- |
| `New ZaffCoin` (2048²) | `apps/mobile/assets/zaffcoin.png` (512² transparent, circle-masked) | Wallet hero coin face, header chip, reward rows, home coin chip — all `require('zaffcoin.png')` sites |
| `New Zaff wallet` (2048²) | `apps/mobile/assets/wallet-hero.png` (transparent cutout) | WalletScreen "Debit & Credit Cards — Coming Soon" teaser (SOON pill) |
| `image_39baf4ab.jpg` (Kwick 25-30 MINS) | `apps/mobile/assets/banner-art-kwick.jpg` (right-art crop) | Home carousel slide 1 — 'Superfast Delivery at Your Doorstep!' |
| `1795863948234.png` (Farm-Fresh Mandi) | `banner-art-mandi.jpg` (crop) + `banner-mandi-wide.jpg` (1280w) | Home carousel slide 2 — 'Farm-Fresh Fruits & Veggies!' (wide strip reserved for future web/banner use) |
| `image_9b9c4391.jpg` (Ask Zaffy) | `apps/mobile/assets/banner-art-zaffy.jpg` | Home carousel slide 3 — 'Need It? Zaff-It!' (opens ZaffyChat) |
| `image_2b7abaff.jpg` (Same Day) | `apps/mobile/assets/banner-art-sameday.jpg` | Home carousel slide 4 — 'Delivered Today, Right on Time!' |
| `image_67450b02.jpg` (Pickup) | `apps/mobile/assets/banner-art-pickup.jpg` | Home carousel slide 5 — 'Locate & Pick Up In-Store!' |

Notes:
- Banner text is baked into the founder's art; slides carry matching headline/badge/sub so
  the GradientBanner text agrees with the visible mascot art (Kwick badge keeps the founder
  ETA rule: 25-30 MINS).
- Old `banner-fresh-basket.jpg` retained (may return as a deal slide).
- App icon/splash unchanged — already the 2026-11-27 founder logo set.

## W24 additions (2026-11-30)
| Drive file | Asset | Usage |
|---|---|---|
| `Zaffy Mascot Logo` (`1hr6x9WjAeEK0ty0KYaG490MKbEN3OSMK`) → AI face close-up → PIL white→transparent crop | `apps/mobile/assets/zaffy-face.png` | Home header brand chip (typewriter line ke saath) |
| AI-generated festive art (`banner-festival-raw.png`, staged) → 720² jpg | `apps/mobile/assets/banner-festival.jpg` | Carousel FIRST slide — UPCOMING FESTIVAL badge, CTA → Ask Zaffy |

## W25 additions (2026-11-30)
| Drive file | Asset | Usage |
|---|---|---|
| `Product Details Screen` (`1mgQYtNaVVYtBtUhtf_5vlchyhEbiTQ4c`) | design source (PNG mock) | ProductDetailScreen full rebuild — warm-cream hero + floating chips, yellow size card, local-shop rows, yellow CTA (palette in D constant) |
| `New Zaffy mascot` (`1mQFbigCwEAxvFHcvvBTllwDLreUvQN4q`) → PIL face crop + grey→transparent + largest-component cleanup | `apps/mobile/assets/zaffy-face.png` (v2, tiger) | Home header brand chip (replaces robot close-up) |

## W26 (2026-11-30) — push infra note
| Source | Asset/Artifact | Usage |
|---|---|---|
| Drive scan (3x) | 0 new uploads (latest = W25 batch: Product Details Screen + New Zaffy mascot) | — |
