# Email OTP — kyun nahi chal raha, aur free me kaise chalega

**Aaj ki state:** email OTP **kisi bhi real customer ke liye kaam nahi kar sakta.**
Ye rate limit ki dikkat nahi hai — rate limit hoti to code aata aur teesra
customer fail hota. Yahan **pehla** customer bhi fail hota hai.

## 1. Asli wajah (do alag cheezein, dono block karti hain)

### (a) Supabase ka built-in mailer sirf apni team ko mail bhejta hai

26 September 2024 se Supabase ka default SMTP sirf **us organisation ke members**
ko email bhejta hai jo project ka owner hai. Baaki har address par:

```
HTTP 400   code: email_address_not_authorized
"Email address not authorized"
```

Ye 2024 ka security change hai (shared mailer ka misuse rokne ke liye), aur ye
check **rate limit se pehle** chalta hai — isliye quota khaali hote hue bhi koi
fayda nahi.

`docs/LAUNCH_KEYS.md` me likha hai "Email OTP already chalta hai (29 accounts
confirmed)". Wo 29 accounts **team members** ke honge — isi liye test pass hua
aur production me customer fail hua. Doc galat nahi tha, bas usne apni team par
test kiya.

### (b) Project me custom SMTP set hi nahi hai

Built-in mailer ki limit **2 emails per hour per project** hai — aur wo bhi sirf
team ko. Iske saath launch din 50 log aaye to 2 ko code milta.

**Nateeja:** email OTP ko kaam karne ke liye custom SMTP **zaroori** hai, optional
nahi. Ye ek 15-minute ka setup hai.

### (0) Live config, verified 2026-12-08 (not assumed)

Read from the Management API, not inferred:

| Setting | Live value | Meaning |
|---|---|---|
| `smtp_host` | **`null`** | No custom SMTP. Built-in mailer only, and it delivers **only to members of the Supabase org**. |
| `rate_limit_email_sent` | **`2`** per hour | Two emails an hour, project-wide. |
| `mailer_otp_exp` | **`3600`** | Codes and links expire in **1 hour**. |
| `mailer_otp_length` | **`6`** (set this in the dashboard) | The code is 6 digits — matches `EMAIL_OTP_LENGTH = 6`. |
| `mailer_templates_magic_link_content` | `<a href="{{ .ConfirmationURL }}">Sign in</a>` | **No `{{ .Token }}`. The email contains a link and no code.** |
| `mailer_templates_custom_contents.MAGIC_LINK` | `false` | Template is the factory default, not edited. |
| `sms_provider` | `twilio` (no credentials) | Superseded by the Send SMS hook below. |
| `hook_send_sms_enabled` | **`true`** → `send-sms-hook` | SMS delivery is wired. |
| `sms_autoconfirm` | **`true`** | Phone signups are **auto-confirmed** — a new number needs no OTP. |

**This explains the whole symptom.** The founder's own address is a Supabase org
member, so the built-in mailer *does* deliver to it — which is why an email
arrives. And that email is a **magic link**, because the template has never
contained `{{ .Token }}`. Everyone outside the org gets
`email_address_not_authorized` instead, and the app's error mapping turns that
into "Email sign-in is not available right now" — see `emailOtpErrors.ts`.

The two audiences therefore fail differently, and both look like the same bug:

| Who | What happens | Why |
|---|---|---|
| Supabase org member (you) | Email arrives, it is a **link**, it expires in 1h, the app has 8 empty boxes and nothing to type | template sends no token |
| Anybody else | No email at all, immediate "not available" | built-in mailer refuses non-members |

### (c) Template code bhejta hi nahi — link bhejta hai

Isse "OTP nahi aata, link aata hai" ka seedha jawab milta hai. Screen 6-digit
code ke liye 6 boxes banata hai (`EMAIL_OTP_LENGTH = 6`), par bhejne wali call
ye hai:

```ts
const { error } = await supabase.auth.signInWithOtp({ email: addr });
```

Na `options.emailRedirectTo`, na koi template variable. **Supabase ka template
decide karta hai mail me kya jaata hai**, aur factory default "Magic Link" hai —
yaani `<a href="{{ .ConfirmationURL }}">Log In</a>`. Us mail me **koi code
nahi hota**, kyunki template ne `{{ .Token }}` kabhi use hi nahi kiya.

Aur wo link is app me kaam nahi kar sakta, teen alag wajahon se:

| Wajah | Kyun link bekaar hai |
|---|---|
| `detectSessionInUrl: false` | `core/api/supabase.ts:72` — client URL se session nikaalega hi nahi |
| `emailRedirectTo` kabhi nahi bheja | Link Supabase ke default **Site URL** par jaata hai, app par nahi |
| Link ki apni expiry | Default OTP expiry **1 hour** (3600s) — aur purge ke liye click hona zaroori hai |

Teesri wajah wahi hai jo aap dekh rahe ho: "expire ho jata hai".

**Do me se ek raasta chuno — dono valid hain, par dono ki apni setup hai:**

**Raasta A — code (recommended, app already iske liye bana hai)**

Supabase → Authentication → **Email Templates** → "Magic Link" → body me link
hatao aur code daalo:

```html
<h2>Your ZAFF-IT code</h2>
<p style="font-size:28px;letter-spacing:6px;font-weight:700">{{ .Token }}</p>
<p>This code expires in 1 hour. If you did not ask for it, ignore this email.</p>
```

App ka code side already taiyaar hai — `verifyOtp({ type: 'email', token })`
aur 6 boxes. Supabase me Authentication → Email → **Email OTP Length** = `6` set karo. Template badalne ke baad **turant** kaam karega, app deploy kiye
bina.

**Raasta B — link (app me code chahiye)**

`emailRedirectTo` bhejo, `detectSessionInUrl` ko link handle karne do, aur link
ka destination ek aise page par le jao jo session establish karke app me
wapas bheje. Ye zyada kaam hai aur mobile par deep-link plumbing maangta hai.
App ke current design (6 boxes, `type: 'email'`) ke saath **Raasta A hi sahi
hai**.

> **Ek gotcha:** "Email OTP" Supabase me alag se on/off nahi hota. Email
> channel par `{{ .Token }}` ho to code jaata hai, warna link. Toggle dhoondhne
> me time mat lagao — template hi switch hai.

## 2. Code side pe kya theek kiya (is PR me)

Screen raw Supabase error print kar raha tha:

> "Email address not authorized"

Customer ko lagta hai **uska** account allowed nahi hai. Ab har known failure ka
apna, seedha sentence hai — `core/auth/emailOtpErrors.ts`, 8 tests ke saath:

| Fail ka case | Customer padhta hai |
|---|---|
| Team-only mailer | "Email sign-in is not available right now. Please sign in with your phone number." |
| Rate limit / 429 | "Too many codes requested. Please wait a few minutes and try again, or use your phone number." |
| Mailer down | "Our email service could not send the code just now…" |
| Galat address | "That email address does not look right. Please check it and try again." |
| Offline | "No internet connection…" |
| Kuch bhi anjaan | "We could not send the code. Please try again, or sign in with your phone number." |

Do detail jo matter karti hain:

- **`not authorized` par 60-second cooldown nahi lagta.** Wo fail dobara try karne
  se theek nahi hota — cooldown sirf customer ko block karta.
- **Raw Supabase string kabhi UI tak nahi jaati.** Original `console.warn` me
  jaata hai support ke liye.

## 3. Free options — asli numbers (Nov 2026)

| Provider | Free allowance | Domain chahiye? | India ke liye | Verdict |
|---|---|---|---|---|
| **Brevo** | **300/day** (9,000/mo), forever | **Nahi** — sirf sender email verify | EU (France/Germany), India se theek | **Aaj se shuru karne ke liye best** |
| **Resend** | 3,000/mo, **100/day** | **Haan** — warna sirf apne address par bhej sakte ho (403) | US (logs) | Domain 15 min me verify ho jaaye to best DX |
| **Gmail SMTP** | ~500/day | Nahi | Google | Sirf **stop-gap** — neeche padho kyun |
| **Zoho a close rivalMail** | pehla credit free = 10,000 emails | Haan | **India data centre** | Domain ready hone par sabse sasta long-term |
| **Amazon SES** | koi standing free tier nahi, $0.10/1000 | Haan | **Mumbai (ap-south-1)** | Sabse sasta, par **sandbox** — production access ka wait (AWS ka jawab ~96 ghante, mana bhi kar sakte hain) |

### Gmail SMTP kyun sirf stop-gap hai

Kaam karta hai (2-Step Verification → app password → `smtp.gmail.com:465`), par:

- ~500 recipients/day — launch thik, 10k users nahi.
- Mail `@gmail.com` se jaata hai. Customer ke liye ye "kisi ne personal id se
  bheja" jaisa dikhta hai, brand nahi.
- Deliverability Gmail ke personal account reputation par tiki hai; ek bounce
  spike ya account flag hua to OTP band.
- Google kabhi bhi policy tight kar sakta hai.

Pilot ke pehle hafte ke liye acceptable. Launch se pehle Brevo/Resend par shift
karo.

## 4. Setup — Brevo (recommended, domain ki zaroorat nahi)

```
1. brevo.com → free account (card nahi chahiye)
2. Sender verify: Senders & IP → Senders → apna email add karo → verification
   link click karo
3. SMTP key: top-right account → SMTP & API → SMTP tab → Generate a new SMTP key
4. Supabase Dashboard → Authentication → Emails → SMTP Settings → Enable custom SMTP:

     Host:      smtp-relay.brevo.com
     Port:      587        (STARTTLS; 465 bhi chalta hai)
     Username:  <aapka Brevo login email>
     Password:  <SMTP key — account password NAHI>
     Sender email: jo step 2 me verify kiya
     Sender name:  ZAFF-IT

5. Authentication → Rate Limits → "Emails per hour":
     custom SMTP lagne par default 30/hota hai.
     Launch ke liye 100–150 set karo (Brevo 300/day deta hai, to 150/hour
     peak bhi safe hai).
```

**Brevo ke do catch:**
- Free plan ki emails par "Sent with Brevo" footer lagta hai. OTP ke liye
  acceptable, par jaanna zaroori hai.
- Naye accounts par sending tab tak paused rehta hai jab tak Brevo approve na
  kare (aksar same-day). Isliye **aaj hi** account banao, launch ke din nahi.

## 5. Setup — Resend (domain hai to behtar)

```
1. resend.com → free account
2. Domains → Add Domain → DNS me 3 records (MX + SPF TXT + DKIM TXT)
   Verification aksar 15 min, max 72 ghante
3. API key banao (Sending access)
4. Supabase → Auth → SMTP Settings:

     Host:      smtp.resend.com
     Port:      465
     Username:  resend
     Password:  <API key>
     Sender email: no-reply@<verified domain>
5. Rate limit: 50–100/hour
```

**Domain ke bina Resend se customer ko mail nahi jaayega** — `onboarding@resend.dev`
sirf apne hi account ke address par deliver karta hai, warna 403. Ye sabse common
Resend gotcha hai.

## 6. Domain ka faisla

`zaff-it-v2.ripplebitceo.workers.dev` par mail nahi bhej sakte — workers.dev ek
public suffix hai, uske DNS records aapke control me nahi. Email ke liye **apna
domain** chahiye:

- `.in` domain ~₹500–800/saal. Ye ek baar ka kharch hai, aur isse:
  - Brevo/Resend/a close rivalMail sab unlock ho jaate hain
  - mail `no-reply@zaffit.in` se jaata hai (brand, spam folder kam)
  - Supabase ka custom auth domain bhi lag sakta hai (links apne domain se)
- Domain ke bina: sirf Brevo (sender verify) ya Gmail. Dono chalte hain, par
  domain wala raasta saaf hai.

## 7. Ab kya karein — order

| # | Kaam | Time | Kaun |
|---|---|---|---|
| 1 | **Aaj** Brevo account + sender verify (approval me time lagta hai) | 10 min | aap |
| 2 | Supabase me custom SMTP + rate limit 100/hour | 10 min | aap |
| 3 | App me email OTP try karo — asli number/email se, team id se nahi | 2 min | aap |
| 4 | SMS OTP ke liye `FAST2SMS_API_KEY` (DLT approval 1–2 hafte) | — | parallel |

Step 2 ke baad email OTP turant kaam karega. SMS DLT approval aane tak email hi
primary raasta hai.

**Test karne ka tareeka (aur ye zaroori hai):** apne workspace ke email se nahi,
kisi **doosre** email se test karo (ghar ka, dost ka). Team address se test
karke "chal raha hai" maan lena wahi galti thi jo pehle hui.

## 8. Agar Brevo bhi na chale — fallback

1. **Supabase Send Email Hook** — SMTP ke bajaye ek edge function jo khud mail
   bhejta hai. Isse aap **multi-provider fallback** laga sakte ho: Brevo fail ho
   to Resend, phir a close rivalMail. Zaffy ke provider-chain jaisa hi pattern.
   Ye tab worth karta hai jab volume badhe; abhi SMTP kaafi hai.
2. **Phone OTP ko primary banao** — `FAST2SMS_API_KEY` + DLT approval. Makrana me
   phone number zyada natural identifier hai email se. Email ko backup rakho.

## Sources

- Supabase custom SMTP (built-in mailer sirf team ko, 2/hour):
  <https://supabase.com/docs/guides/auth/auth-smtp>
- Supabase Auth rate limits: <https://supabase.com/docs/guides/auth/rate-limits>
- Resend free tier (3,000/mo, 100/day) + resend.dev 403 rule:
  <https://resend.com/docs/knowledge-base/account-quotas-and-limits>,
  <https://resend.com/docs/knowledge-base/403-error-resend-dev-domain>
- Brevo free plan (300/day, domain optional, sender verification):
  <https://help.brevo.com/hc/en-us/articles/208580669>
- Gmail SMTP limits (~500 recipients/day):
  <https://support.google.com/a/answer/166852>
- Amazon SES sandbox (verified recipients only, 200/day, production request):
  <https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html>
