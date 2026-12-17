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

## The design

### 1. One event table, one sender

`order-lifecycle` already owns every order transition. It writes `app_events` (added earlier
this branch) — so the sender does not need a queue of its own:

```
order-lifecycle  ──writes──▶  notification_outbox  ──reads──▶  notify-sweep  ──▶  Expo push
                                                                  │
                                                                  └─ on failure/dead token ─▶ send-sms-hook
```

**Why an outbox and not a direct send from `order-lifecycle`:** a push provider timing out
must never roll back an order that the customer already paid for. The order commits, the
row waits, the sender retries. This is the same rule as `app_events`: reporting a thing must
not be able to fail the thing.

```sql
create table public.notification_outbox (
  id            bigserial primary key,
  created_at    timestamptz not null default now(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  kind          text not null,              -- 'order_confirmed' | 'picked_up' | 'delivered' | 'refund'
  order_id      uuid,
  payload       jsonb not null,             -- numbers and ids only, never prose
  sent_at       timestamptz,
  attempts      smallint not null default 0,
  last_error    text
);
```

`payload` holds **facts** (`{ order_id, short_id, amount_paise, eta_minutes }`), never
sentences. The sentence is built in the app's language at the moment of sending, because a
push written in English to a Marwari customer is the same failure as an English screen.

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
