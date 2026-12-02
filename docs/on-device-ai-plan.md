# On-device AI — what we can ship in this app

**Status:** research / decision doc · written 2026-12-02
**Question it answers:** can ZAFF-IT run a 2.2 MB-class vision model (Cactus
"Mirage") locally, and what is Hugging Face's role?

---

## TL;DR

| | Verdict |
|---|---|
| **Devanagari font** | ✅ **Shipped** — PR #105. Web 118 KB woff2 + native TTFs. |
| **Mirage on device** | ⚠️ **Possible, but not in Expo Go / not on web today.** Needs a custom dev build + FFI shim. Mirage reads **Latin script only**. |
| **Hugging Face** | ✅ **Yes — as the model *distribution* layer**, not a runtime. It is where weights live; your app still needs an inference engine. |

---

## 1. Mirage — what it actually is

| Property | Value |
|---|---|
| Params | 51.3 M (7.8 M image encoder + 40.8 M decoder + 2.6 M OCR/spatial heads) |
| Size | **21.6 MB** file, 2-bit "Cactus Quants" = the "22 MB" figure |
| Speed | 74 ms on Samsung Galaxy S26 **NPU**, 107 ms CPU (vendor claim) |
| Licence | **Apache-2.0** (weights + engine) |
| Does | scene description, object detection + boxes, segmentation masks, spatial relations, structured field extraction, short reasoning trace |
| **Does NOT** | ❌ **Devanagari OCR** — text reader is **Latin script only** (95 printable ASCII + Latin-1 + Latin Extended-A) |
| Languages out | EN · DE · FR · ES · IT · NL · PL — **no Hindi** |

### Why it is *not* a Zaffy replacement
- **Zaffy** (`zaffy-ai-assistant` edge function) is a **text orchestrator**: JWT identity,
  tool registry, cart writes, order proposals with confirmation, RLS-respecting queries.
  Mirage has no language understanding of that kind — it is a perception model that
  emits JSON about a picture. It cannot replace the orchestrator.
- **parchi-ocr** already does handwritten Hindi/Hinglish parchi → cart items via
  Gemini vision. Mirage's OCR is **Latin-only**, so it cannot replace that either.
  It could only ever be a *pre-processor* (detect regions, boxes) feeding Gemini.

---

## 2. Can Mirage go into the app? Three routes

### Route A — `cactus-react-native` (Nitro module) · ⚠️ not for Mirage yet
- `npm i cactus-react-native` → 27 MB tarball, **137 MB Android JNI libs**, needs
  `react-native-nitro-modules`. Requires a **custom dev build** (no Expo Go, no EAS-free path).
- Its JS surface (`src/specs/Cactus.nitro.ts`) exposes:
  `init · complete · prefill · tokenize · embed · imageEmbed · ragQuery · transcribe · vad`
- It **does** ship an `images?: string[]` field on messages and a *vision-capable*
  model (`lfm2-vl-450m`), i.e. a full VLM — **not** Mirage.
- **No `describe()` / `cactus_describe` binding** in the TypeScript spec.
- Verified from the shipped binary: the iOS xcframework **does** export `cactus_complete`
  and has a `cactus::ffi::CloudCompletionResult` path — the engine is Cactus 4.x.
- ⚠️ Also present: `libcurl.a`, `libmbedtls.a` → **`cloudHandoff` / telemetry** paths.
  Must be pinned off and reviewed before shipping (privacy + app-store disclosure).

### Route B — direct FFI against `libcactus.a` · ✅ the actually-supported path
Per Cactus's own Flutter reference implementation (`cactus-pocket`, `mirage-chat-app`):

1. Download from the **`Cactus-Compute/cactus` HF repo**, `releases/4.x/`:
   `android-arm64/libcactus.a` + `cactus.h`, `ios-arm64/libcactus.a` + `cactus.h`
2. Download `mirage.cact` (**21,611,043 bytes**, SHA-256 pinned) from `Cactus-Compute/mirage`
3. Write a small C/C++ shim exposing `cactus_load / cactus_models / cactus_last_error / cactus_describe`
4. Expose it to RN through a Nitro/TurboModule (or JSI), call from a background thread
5. Android: `minSdk 24` ✅ (we already target 24), arm64-v8a first
6. iOS: link `libc++_tbd` in the Runner target

**Cost:** a native module + C shim + custom dev build + EAS profile change.
**Effort:** ~1–2 weeks for a working spike, more for production hardening.
**Measured on a real Android 15 phone** (Cactus's own Flutter app): `cactus_load` 38 ms,
512×512 `cactus_describe` **273 ms**, ~165 MB native heap after inference.

### Route C — WebAssembly in the browser · ⚠️ demo-only
Cactus ships a **1.2 MB WASM engine**; Mirage works in a `<canvas>` demo but a cold
start is **2.9 s on headless Chromium** and Cache Storage is evictable, so every
eviction re-downloads 21.6 MB. Not acceptable for a quick-commerce checkout flow.

---

## 3. Where Mirage would actually earn its keep (honest list)

| Use case | Fit | Note |
|---|---|---|
| **Delivery photo proof** (POD, on backlog) | ✅ **Best fit** — verify "parcel at door" vs "empty street" offline, no upload of customer premises | Latin-only is fine here; the reasoning trace + boxes is what you want |
| **Product photo → category/attributes** for merchant onboarding | ✅ good | run on-device before upload; pairs with `catalog-enrich` |
| **Parchi / receipt OCR (Hindi)** | ❌ **No** | Devanagari not supported; keep Gemini `parchi-ocr` |
| **Zaffy chat / cart / orders** | ❌ **No** | needs tool-calling + identity; Mirage is perception-only |
| **Rider "damaged package" evidence** | ✅ good | offline, private, 107 ms |

---

## 4. Hugging Face — what role it plays

**Hugging Face is the distribution layer, not a runtime.** Everything above is hosted there.

| What HF provides | What it does **not** provide |
|---|---|
| Model weights + `config.json` + `model card` (`hf_hub_download` / HTTP `resolve/main/<file>`) | On-device inference (needs llama.cpp / Cactus / ExecuTorch) |
| Dataset hosting for fine-tunes | A React Native or Expo binding |
| **Inference Providers** (server-side, per-token billing) | Offline capability |

### Three concrete ways HF serves ZAFF-IT

**1. Weight hosting (needed for Route B)** — pin a revision and verify the SHA-256:
```
https://huggingface.co/Cactus-Compute/mirage/resolve/<revision>/mirage.cact
rev 76c1e9e5… · 21,611,043 bytes · sha256 4249a0f7… · Apache-2.0
```
Never point the app at `main` — the `.cact` ABI moves in lockstep with the engine release.

**2. Server-side HF Inference for the edge functions (fastest win, no app rebuild)**
`zaffy-ai-assistant` already has a provider abstraction:
```ts
interface AIProvider { name; models(); generate(req, model) }
```
A Hugging Face provider is a **~30-line `OpenAICompatProvider`** subclass pointed at
`https://router.huggingface.co/v1` with an `HF_TOKEN`. That gives you Qwen/Llama/etc.
as an extra fallback in the existing retry chain — no mobile code, no schema change.
This is the honest "Hugging Face kaam aa sakta hai" answer for *today*.

**3. Model discovery for on-device candidates** — browse by `base_model`, licence,
size and downloads. That is how you'd pick a multilingual OCR model that *does* read
Devanagari when you replace/augment `parchi-ocr`.

### ⚠️ Sandbox note
`huggingface.co` is **not reachable** from this agent sandbox (SSL blocked, DNS for
`cdn-lfs` fails), so weights cannot be downloaded or bundled here. All HF steps are
**your** machine / CI steps. Facts above come from the Cactus blog, HF model cards and
the two open reference implementations, not from a local download.

---

## 5. Recommended order (respecting the "small phase-PRs" rule)

| Phase | Work | Risk |
|---|---|---|
| **0** | *(done)* Devanagari font — PR #105 | none |
| **1** | HF `OpenAICompatProvider` in `zaffy-ai-assistant` + `HF_TOKEN` secret + usage-log row | low, server-only, no app release |
| **2** | Mirage spike in a **separate branch + custom dev build**, `cactus_describe` on delivery photos only, feature-flagged | medium — native toolchain |
| **3** | POD integration (VALUE #4) on top of the spike, offline-first, upload remains optional | medium |

Phase 1 is the one I would do next — it is a handful of lines behind an existing
abstraction and cannot break the app.

---

## 6. Hard constraints to keep

- **No `cloudHandoff`, no telemetry** enabled when the Cactus engine is linked
  (`libcurl`/`mbedtls` are in the artifact — verify at build time).
- **Pin by revision + SHA-256**, never `main`.
- **Do not put Mirage in the checkout path.** 273 ms + 165 MB heap is a rider-phone cost.
- **Keep Gemini `parchi-ocr`** for Hindi handwriting; Mirage has no Devanagari OCR.
- **Web stays font-only** — no 21.6 MB model download in the PWA.
