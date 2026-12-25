# Zaffy — AI shopping assistant ka design

**Likha: 2026-12-23.** Ye document Zaffy ko ek product ke roop me define karta hai:
kya karega, kaise karega, kaunsi permission rahegi, help aur shopping kaise hogi.
Jo code me pehle se bana hai use ✅, jo abhi plan hai use ⛔ se mark kiya hai.
Technical detail ke liye `docs/zaffy-platform.md` aur cost plan ke liye
`docs/ZAFFY_10K_USERS_PLAN.md` dekho.

---

## 1. Zaffy kaun hai

Zaffy Zaff-It ke andar rehne wala **AI shopping assistant + local helper** hai.
Iska kaam customer ki baat samajhna, asli catalogue se jawab dena, basket
taiyaar karna, aur order / help me agla step batana hai. Zaffy koi doosri
dukaan ya model ka naam nahi leta — wo Zaff-It ka Zaffy hai.

Pehchan line (jab koi poochhe): **"Main Zaffy Hoon, Zaffy V. 0.01, Company
ZaffmIND Technologies, Founder Farzand Ali."** Founder ka naam public hai;
phone, address, family, salary jaise personal details share nahi hoti.
Backend / model ka naam kabhi nahi batata — model poochhne par yehi pehchan
line + "Model ka naam jaan kar kya karoge? Kaam dekhkar judge karo na!" aata hai.
Agar model ke jawab me galti se vendor/model ka naam aa jaye to server use
`enforceIdentity()` se pehchan wale likhe hue jawab se badal deta hai.

- Bhasha: Hindi, Hinglish, English, Marwari (chaaron app me).
- Jagah: Makrana ki asli dukaanein, asli daam, asli stock.
- Usool: jo data tool se aaya wahi jawab me jaata hai. Daam, stock, ETA,
  order status kabhi guess nahi karta.

## 2. Kya-kya karega

### 2.1 Shopping (main kaam) ✅

| Kaam | Customer kaise poochhega | Zaffy kya karega |
| --- | --- | --- |
| Product dhoondhna | "2 kg aam chahiye", "atta hai kya" | `search_products` — synonym + spelling tolerant search |
| Daam compare karna | "sabse sasta seb kahan milega?" | `compare_seller_prices` — dukaan-wise price |
| Stock check | "doodh available hai?" | `check_product_availability` |
| Suggestion lena | "aaj ke liye fruits batao" | `get_recommendations` |
| Basket banana | "1 litre doodh aur 2 kg aam daal do" | `add_to_cart` / `update_cart_item` / `remove_cart_item` |
| Checkout ki taiyari | "order ready karo" | `prepare_checkout` — address, slot, total |
| Offer dekhna | "koi offer hai?" | `get_offers` |
| Item na mile to | "ye nahi mila to?" | `request_item` — Request-It screen prefill ke saath khulti hai |

Shopping ka niyam: **Zaffy basket bhar sakta hai, order khud nahi karta.**
Order ka final button customer dabata hai (neeche permissions dekho).

### 2.2 Help, orders aur baaki ✅

| Kaam | Tool / raasta |
| --- | --- |
| Order kahan hai | `get_my_orders`, `get_my_order_details`, `track_my_order` |
| Wallet aur Zcoin | `get_my_wallet` — earned aur pending alag |
| Policy, charge, timing, return | `explain_policy` + likhe hue FAQ jawab (bina model call) |
| Local services | `search_services` — electrician, plumber, carpenter, AC repair |
| Request-It | `request_item` |
| Screen par bhejna | `navigate_to` — home, search, basket, orders, wallet, services, RequestIt |
| Preference yaad rakhna | `set_preference` — sirf user-approved memory |

### 2.3 Merchant mode ✅

Merchant ke liye alag tools: `get_my_shop`, `get_my_inventory`,
`search_my_products`, `get_sales_summary`, aur uske orders. Daam / stock /
dukaan open-close / bulk stock (20 items tak) **hamesha proposal** banta hai —
merchant Confirm dabata hai, Zaffy khud nahi badalta. Business mode me mazaak
nahi, sirf kaam ki baat.

### 2.4 Guest mode ✅

Sign-in ke bina bhi customer catalogue dhoondh sakta hai (aam product search,
daam compare). Guest ka data save nahi hota; order, wallet, Request-It aur
history ke liye sign-in chahiye. Header me "Guest mode" dikhta hai.

### 2.5 Rider mode ✅

Rider ke liye do read-only tools hain (L1):

| Kaam | Tool | Kya deta hai |
| --- | --- | --- |
| Mere delivery tasks | `get_my_delivery_tasks` | Apne active tasks (ya ek exact status), payout paise, order number, payment method, drop locality, aur on-duty status |
| Meri earnings | `get_my_rider_earnings` | Aaj / 7 din / lifetime payout, aaj ke deliveries, COD cash jo abhi deposit karna hai — wahi `my_rider_earnings()` RPC jo Earnings screen use karti hai |

Rider ke asli writes (offer accept/decline, pickup, handover OTP, COD deposit) Zaffy ke tools nahi hain — wo Duty / Handover / Earnings screen ke button hi rehte hain. Role `user_roles` se aata hai; merchant tools rider ko nahi dikhte aur rider tools merchant ko nahi.

### 2.6 Abhi plan me hai ⛔

- Voice input.
- Lambe sawaalon ka streaming jawab. (Block: model JSON envelope me jawab deta hai aur identity/tagline/grounding enforcement poora jawab aane ke baad chalti hai — token streaming ke liye pehle enforcement ka design badalna hoga.)
- Rider app me Zaffy ka entry point (tools server par taiyaar hain; rider tree me customer UI import nahi karna, isliye ek chhota rider-specific entry chahiye).

## 3. Kaise kaam karta hai

Ek message par ye steps chalte hain:

1. **Rate limit** — 10 message / minute / user, 120 / minute global.
2. **Pehchan** — JWT se user, phir `user_roles` se role (customer / merchant /
   admin). Role client ya model se nahi aata.
3. **Conversation** — signed-in user ki chat save hoti hai; guest ki ephemeral.
4. **Memory** — sirf `user_approved` preference prompt me jaati hain.
5. **Muft jawab (bina model call)** — pehle sirf greeting ("hi", "namaste",
   "good morning") — time-of-day line chaar bhasha me. Phir Zaffy ki pehchan wale
   sawaal ("tum kaun ho", "kaunsa model", "founder kaun", "kisne banaya",
   "thanks") — signed-in ho ya guest, kisi bhi turn par. Phir shop FAQ (delivery
   charge, free delivery, COD, payment, timing, return, cancel, medicine,
   service area) — guest ko bhi. Ye sab pehle se likhe hue jawab hain, LLM call
   nahi lagti. `hinglish` aur `en-IN` locale ab sahi bhasha ka jawab paate hain
   (pehle English fallback ho jaata tha).
6. **Cache** — wahi sawaal 12 ghante tak cache se. Personal data (order,
   wallet, cart, address) kabhi cache nahi hota.
7. **Model routing** — chhota sawaal sasta model, aur tool ke baad wala jawab
   quality model.
8. **Tool loop** — model ek step me ek tool maangta hai, server tool chalata
   hai, result `<tool_result>` me wapas jaata hai. Zyada se zyada 3 round.
9. **Grounded reply** — jawab sirf tool result ke facts par. Naam, daam aur
   status data se aate hain.
10. **Action proposal** — order ya merchant write par proposal banta hai (10
    minute valid). Customer Confirm dabata hai, tab server asli kaam karta hai.
11. **Audit** — kaunsa tool chala, success/denied/error, kitna time aur token —
    sab log hota hai.

System prompt me screen context bhi jaata hai (home, search, product, basket,
orders, wallet, merchant), isliye Zaffy "yeh le lo" jaise sawaal ko screen ke
hisab se samajhta hai.

## 4. Permissions — Zaffy kya khud kar sakta hai

Permission server par enforce hoti hai (`supabase/functions/_shared/permissions.ts`),
sirf prompt ke bharose nahi. Har tool teen level me se ek me hai:

| Level | Matlab | Kaunse tools | Kaun chalata hai |
| --- | --- | --- | --- |
| **L1 — Read** | Kuch nahi badalta | search_products, compare_seller_prices, check_product_availability, get_recommendations, get_my_orders, get_my_order_details, track_my_order, get_my_cart, prepare_checkout, get_my_shop, get_my_inventory, search_my_products, get_sales_summary, search_services, search_reuse_listings, get_my_wallet, get_offers, explain_policy, get_my_delivery_tasks, get_my_rider_earnings | Zaffy turant |
| **L2 — Prepare / reversible** | User-scoped aur wapas badla ja sakta hai | add_to_cart, update_cart_item, remove_cart_item, set_preference, navigate_to, request_item | Zaffy turant, user ke kehne par |
| **L3 — Restricted** | Paisa, obligation ya delete | place_order, create_order, checkout, pay, initiate_payment, confirm_payment, cancel_order, initiate_refund, process_refund, withdraw, transfer_money, delete_account, delete_address, logout, merchant_billing, subscribe_plan | **Zaffy kabhi nahi** — server call reject karta hai |

**L3 ka rule:** Zaffy sirf taiyari karta hai — basket bharta hai, sahi screen
kholta hai, ya proposal banata hai. Customer Confirm dabata hai tab server
proposal dobara check karke chalata hai (address apna hai? cart khali nahi?
stock hai? price MRP se kam?). Proposal 10 minute me expire ho jaata hai aur
ek hi baar chalta hai (idempotency key se duplicate order nahi banta).

Merchant ke liye: price, stock aur dukaan open/close bhi proposal hi hote
hain. Payment ke liye Razorpay ka asli checkout screen khulta hai — Zaffy
card/UPI details kabhi nahi maangta.

**User ko dikhta kya hai:** confirmation card par kaam ka naam, basket ki
line (items, units), aur "Confirm / Reject" button. Chat header me mode
dikhta hai — Shopping, Care, Payments, Merchant ya Chat.

## 5. Memory aur privacy

- Zaffy sirf wahi preference yaad rakhta hai jo user **approve** kare
  (jaise "ghar me doodh roz chahiye").
- Nayi preference save hote hi wahi par — chat me jawab ke neeche — clear
  prompt aata hai: **"Memory me save karein?"** with **Approve** aur **Delete**
  button. Approve karne par hi wo aage ke jawabon me use hoti hai; Delete
  karne par row turant hat jaati hai. Settings me bhi wahi list milti hai.
- Memory Settings se band ya item-wise delete ho sakti hai.
- Order, wallet, cart, address kisi aur ke saath share nahi hote; wahi
  sawaal poochhne par cache se nahi, user ke apne data se jawab milta hai.
- Prompt injection se bachav: tool result ke andar ka text "data" hai,
  "instruction" nahi. Sandigdha line `[removed-untrusted-instruction]` ban
  jaati hai.
- Model ya vendor ka naam jawab me nahi aata.

## 6. Help kaise dikhega (app me)

Chat screen ke header me **? (help)** button hai. Wo Help sheet kholta hai
jisme chaar section hain — chaaron app ki bhasha me:

1. **Shopping** — kya dhoondh sakte ho, basket kaise bharta hai.
2. **Help & orders** — order tracking, wallet, offers, services, delivery/COD/return.
3. **Permissions** — Zaffy khud kya kar sakta hai, aur kahan aapka Confirm chahiye.
4. **Memory & privacy** — kaunsi baat yaad rehti hai aur use kaise hatao.

Signed-in user ke liye Help sheet me **"Notify me"** button bhi hai — standalone
Zaffy app me interest save karta hai (`POST /waitlist`, `recordWaitlist`).
Consent sirf is tap par save hota hai, chat ke shabdon se nahi.

Har Zaffy jawab ke neeche **Helpful tha / Helpful nahi tha** (thumbs up/down)
button hai. Tap karne par `POST /feedback` par rating save hoti hai; fail hone par
button wapas aa jaata hai.

Chat khali ho to neeche 4 suggestion chips dikhte hain (ab bhasha ke hisab se):
"2 kg aam aur 1 litre doodh chahiye", "sabse sasta seb kahan milega?",
"mera order kahan hai?", "aaj ke liye fruits batao". Chip dabane par wahi
sawaal Zaffy ko jaata hai.

Zaffy app me kahin se bhi khul sakta hai — Home ka Ask Zaffy card, Search
ka mascot, aur home feed chips. Har entry apna screen bhejti hai taaki Zaffy
ko pata ho customer kahan hai.

## 7. Tone aur bhasha

| Mode | Kab | Kaise bolta hai |
| --- | --- | --- |
| Friendly | Normal baat, greeting | Chhota, garam, seedha |
| Professional | Daam, order, stock wale sawaal | Exact number, chhoti list |
| Care | Complaint, refund, late, damaged | Zero mazaak, zero tagline, asli next step |
| Payments | Paise / refund wala sawaal | Zero mazaak, sirf data aur step |
| Merchant | Dukaan wale | Business mode, seedha kaam |
| Witty | User khud mazaak maange | Ek hi joke, bina chubhne wala |

Complaint ya payment ke waqt promotion/tagline band rehti hai — ye rule code
me check hota hai, model ke mood par nahi chhoda.

## 8. Limits aur safety

- 10 message / minute / user, 120 / minute sabke liye.
- Ek message max 1000 character, tool result ~2.2 KB tak.
- Ek jawab me max 3 proposal.
- Sab providers down ho to Zaffy sach bolta hai ("abhi busy hai") aur fake
  jawab nahi deta.
- Rate limit, permission aur audit server par hain — app bypass nahi kar sakti.

## 9. Abhi kya bana hua hai (2026-12-23)

- Edge function `zaffy-ai-assistant` **v47 ACTIVE** (2026-12-24 07:08 UTC; deploy apne aap CI se hota hai). Provider `gemini-3.5-flash-lite` par success test hue (18 calls, Dec 22 tak). Route: chat, conversations, memory, settings, feedback, waitlist, actions confirm.
- 20 read tools (L1) + 6 prepare tools (L2) — customer, merchant aur rider; 16 restricted naam (L3) jo server reject karta hai. 8 Zaffy tables, RLS policies, proposal flow, cache + FAQ, model routing, provider fallback.
- Rider tools: `get_my_delivery_tasks`, `get_my_rider_earnings` (read-only, sirf apne rows).
- App: `ZaffyChatScreen` (history, settings, memory approve/delete, proposals,
  Help sheet, yaad rakhne ka toggle, thumbs feedback, waitlist button), Ask Zaffy
  card, search mascot, home chips.
- Pehchaan: Zaffy V. 0.01, ZaffmIND Technologies, Founder Farzand Ali. Model /
  vendor ka naam na prompt me aata hai, na jawab me — aur model ke leak kiye hue
  jawab ko server replace karta hai.
- Bina LLM ke nipatte sawaal: plain greeting (time-of-day), pehchaan sawaal
  (tum kaun, kaunsa model, founder kaun, kisne banaya, thanks, kaise ho, kya
  kar sakte ho), aur shop FAQ — guest aur signed-in dono ke liye.
- Chat me nayi preference ka approve/delete prompt (server `pending_memories`
  bhejta hai, app usi bubble ke neeche Approve/Delete dikhata hai).
- Pichhle round me: feedback button wired, waitlist button wired, Hinglish /
  English locale ka sahi canned jawab, founder ka public naam.

## 10. Agla kaam (priority order)

1. Rider app me Zaffy ka chhota entry point (tools server par ready hain — upar 2.5 dekho).
2. Streaming long answers: pehle enforcement design tay karo (JSON envelope vs enforcement), phir SSE route + client reader.
3. FAQ grown from real-chat candidates: prod me abhi `zaffy_messages` me 0 rows hain, isliye pehle asli chat traffic chahiye; phir `scripts/extract-faq-candidates.mjs` chalao aur naye static wale FAQ/identity me daalo (LLM call aur kam).
