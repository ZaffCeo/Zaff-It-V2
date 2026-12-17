# Push notifications — what exists, and the design that finishes them

Written 2026-11-26 after reading the tree, not before it. Every "exists" below was checked.

## What is already built

| Piece | Where | State |
| --- | --- | --- |
| Device registration (native) | `apps/mobile/src/integrations/notifications/push.ts` | **built** — lazy `require` of `expo-notifications` so the web bundle never loads native modules, a timeout wrapper, permission + token registration, `unregisterPushToken`, Android channel, foreground handler |
| Token storage | `public.device_tokens` (+ `device_token_session_live`) | **built** — tokens are tied to a session, so a new login can revoke the old row instead of leaking it |
| Relay function | `supabase/functions/notify-sweep` | **written, never called** |
| SMS fallback | `supabase/functions/send-sms-hook` | **written, never called** |

So the gap is not plumbing. It is **one missing call and one missing contract**: nobody tells
`notify-sweep` that an order changed, and there is no agreed payload to send.

## The design — corrected 2026-11-26, after reading `notify-sweep`

The first version of this doc proposed a new `notification_outbox` table. That was wrong:
`public.notifications` (009) already is the outbox, and `notify-sweep` is far more built out
than it looked — candidate selection, claims, lease renewal, receipt reconciliation,
`DeviceNotRegistered` retirement, prune. Duplicating it would have meant two senders and two
sets of ids.

Second correction, same day: `order-lifecycle/index.ts` **does** write notifications — for
seven stages (accepted → delivered), in hardcoded Hinglish, with `data: { order_number,
status }` and no order id. So the chain was not entirely dead; it was duplicated in the wrong
place: prose in an edge function that cannot see the customer's language and cannot deep-link.

Two writers on the same stages is a double buzz, so the split is now explicit:

| stage | writer |
| --- | --- |
| accepted, preparing, ready_for_pickup, rider_assigned, picked_up, out_for_delivery, delivered | `order-lifecycle` (unchanged) |
| **placed, cancelled, refunded** | `190_order_notifications.sql` trigger |

The three trigger-owned stages are the ones nobody covered — including `placed`, the one push
a customer actually wants. The seven Hinglish stages are a known follow-up: single language,
no order id, so a tap cannot land on the order.

**Applied to production 2026-11-26** (`mglypwlmwzktxnvlomke`): functions, unique index,
trigger and grants installed. Verified against the live database by moving a real order inside
a rolled-back transaction — a lifecycle stage produced **0** rows (no duplicate), `refunded`
produced **1** (`Refund started · ₹156 · back in 3–5 days`), and the rollback left all six
existing notifications and the order untouched.

### The payload, as the row that gets written

```
kind: order
title/body: from order_notification_text(...)
data: { event, order_id, order_number, amount_paise, screen: "OrdersTab" }
```

Facts plus one screen name; the sentence is not re-derived on the device.

### 2. The payload contract

```
title: "Order confirmed"                 (from the locale dictionary, 4 languages)
body:  "₹420 · arrives in 25–30 min"     (facts, tabular)
data:  { kind, order_id, screen: "OrdersTab" }
```

Rules, in order of how much pain they prevent:

- **One notification per event.** `unique(kind, order_id)` — a retry must not buzz twice.
- **Quiet hours 22:00–07:00 IST** for anything that is not `delivered` or `refund`; those
  two are worth waking someone for, because both involve their money.
- **Never a marketing push in this table.** Offers belong to a campaign system with consent
  and a rate limit; order notifications are service messages and are allowed without one.
- **Deep link, not a dead end.** Every push carries a `screen`; tapping it must land on the
  thing it is about, or the notification teaches the customer to swipe it away.
- **Dead tokens are deleted, not retried.** Expo returns `DeviceNotRegistered`; that row
  goes, otherwise every future send pays for it.

### 3. Wiring, in the order it should be done

1. Migration: `notification_outbox` + `unique(kind, order_id)` + RLS (admin read, service
   write only — no `anon` grant, per the grant-hygiene rule).
2. `order-lifecycle`: insert a row on `order_confirmed`, `picked_up`, `delivered`, `refund`.
3. `notify-sweep`: select unsent rows `for update skip locked`, send, stamp `sent_at`.
4. `send-sms-hook`: called only when a push fails or the token is dead.
5. App: tapping a push routes to `data.screen`; `unregisterPushToken` on logout (already
   built, just not called from the logout path).

### 4. What it needs from the founder

- **Expo project id** for `getExpoPushTokenAsync` (`EXPO_PUBLIC_EAS_PROJECT_ID`).
- **SMS provider** (MSG91 or Twilio) if the fallback is to work — without it, step 4 is dead
  code and should be left out rather than shipped hopefully.
- **Android FCM credentials** (`google-services.json`) — Expo push to Android needs them;
  iOS is covered by the EAS build.

## Not doing

- Rich media / images in pushes: costs bytes, adds a failure mode, changes nothing for
  "your order is 4 minutes away".
- A second notification system for ReUse chat: chat already has in-app unread state;
  pushing every message is how an app gets muted.
