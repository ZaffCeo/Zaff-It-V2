# Zaffy — chalane ka poora plan (10,000 users, ₹0 se shuru)

Ye document do sawaalon ka jawab hai: **"Zaffy shuru se kyun nahi chala?"** aur
**"10k users aur unki queries free tier me kaise sambhalenge?"**

Numbers 2026 ke provider pages se liye gaye hain (source neeche). Free tiers
badalte rehte hain — launch se pehle apne console me confirm karo.

---

## 1. Zaffy shuru se kyun nahi chala — asli wajah

Code theek hai. Teen cheezein missing/kharaab thi:

### (a) Koi provider key hi nahi thi

`supabase/functions/zaffy-ai-assistant/index.ts` char providers support karta
hai, par `buildProviders()` sirf unhe banata hai jinki key maujood ho:

```
GEMINI_API_KEY                         →  GeminiProvider
GROQ_API_KEY                           →  OpenAICompatProvider (Groq)
OPENROUTER_API_KEY                     →  OpenAICompatProvider (OpenRouter)
CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_AI_TOKEN → OpenAICompatProvider (Cloudflare Workers AI)
```

Saare absent = `providers.length === 0` = har message par
*"Zaffy AI is temporarily unavailable (all providers down)"*. Yaani error
message sach bol raha tha — **koi provider configured hi nahi tha**.

### (b) Groq ka model ID mar chuka tha

Default `llama-3.3-70b-versatile` tha. Groq ne use **16 Aug 2026** ko free aur
Developer plans se hata diya (enterprise-only). Sirf Groq key hone par har call
400 deta. Ab `openai/gpt-oss-120b` (quality) aur `openai/gpt-oss-20b` (cheap) hai.

### (c) Gemini ka purana model free tier se nikal gaya

`gemini-2.0-flash` June 2026 me free tier se hata. Ab `gemini-flash-latest`
(quality) aur `gemini-flash-lite-latest` (cheap).

---

## 2. Ab kya badla (is PR me)

### Model routing — cost ka asli lever

Pehle **har round har model par sabse bada model** use karta tha. Ab
`supabase/functions/_shared/modelRouting.ts` decide karta hai:

| Query | Tier | Model |
| --- | --- | --- |
| "hi", "kaise ho", "app kaise chalti hai" | cheap | gpt-oss-20b / flash-lite |
| "order kahan hai", "atta ka price", "₹", "किलो", "पता" | quality | gpt-oss-120b / flash |
| 180+ characters (multi-part sawaal) | quality | |
| **tool result ke baad har round** | quality | (grounded answer, kabhi sasta nahi) |

Test: `apps/mobile/__tests__/zaffy-routing.test.ts` — 5 tests, 25 queries.

**Kyun ye matter karta hai:** ek chat average 2.2 model calls karti hai (1 intent
+ 1 answer, kabhi tool round). Bina routing har call quality model par jaati.
Routing ke baad ~55% calls cheap model par jaati hain — seedha ~50% cost kam.

### Prompt bhi chhota hua

System prompt me tool docs hain. Har call par wo dobara bhejna tokens jalata hai.
Ab cheap tier par sirf wahi tools document hote hain jo us role ke liye
relevant hain (customer = 6 tools, merchant = 11, admin = 9).

### Provider chain — har tier ka apna order

Order `supabase/functions/_shared/freeTier.ts` (`providerOrder`) me hai:

| Tier | Order |
| --- | --- |
| `quality` | Gemini Flash → Groq `gpt-oss-120b` → OpenRouter → Cloudflare `gpt-oss-120b` |
| `cheap` | Gemini Flash-Lite → Cloudflare `gpt-oss-20b` → Groq `gpt-oss-20b` → OpenRouter |

Kyun aisa:

- **Quality me Cloudflare last hai** — wo safety net hai, aur jo net pehle kharch
  ho jaaye wo net nahi hota. Grounded jawab wahan se aakhri rasta hai.
- **Cheap me Cloudflare Groq/OpenRouter se pehle hai** — greeting par Groq ka
  100/din aur OpenRouter ka 50/din pool kharch nahi hota. Wo bachat grounded
  jawabon ke liye rehti hai. Cloudflare ka pool sabse bada hai (10,000 neurons/din)
  aur 20b model sabse kam neurons khata hai.
- **Cheap tier par Gemini quality model par fallback nahi karta.** Flash-Lite ka
  500/din khatam hone par "hi" ko Flash (20/din) par bhejna poore din ke grounded
  budget ka 5% barbaad karta hai. Cheap traffic seedha agle provider par jaati
  hai. Quality tier me Flash-Lite aakhri rasta hai — chhote model ka grounded
  jawab bina jawab se behtar hai.
- **429 wala model 5 minute skip hota hai** (`_shared/providerCooldown.ts`,
  per `provider:model`). Isse har request par wahi fail call nahi hoti. Flash
  khatam ho to Flash-Lite chalta rehta hai kyunki cooldown model par hai,
  provider par nahi.

---

## 3. 10,000 users ka math — kya free me hoga?

### Load estimate (realistic pilot)

| Cheez | Maan lo |
| --- | --- |
| Registered users | 10,000 |
| DAU (local commerce, Makrana) | 25% = **2,500** |
| Zaffy use karne wale (30%) | **750** |
| Queries per active user per day | 1.8 |
| **Total queries/day** | **~1,350** |
| Model calls per query (avg) | 2.2 |
| **Total model calls/day** | **~2,970** |

### Free tier ki real capacity (Dec 2026)

| Provider | Limit | 2,970 calls/day? |
| --- | --- | --- |
| **Gemini 3.5 Flash-Lite** free | ~15 RPM / **500 RPD** per project | ⚠️ partial |
| **Gemini 3.8 Flash** free | ~5 RPM / **20 RPD** per project | ❌ |
| **Cloudflare Workers AI** | 300 RPM / 10,000 neurons/day (~147k output tokens) | ✅ sabse bada pool |
| **Groq** `gpt-oss-120b` | 100 req/day, 200k tokens/day (org-wide, 14 Dec 2026 se) | ❌ |
| **Groq** `gpt-oss-20b` | 100 req/day (alag bucket, per model) | ❌ |
| **OpenRouter** free models | ~50 req/day (no credit) / 1,000 req/day (10 credit) | ❌ |

**Seedha jawab: 10k registered / ~750 daily Zaffy users free tier me aaram se
nahi sambhalenge.** Gemini Lite (500/din) + Groq (100/din) + OpenRouter (50/din)
milkar ~650 requests/din dete hain; Cloudflare ka 10,000-neuron pool isse bada
hai, par wo neurons me ginta hai, requests me nahi — 20b model par bhi sab traffic
usme nahi aayegi. Chahiye ~3,000 calls/din, aur shaam 7–9 baje ka spike RPM limit
pehle tod dega.

### To options ye hain

| Option | Monthly cost | Capacity | Kaba tak chalega |
| --- | --- | --- | --- |
| **A. Sirf free tiers + queue** | ₹0 | ~1,000–2,000 calls/day | ~200–300 daily Zaffy users (pilot ka pehla mahina) |
| **B. Free + paid overflow (Groq Developer)** | ~$3–8 (₹250–700) | 250k tokens/min, 1,000 RPM | 10k users aaram se |
| **C. Gemini paid tier** | ~$5–15 | bahut zyada | 50k+ |
| **D. Self-hosted small model** | VPS ₹800+/mo | latency zyada, quality kam Hinglish/Marwari me | ❌ recommend nahi |

**Zaffy ka default ab Gemini free hai** — `gemini-3.8-flash` (quality) aur
`gemini-3.5-flash-lite` (cheap). Isliye Lite ka 500/din ka bucket important hai:
routing ke baad zyadatar traffic cheap tier me jaati hai, aur 20/din wala Flash
bucket sirf grounded answers khaata hai. Groq uske baad fallback hai.

**Mera recommendation: B.** Pilot ke pehle mahine A (₹0) se chalao — 200–300
daily users tak theek hai. Jaise hi din me 1,000 calls cross ho, Groq Developer
(~$3–8/mo) on kar do. Wo ek din ka chai se sasta hai aur 10k users tak
comfortable hai. Tab tak routing + caching (neeche) se cost aur kam rahegi.

---

## 4. Keys kaise lagayen (Supabase secrets)

```bash
# 1. Gemini — free, default primary (bina card ke milta hai)
#    https://aistudio.google.com/apikey
supabase secrets set GEMINI_API_KEY="AIza..."
#    Model IDs already code me hain, override karna ho to:
# supabase secrets set GEMINI_MODEL_QUALITY="gemini-3.8-flash"
# supabase secrets set GEMINI_MODEL_CHEAP="gemini-3.5-flash-lite"

# 2. Cloudflare Workers AI — sabse bada free pool (app already Cloudflare par hai)
#    Dashboard → Workers & Pages → AI → API token + account id
supabase secrets set CLOUDFLARE_ACCOUNT_ID="..." CLOUDFLARE_AI_TOKEN="..."
# supabase secrets set CLOUDFLARE_MODEL="@cf/openai/gpt-oss-120b"
# supabase secrets set CLOUDFLARE_MODEL_CHEAP="@cf/openai/gpt-oss-20b"

# 3. Groq — free, fast fallback (no card)
#    https://console.groq.com/keys (100 req/day free)
supabase secrets set GROQ_API_KEY="gsk_..."
# supabase secrets set GROQ_MODEL_QUALITY="openai/gpt-oss-120b"
# supabase secrets set GROQ_MODEL_CHEAP="openai/gpt-oss-20b"

# 4. OpenRouter — optional aakhri fallback (free models, 50/day)
#    https://openrouter.ai/keys
supabase secrets set OPENROUTER_API_KEY="sk-or-..."

# 5. Deploy
supabase functions deploy zaffy-ai-assistant --no-verify-jwt
supabase functions deploy parchi-ocr --no-verify-jwt
```

**Parchi OCR fallback:** `parchi-ocr` pehle Gemini (`GEMINI_OCR_MODEL`,
`GEMINI_OCR_FALLBACK_MODEL`) try karta hai. Gemini ka quota khatam ho (429), model
retire ho (404), ya key na ho, to wahi `CLOUDFLARE_ACCOUNT_ID` +
`CLOUDFLARE_AI_TOKEN` se Cloudflare vision model (`CLOUDFLARE_OCR_MODELS`, default
`@cf/qwen/qwen3.8-27b,@cf/meta/llama-3.2-11b-vision-instruct`) chalta hai. Yaani
scan band nahi hota. Llama vision ke liye Cloudflare account me Meta license ek
baat "agree" karna padta hai — pehla request `{"prompt":"agree"}` bhejo.

**Ek key bhi kaafi hai:** `buildProviders()` jitni keys mile utne providers
banata hai aur unke beech fallback karta hai. Gemini + Cloudflare dono lagao —
Gemini ka quota khatam ho to Cloudflare ka bada pool sambhal lega. Groq aur
OpenRouter tab lagao jab dono available hon, taaki chain poori ho.

Verify karne ka tareeka: app me Zaffy kholo aur "hi" bhejo. Jawab na aaye to
`supabase functions logs zaffy-ai-assistant` dekho — error `no provider
configured` aaye to key nahi lagi, `429` aaye to quota khatam.

---

## 5. Cache kahan rehta hai — teen parat

Sawaal "cache kahan rahega" ka jawab teen jagah hai, aur teeno ka kaam alag hai.
Order matter karta hai: jo pehle mil jaaye, wahi sasta.

### Parat 1 — Likhi hui FAQ (`supabase/functions/_shared/faq.ts`)

**Yahan kuch store nahi hota** — ye code me likhe jawab hain. Delivery ₹20,
₹199+ free, COD, medicine ₹69/₹99. Sabse sasta raasta: na model call, na
database. Bas ek string match.

Kyun pehle yahi: pilot ke day one par runtime cache **khaali** hota hai. Pehla
customer "delivery charge kitna hai" poochhega aur model call dega — tab tak.
FAQ in sawaalon ko din 1 se hi free kar deti hai.

Aur matching normalised tokens par hoti hai, exact text par nahi. Isliye ye
teeno ek hi jawab paate hain:

```
delivery charge kitna hai
delivery ka charge?
डिलीवरी चार्ज कितना है
```

**Numbers kaise sahi rehte hain:** answers migration SQL se copy nahi kiye — wo
`zaffy-faq.test.ts` se *check* hote hain. Test `004_seed_makrana.sql` aur
`069_medicine_delivery.sql` padhta hai; fee badle to test fail hota hai. Bina
test wala number prose me sad jaata hai.

### Parat 2 — Runtime cache (`zaffy_answer_cache` table)

Supabase Postgres me. Ye **FAQ se aage** ke sawaalon ke liye hai jo din me
badalte nahi: "aata ka daam", "ghar tak aata aata hai kya".

- **Key:** `hash(question + language + role)` — same sawaal, same jawab, ek
  hi row. `mr` aur `mwr` dono `mwr` par collapse hote hain, to purane client aur
  naye client ek hi cache hit paate hain.
- **TTL:** 12 ghante (shop facts ghante par badalte hain, minute par nahi).
- **Kahan:** `infrastructure/database/070_zaffy_answer_cache.sql`.
- **Kaun padh sakta hai:** koi client nahi. RLS on + zero policies = deny-all.
  Sirf edge function `service_role` se `zaffy_cache_lookup()` RPC ke through.

### Parat 3 — Model ke andar (provider-side)

Groq/Google apne aap repeated system prompt par cache lagate hain. Hamein kuch
nahi karna, par isliye system prompt **sthir** rakha gaya hai (date ke alawa) —
badalte prompt ka cache miss hota hai.

### Kya kabhi cache NAHI hota (ye rule sabse important hai)

| Kya | Kyun |
| --- | --- |
| Order status, wallet, cart, address | Ye *us* user ka data hai. Cache kiya to doosre ko chala jaayega. |
| Tool loop se nikla koi bhi jawab | Wo is user ke row par grounded tha. |
| Action proposal wala jawab | Adhoora transaction hai. |
| "Provider down" ka jawab | Outage poore TTL ke liye pin ho jaayega. |
| Merchant/admin ke jawab | Role-scoped hote hain. |

Guard `_shared/answerCache.ts` me hai aur `zaffy-cache.test.ts` use test karta
hai — kyunki cache bug UI me dikhta nahi, sirf galat data dikhta hai.

**Total bachat ka andaza:** FAQ ~15% (day 1 se), runtime cache ~5–10% (kuch din
me bharta hai), prompt caching ~10% tokens. Milkar ~25–30% calls bachti hain.

### Parat 2 ko aur aage badhane ke 2 tareeke

1. **Semantic matching** — "delivery ka charge" aur "delivery fee kitni" abhi
   do keys hain. Embeddings se ek ho sakte hain, par ye ek naya provider
   (embeddings bhi free tier me limit khaate hain) aur complexity laata hai.
   Pilot ke liye exact-hash kaafi hai; 10k users par sochna chahiye.
2. **Pre-seed from real asks** — pehle mahine ke `zaffy_messages` se top 50
   sawaal nikaalo aur unhe `faq.ts` me daal do. Ye sabse zyada fayda dega
   kyunki wo sawaal *asli* hain, anuman nahi.

## 6. Kya monitoring chahiye

`zaffy_tool_audit_logs` table already hai (provider failures yahan likhte hain).
Launch se pehle teen cheezein dekho:

- **Calls/day** — `usage_logs` se. 800 cross ho to Groq Developer on karo.
- **% cheap tier** — 45% se kam ho to routing rules tight karo.
- **aiDegraded rate** — 2% se zyada ho to key/quota problem hai.

> **Quota vs outage:** failure par `logUsage()` usage row me `status` =
> `'quota'` / `'timeout'` / `'error'` likhta hai, aur audit row
> (`zaffy_tool_audit_logs`) ke `sanitized_input` me `kind` aur `error` jaate
> hain. Audit table ka `result_status` ab bhi `'error'` hai (check constraint
> sirf success/denied/error/expired/stale allow karta hai), isliye quota aur
> outage alag dekhne ke liye `sanitized_input->>'kind'` ya `zaffy_usage_logs.status`
> par filter karo.

---

## Sources

- Groq rate limits (org-wide, per-model free buckets, model shutdowns):
  <https://console.groq.com/docs/rate-limits>
- Gemini rate limits (per project, AI Studio me dikhte hain):
  <https://ai.google.dev/gemini-api/docs/rate-limits>
- OpenRouter free-model limits: <https://openrouter.ai/docs/api-reference/limits>
