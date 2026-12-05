# Zaffy — chalane ka poora plan (10,000 users, ₹0 se shuru)

Ye document do sawaalon ka jawab hai: **"Zaffy shuru se kyun nahi chala?"** aur
**"10k users aur unki queries free tier me kaise sambhalenge?"**

Numbers 2026 ke provider pages se liye gaye hain (source neeche). Free tiers
badalte rehte hain — launch se pehle apne console me confirm karo.

---

## 1. Zaffy shuru se kyun nahi chala — asli wajah

Code theek hai. Teen cheezein missing/kharaab thi:

### (a) Koi provider key hi nahi thi

`supabase/functions/zaffy-ai-assistant/index.ts` teen providers support karta
hai, par `buildProviders()` sirf unhe banata hai jinki key maujood ho:

```
GEMINI_API_KEY   →  GeminiProvider
GROQ_API_KEY     →  OpenAICompatProvider (Groq)
OPENROUTER_API_KEY → OpenAICompatProvider (OpenRouter)
```

Teenon absent = `providers.length === 0` = har message par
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

### Free tier ki real capacity (Nov 2026)

| Provider | Limit | 2,970 calls/day? |
| --- | --- | --- |
| **Groq** `gpt-oss-120b` | 1,000 req/day, 200k tokens/day (org-wide) | ❌ 1/3 |
| **Groq** `gpt-oss-20b` | 1,000 req/day (alag bucket, per model) | ❌ |
| **Gemini** Flash free | RPM/RPD Google publish nahi karta; community readings 5–15 RPM, 20–500 RPD | ❌ bahut kam |
| **OpenRouter** free models | ~50 req/day (no credit) / 1,000 req/day (10 credit) | ❌ |

**Seedha jawab: 10k registered / ~750 daily Zaffy users free tier me nahi
sambhalenge.** Free tier ~1,000–2,000 calls/day deta hai; chahiye ~3,000 — aur
usme bhi spike (shaam 7–9 baje) aayega jab RPM limit pehle tootegi.

### To options ye hain

| Option | Monthly cost | Capacity | Kaba tak chalega |
| --- | --- | --- | --- |
| **A. Sirf free tiers + queue** | ₹0 | ~1,000–2,000 calls/day | ~200–300 daily Zaffy users (pilot ka pehla mahina) |
| **B. Free + paid overflow (Groq Developer)** | ~$3–8 (₹250–700) | 250k tokens/min, 1,000 RPM | 10k users aaram se |
| **C. Gemini paid tier** | ~$5–15 | bahut zyada | 50k+ |
| **D. Self-hosted small model** | VPS ₹800+/mo | latency zyada, quality kam Hinglish/Marwari me | ❌ recommend nahi |

**Mera recommendation: B.** Pilot ke pehle mahine A (₹0) se chalao — 200–300
daily users tak theek hai. Jaise hi din me 1,000 calls cross ho, Groq Developer
(~$3–8/mo) on kar do. Wo ek din ka chai se sasta hai aur 10k users tak
comfortable hai. Tab tak routing + caching (neeche) se cost aur kam rahegi.

---

## 4. Keys kaise lagayen (Supabase secrets)

```bash
# 1. Groq — sabse zaroori (free, no card)
#    https://console.groq.com/keys
supabase secrets set GROQ_API_KEY="gsk_..."
#    Model IDs already code me hain, override karna ho to:
# supabase secrets set GROQ_MODEL_QUALITY="openai/gpt-oss-120b"
# supabase secrets set GROQ_MODEL_CHEAP="openai/gpt-oss-20b"

# 2. Gemini — free, backup ke liye (bina card ke milta hai)
#    https://aistudio.google.com/apikey
supabase secrets set GEMINI_API_KEY="AIza..."

# 3. OpenRouter — optional teesra fallback (free models)
#    https://openrouter.ai/keys
supabase secrets set OPENROUTER_API_KEY="sk-or-..."

# 4. Deploy
supabase functions deploy zaffy-ai-assistant --no-verify-jwt
```

**Ek key bhi kaafi hai:** `buildProviders()` jitni keys mile utne providers
banata hai aur unke beech fallback karta hai. Groq + Gemini dono lagao — ek ka
quota khatam ho to doosra sambhal lega.

Verify karne ka tareeka: app me Zaffy kholo aur "hi" bhejo. Jawab na aaye to
`supabase functions logs zaffy-ai-assistant` dekho — error `no provider
configured` aaye to key nahi lagi, `429` aaye to quota khatam.

---

## 5. Cost aur bhi kam karne ke 3 tareeke (aage)

1. **Answer cache** — "delivery charge kitna hai", "shop timing" jaise sawaal
   roz 100 baar aate hain. Ek `zaffy_answer_cache` table (query_hash → reply,
   24h TTL) se inme **zero** model calls lagte. Anuman: 15–20% queries.
2. **Prompt caching** — OpenAI-compat providers repeated system prompt par
   discount dete hain. System prompt abhi har call me jaata hai; Groq cached
   tokens ko limit me nahi ginta (docs me likha hai). Iska seedha fayda hai.
3. **Streaming off rakho** — abhi non-stream hai, jo cost ke liye acha hai
   (streaming se pura answer generate hota hai chahe user padhna band kar de).

---

## 6. Kya monitoring chahiye

`zaffy_tool_audit_logs` table already hai (provider failures yahan likhte hain).
Launch se pehle teen cheezein dekho:

- **Calls/day** — `usage_logs` se. 800 cross ho to Groq Developer on karo.
- **% cheap tier** — 45% se kam ho to routing rules tight karo.
- **aiDegraded rate** — 2% se zyada ho to key/quota problem hai.

> Ek chhota bug jo maine dekha: `logUsage()` failure par bhi audit row likhta
> hai, par us row me `result_status` dono branch me `'error'` hai (quota aur
> error alag nahi). Monitoring me quota vs outage alag dikhna chahiye — ye
> agle pass me theek karna hai.

---

## Sources

- Groq rate limits (org-wide, per-model free buckets, model shutdowns):
  <https://console.groq.com/docs/rate-limits>
- Gemini rate limits (per project, AI Studio me dikhte hain):
  <https://ai.google.dev/gemini-api/docs/rate-limits>
- OpenRouter free-model limits: <https://openrouter.ai/docs/api-reference/limits>
