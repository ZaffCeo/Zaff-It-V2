# Rider earnings

The rider app can accept an order, hand it over and keep KYC current. Until now it
could not show a payout, and it could not show the cash a rider is carrying. For a
cash-on-delivery platform that is the one number checked between trips.

## What was actually wrong

`RiderApp` mounted three tabs:

| Tab (dock label) | Screen that was mounted |
| --- | --- |
| Duty | `RiderTasksScreen` — correct |
| **Earnings** | `RiderDeliveryOtpScreen` (handover OTP) |
| KYC | `RiderShiftKycScreen` — correct |

The dock has drawn a cash icon labelled "Earnings" for `RiderEarnings` since it was
built, and the route name was right, so nothing in the code looked like a defect.
Only a rider looking for their payout found out. The tab is now split into
`RiderHandover` (OTP, `qr-code` icon) and `RiderEarnings` (`RiderEarningsScreen`).

## The data, and who owns it

| Surface | Source | Owner |
| --- | --- | --- |
| Today / 7-day / lifetime payout, today's trip count | `my_rider_earnings()` | SQL |
| COD orders the rider is holding | `my_rider_earnings()` → `cod_orders` | SQL |
| Pending cash figure | **summed from those orders**, not the payload's `pending_cod_paise` | client re-derivation |
| Deposit submission | `submit_cod_deposit(order_ids, amount_paise)` | SQL |
| Deposit status, verification note | `my_rider_earnings()` → `deposits` | SQL / ops |
| Payout settlement to UPI | **outside this app** | ops |

The client computes exactly one thing: the sum of the COD orders the rider ticked.
That is the figure the server re-derives and compares with `p_amount_paise`, and a
mismatch is rejected outright:

```
IF p_amount_paise <> v_sum THEN
    RAISE EXCEPTION 'Amount mismatch: COD total is %, got %', v_sum, p_amount_paise;
```

So there is no amount field. The rider picks orders, the total is derived, and
`depositCheck()` decides whether the tap is allowed **before** a network call — a
server rejection would read as "the app is broken" while the rider is holding cash.

## Why the figure is summed from the orders

`my_rider_earnings()` also returns `pending_cod_paise`. The screen ignores it and
sums `cod_orders` instead. If the two ever disagree, the orders are the itemised
truth and they are what ops will count; showing a total that cannot be reconciled
against the list beneath it is worse than showing a slightly different number.

## What the screen does not claim

- **No "paid" badge.** Settlement is an ops process; the footnote says payouts
  settle to the registered UPI on the weekly cycle and nothing more.
- **No partial deposit.** The schema has no partial state: either the exact sum is
  submitted or nothing is.
- **No invented rider identity.** No name, vehicle number or zone appears here —
  none of it is needed to answer "what did I earn and what cash do I hold", and
  inventing it is how the KYC screen ended up with a fake profile.

## States

`loading` (spinner) · `error` (retry card) · `empty` (no deliveries yet) · `ready`.
Cash is `none` / `owed` / `overdue`; `overdue` is a red band because new COD orders
are blocked until ops verifies the cash.

## Enforced by

- `apps/mobile/__tests__/rider-earnings.test.ts` — payload parsing (including
  garbage → zero, never `NaN`), the selection maths, stale ids after a refresh,
  zero-value orders, the owed/overdue distinction, and the waiting-days helper.
- `apps/mobile/__tests__/staff-routes.test.ts` — every declared tab route is
  mounted, every mounted route is declared, every mounted route has a dock visual
  (a route with no entry renders an `ellipse-outline` with an **empty label**), and
  the Earnings tab mounts the earnings screen rather than the handover screen.
