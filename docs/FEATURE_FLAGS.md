# Feature flags: the kill switch, end to end

A launch needs one lever that turns a feature off in sixty seconds without an
app-store build. Migration 125 built the switch. Until this change, nothing used
it: no app code read a flag, so flipping one changed nothing, and no path refused
a COD order after the switch was flipped.

## The three layers, and what each one owes

| Layer | File | What it guarantees |
| --- | --- | --- |
| Table + reader | `125_zone_feature_flags.sql` | zone row overrides the platform row; **absence means on** |
| Client read | `core/flags/flagNames.ts`, `core/flags/featureFlags.ts`, `shared/hooks/useFeatureFlags.ts` | one read per session; a failed read leaves the feature **on** |
| Enforcement | `126_kill_switch_enforcement.sql` | a COD order is refused at `orders` INSERT when `payments.cod` is off |
| Gate | `CartCheckoutScreen` | the COD option is hidden and a selected COD is moved to online |

Both halves are needed. A client-only switch is a suggestion — a modified app, a
stale screen or a replayed webhook can still post `payment_method: 'cod'`. A
server-only switch would charge the customer an error they could not have seen
coming, because the app would still be offering cash.

## The flags the app knows

| Flag | What it stops |
| --- | --- |
| `payments.cod` | cash on delivery (gated in checkout **and** refused by 126) |
| `zaffy.chat` | Ask-Zaffy entry points |
| `orders.substitutions` | substitution consent at checkout |
| `catalog.flash_sales` | flash-sale rails |

A flag the app does not list cannot be honoured, so `flagNames.ts` **is** the
contract between the table and the app. Adding a flag means adding it there and
gating its surface; adding it only to the table does nothing.

## Precedence, and why the client does not compute it

`zone_feature_flags_for(zone)` returns both the zone rows and the platform rows
for a flag without saying which is which, so a client resolving precedence would
be guessing. The client asks `is_feature_enabled(flag, zone)`, which applies the
rule in SQL and defaults to `true`.

## Flipping one

The writer (`set_zone_feature_flag`) is service-role only, by design: a customer's
phone must never be able to turn a payment method off for a town. Two ways in:

**From a console** — `POST /functions/v1/admin-set-feature-flag` with
`{ flag, enabled, zoneId?, note? }`. It authenticates the caller, proves they are an
admin through `user_roles` (not a JWT claim), rejects a flag name the app cannot
honour, and then calls the one function that owns the write. JWT verification is
left on for this function, unlike the webhook-style endpoints.

**From SQL** — the same function, called directly.

```sql
select public.set_zone_feature_flag('payments.cod', false, null, 'razorpay outage 21:04');
select public.set_zone_feature_flag('payments.cod', true,  null, 'razorpay recovered 21:41');
```

The audit is an AFTER trigger on `zone_feature_flags` (migration 126), not a call
inside the writer, because the writer is not the only way in: the SQL editor, a
migration and the endpoint all end at that table, and all of them are explainable
by the same `audit_logs` row — actor, direction, previous value, reason.

**In the app**: Admin → Geofence carries a *Kill switches* panel
(`features/admin/components/KillSwitchPanel.tsx`), one card per switch, three states:

| Pill | Writes | Means |
|---|---|---|
| Platform | `clear_zone_feature_flag` | no zone row — follow the platform switch |
| On | `set_zone_feature_flag(flag, true, zone)` | this zone runs the feature |
| Off | `set_zone_feature_flag(flag, false, zone)` | this zone does not |

`Platform` is a state and not a reset menu entry because a boolean writer alone makes
an override permanent: once a zone has a row, "follow the platform again" would not
be expressible. The reason field at the top of the panel travels into the audit row.

After a successful flip the panel clears the customer-side flag cache
(`clearFeatureFlagCache()`) — the device an operator holds may also be signed in as a
shopper, and it should agree with what they just did rather than with a read from
before.

## Enforced by

- `apps/mobile/__tests__/feature-flags.test.ts` — names, uniqueness, absence-means-on,
  that only an explicit `false` disables, that the client reads the function and
  never the revoked table, and that checkout consults the switch.
- `scripts/test-sql-kill-switch.mjs` (`npm run test:sql`) — against a real Postgres:
  no row accepted; platform off refused; zone on overrides global off; zone off
  overrides global on; no order row left behind by a refusal; online payments
  unaffected; unknown flags read as enabled.

## Open

- Deploy the endpoint: `npm run functions:deploy` carries it.
- The panel is admin-only by role gate, but there is no audit *view* in the app yet:
  the evidence is in `audit_logs`, read from SQL.
- 124 and 125 are not applied in production (prod is at 123). Until 125 is applied,
  `is_feature_enabled` does not exist there and the client keeps everything on —
  which is the intended degradation, but it also means the switch is inert until
  the migration lands.
