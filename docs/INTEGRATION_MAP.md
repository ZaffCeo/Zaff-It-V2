# Integration map — where each key goes, and where it must not go

Every key below was read out of the code at `51a5371`, not remembered. The file and
line anchors are real; the values are not in the repo and must never be.

## The rule that decides everything here

**Secret keys go into Supabase Edge Function secrets. Only publishable keys go into
the app.** `RAZORPAY_KEY_SECRET`, `FAST2SMS_API_KEY` and
`SUPABASE_SERVICE_ROLE_KEY` in an APK are the whole business, extractable with
`strings`. The client gets `EXPO_PUBLIC_*` only, and those are exactly the values a
customer may see.

## Razorpay — five secrets, three functions

| Key                           | Where it goes                           | Read at                                                             |
| ----------------------------- | --------------------------------------- | ------------------------------------------------------------------- |
| `RAZORPAY_KEY_ID`             | Supabase secret                         | `checkout-create-order/index.ts`, `razorpay-create-refund/index.ts` |
| `RAZORPAY_KEY_SECRET`         | Supabase secret                         | same two files                                                      |
| `RAZORPAY_WEBHOOK_SECRET`     | Supabase secret                         | `razorpay-webhook/index.ts:84`                                      |
| `EXPO_PUBLIC_RAZORPAY_KEY_ID` | app build env (EAS + `.env.production`) | `apps/mobile/.env.example`                                          |

```bash
supabase secrets set \
  RAZORPAY_KEY_ID=rzp_live_xxxx \
  RAZORPAY_KEY_SECRET=xxxxxxxx \
  RAZORPAY_WEBHOOK_SECRET=xxxxxxxx
```

**Webhook URL to paste in the Razorpay dashboard:**
`https://<project-ref>.supabase.co/functions/v1/razorpay-webhook`
events: `payment.captured`, `payment.failed`, `refund.processed`.

Order of work that cannot be reordered: **KYC and live-key activation first**, then
the three secrets, then the webhook URL, then the publishable key in the EAS build.
If the webhook is registered before the secret is set, every payment succeeds and
no order is marked paid — the worst possible failure, because the customer's money
is gone and the shop sees nothing.

## OTP — the correction to my earlier verdict

I wrote in `LAUNCH_READINESS_2026-11-26.md` that no SMS provider is wired. **That was
wrong, and the code says so:** `send-sms-hook/index.ts` already implements Fast2SMS —
route, sender id, OTP template, an OTP-specific send path, a `DIAG_TOKEN`-guarded
self-test and a `SEND_SMS_DRY_RUN` switch.

So OTP is **configuration, not development**:

| Key                     | Where                                         | Effect                                           |
| ----------------------- | --------------------------------------------- | ------------------------------------------------ |
| `FAST2SMS_API_KEY`      | Supabase secret                               | templates actually send                          |
| `FAST2SMS_OTP_TEMPLATE` | Supabase secret                               | DLT-approved OTP template id                     |
| `FAST2SMS_SENDER_ID`    | Supabase secret                               | 6-char DLT sender                                |
| `FAST2SMS_ROUTE`        | Supabase secret                               | `otp` / `dlt` per Fast2SMS dashboard             |
| `SEND_SMS_HOOK_SECRET`  | Supabase secret **and** Supabase Auth → Hooks | proves the call came from Auth                   |
| `SEND_SMS_DRY_RUN`      | Supabase secret                               | `true` in staging, **unset/false in production** |

Then register the hook in the dashboard: **Auth → Hooks → Send SMS → HTTP**,
URL `https://<ref>.supabase.co/functions/v1/send-sms-hook`, secret = the same
`SEND_SMS_HOOK_SECRET`.

The blocker is **DLT registration** (entity + header + template approval, 1–3 working
days, TRAI rules), not code. That is the real critical path to launch.

## The rest of the map

| Service       | Key(s)                                                                   | Where                                                   | Why                                              |
| ------------- | ------------------------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------ |
| Supabase      | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`         | anon+url in app env, service role **edge secrets only** | DB + auth                                        |
| Cloudflare R2 | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | edge secrets (`r2-presign-upload`)                      | product photos never public-writable             |
| Sentry        | `EXPO_PUBLIC_SENTRY_DSN`                                                 | app env                                                 | publishable by design; `beforeSend` strips phone |
| AI (Zaffy)    | provider keys                                                            | edge secrets (`zaffy-ai-assistant`)                     | never in the app                                 |
| Maps          | `EXPO_PUBLIC_*` tile/style key                                           | app env                                                 | publishable tiles                                |
| Google Play   | service-account JSON                                                     | CI secret                                               | store upload                                     |

## Order for launch week

1. **DLT entity + header + OTP template** submitted (day 1 — longest lead time)
2. Razorpay KYC (day 1, parallel)
3. Supabase secrets set, `send-sms-hook` dry-run smoke, then live to one number
4. Razorpay webhook registered **after** its secret; test a ₹1 live payment end to end
5. Sentry DSN in the build; crash one release on purpose and check it lands
6. EAS build → low-end Android → Makrana
