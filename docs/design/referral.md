# Referral: the loop needed both sides

The app promises, on the invite screen and in every share message:

> "Order on Zaff-IT with my code XXXX and get ₹50 in wallet coins on your first
> order. I get ₹50 too."

Half of that sentence had no implementation.

## What was missing

`apply_referral_code()` has been deployed in `026_w4a_referrals_ladder.sql` since
the referral ladder shipped. Nothing in `apps/` or `supabase/functions/` ever
called it. So:

- the referrer saw their code, could copy, share on WhatsApp and SMS;
- the friend received a code and had **nowhere to type it**;
- the ladder (`referrals_on_first_order_delivered`) could never fire for them,
  because no `referrals` row was ever created.

A referral feature whose only working direction is "give me your friends' phone
numbers" is not a referral feature. The referee half is the screen now added to
`InviteScreen`: "Have a friend's code?" -> `apply_referral_code(p_code)`.

## The rules, and who owns them

| Rule | Owner | Where |
| --- | --- | --- |
| Code exists | server | `apply_referral_code` raises `Invalid referral code` |
| Not the caller's own code | server | `Self-referral not allowed` |
| One code per account | server | `Referral code already used for this account` |
| One code per device | server | `Device already used for a referral signup` |
| Money (₹50 each, 90-day expiry) | server | `wallet_credit(..., 500, 'bonus', ..., 90)` |
| Code *shape* before sending | client | `normaliseReferralCode`, `isPlausibleCode` |

The client never decides whether a code is real. It uppercases, strips the spaces
WhatsApp likes to add, and enables the button only when the result could plausibly
be a code — a wrong-but-plausible code goes to the server and comes back with the
server's sentence, mapped by `referralErrorKey()`.

## Why the entry box becomes a receipt

`apply_referral_code` allows exactly one referral per account. Once this account
has one, the card shows "You joined with {code}" instead of an input, because a
second attempt can only produce `Referral code already used for this account` —
an error the customer cannot act on. The applied code is read from the account's
own `referrals` row; RLS keys that table to the referrer, so an empty read is a
legitimate answer and the card simply stays visible.

## Enforced by

- `apps/mobile/__tests__/referral-code.test.ts` — normalisation (pasted, spaced,
  capped), plausibility, every server exception mapped to its own sentence, and a
  source assertion that `InviteScreen` calls `apply_referral_code` with `p_code`
  (this test failed before the screen was written, which is how the gap was
  confirmed).
