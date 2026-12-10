# ZISE Mobile Integration Guide (`@zaff-it/mobile`)

This guide covers installing and integrating the **ZISE (ZAFF-IT Image & Storage Engine)** mobile client, `ZiseImage` component, and `useZiseUpload` hook across ZAFF-IT's Expo ~57.0.0 / React Native 0.86.0 screens.

---

## 1. Install Required Expo Packages

Run from `apps/mobile`:

```bash
npx expo install expo-image expo-image-manipulator
```

Ensure the following public environment variables are set in `.env`:

```env
EXPO_PUBLIC_ZISE_GATEWAY_URL=https://zise-media-gateway.<your-subdomain>.workers.dev
EXPO_PUBLIC_ZISE_CDN_URL=https://media.zaff-it.in
```

---

## 2. Core Modules Created

| Module | Path | Purpose |
| :--- | :--- | :--- |
| **ZISE Client** | `apps/mobile/src/services/ziseClient.ts` | On-device WebP compression, lossless medical pass-through, presigned Tigris uploads, `/confirm`, and `getPrivateSignedUrl()` |
| **ZiseImage** | `apps/mobile/src/components/ZiseImage.tsx` | `expo-image` wrapper with blurhash shimmer, `memory-disk` cache for public assets, `cachePolicy="none"` for private docs, tap-to-retry, and `prefetchZiseImages()` |
| **useZiseUpload** | `apps/mobile/src/hooks/useZiseUpload.ts` | Non-blocking upload progress, 4G exponential-backoff retries with idempotency keys, and OCR status polling |

---

## 3. Screen-by-Screen Integration Checklist

### A. Home Screen (`CustomerHomeScreen.tsx`)
- [ ] Replace `<Image />` on product cards and category tiles with `<ZiseImage variant="card" />` (`320px` max WebP).
- [ ] Pass `blurhash` (or use the built-in Warm Cream default) and `transitionMs={180}` for smooth FlashList scrolling.
- [ ] Hook `FlashList`'s `onEndReached` cursor pagination callback to `prefetchZiseImages(nextPageItems, 'card')` so upcoming product thumbnails are warm in `memory-disk` cache before scrolling into view.
- [ ] Never pass private assets to `prefetchZiseImages()`.

### B. Product Detail Screen (`ProductDetailScreen.tsx`)
- [ ] Render the hero product image with `<ZiseImage variant="detail" contentFit="contain" />` (`640px` WebP).
- [ ] When the user opens the full-screen pinch/zoom modal, switch to `<ZiseImage variant="zoom" />` (`1080px` WebP).
- [ ] Keep `isPrivate={false}` (default) so product detail images leverage `memory-disk` caching.

### C. Zaff Meds (Prescription & Medical Docs)
- [ ] Upload prescriptions using `useZiseUpload()` with `namespace: 'medical-private'`.
- [ ] **Lossless Rule:** `ziseClient.ts` automatically skips `expo-image-manipulator` for `medical-private` so exact original JPG, PNG, HEIC, or PDF bytes are preserved for pharmacist legibility.
- [ ] Observe `ocrStatus` from `useZiseUpload()` (`processing` -> `needs_review` / `verified`) and show non-blocking status feedback while the user continues browsing.
- [ ] Render any prescription preview using `<ZiseImage isPrivate assetId={assetId} />` so `cachePolicy="none"` is strictly enforced and short-lived signed URLs are fetched via `getPrivateSignedUrl(assetId)`.

### D. Rider Delivery Proof (`RiderDeliveryOtpScreen.tsx`)
- [ ] Capture doorstep/handover photo and upload via `useZiseUpload()` with `namespace: 'order-private'`.
- [ ] **Free-Tier Storage Guardrail:** `ziseClient.ts` automatically compresses `order-private` photos to `720px` WebP (`quality: 0.72`, ~40–60KB) to protect the Supabase 1GB free tier.
- [ ] On flaky Makrana 4G networks, `useZiseUpload()` automatically retries with exponential backoff + jitter while reusing the same `idempotency_key` to avoid duplicate uploads.
- [ ] Display proof thumbnails using `<ZiseImage isPrivate assetId={proofAssetId} variant="card" />` (`cachePolicy="none"`).

### E. Parchi-Scan (Handwritten List / Bill OCR)
- [ ] Upload handwritten *parchi* photos using `useZiseUpload()` with `namespace: 'medical-private'` (or `enableOcrPolling: true` to preserve lossless edge contrast for Hindi/English handwriting).
- [ ] Subscribe to `ocrItems`, `ocrText`, and `ocrStatus` from `useZiseUpload()` to populate the reviewable cart checklist once status reaches `needs_review` or `verified`.
- [ ] Provide a retry button bound to `retry()` if `phase === 'error'` after 4G retries are exhausted.

---

## 4. Performance & Privacy Guardrails

1. **Zero Main-Thread Blocking:** `prepareZiseVariants()` runs `160px`, `320px`, and `640px` WebP generation in parallel via `Promise.all`; `useZiseUpload()` keeps OCR polling asynchronous.
2. **Strict Private Cache Isolation:** Any `isPrivate` `ZiseImage` enforces `cachePolicy="none"` and `prefetchZiseImages()` skips `isPrivate: true` items so prescriptions and medical docs never enter shared disk cache.
3. **4G Idempotency:** Every upload generates a deterministic/scoped `idempotency_key` reused across automatic and manual retries.
4. **Bandwidth & Storage Budget:** `order-private` is capped at `720px` WebP (~40–60KB), and catalog cards cap at `320px` WebP.
