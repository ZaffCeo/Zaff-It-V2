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

The writer (`set_zone_feature_flag`) is service-role only, by design: only the
admin console (or the founder in the SQL editor) may change a switch, and every
change is audited with its note.

```sql
select public.set_zone_feature_flag('payments.cod', false, null, 'razorpay outage 21:04');
select public.set_zone_feature_flag('payments.cod', true,  null, 'razorpay recovered 21:41');
```

There is no in-app admin toggle yet, on purpose: the mobile app runs as
`authenticated`, the writer is granted to `service_role`, and adding an edge
function that elevates would be a new privileged surface — worth doing
deliberately, not as a side effect of wiring the read side. It is listed below.

## Enforced by

- `apps/mobile/__tests__/feature-flags.test.ts` — names, uniqueness, absence-means-on,
  that only an explicit `false` disables, that the client reads the function and
  never the revoked table, and that checkout consults the switch.
- `scripts/test-sql-kill-switch.mjs` (`npm run test:sql`) — against a real Postgres:
  no row accepted; platform off refused; zone on overrides global off; zone off
  overrides global on; no order row left behind by a refusal; online payments
  unaffected; unknown flags read as enabled.

## Open

- An admin toggle for the switches (needs a service-role edge function with an
  admin guard).
- 124 and 125 are not applied in production (prod is at 123). Until 125 is applied,
  `is_feature_enabled` does not exist there and the client keeps everything on —
  which is the intended degradation, but it also means the switch is inert until
  the migration lands.
