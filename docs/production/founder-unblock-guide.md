# Founder unblock guide — what only you can do

Four things are blocking work that I cannot do from here, plus one request that would
make everything faster. Each entry says exactly what to click, what I get, and what it
unlocks. Nothing here needs a laptop.

---

## 1. Figma file link — 2 minutes

**Why:** "follow the founder's screenshots literally" currently means I guess at spacing,
type scale and states. With the file I read the real tokens instead of inventing them.

**Steps**

1. Open the Zaff design file in Figma.
2. Top-right **Share**.
3. Set **Anyone with the link → Can view** (view is enough; I never edit).
4. **Copy link** and paste it in chat. A link to one frame is fine to start; the whole
   file is better.

**What I do with it:** extract the colour/spacing/type values into the token file, and
compare the components I have built against the real ones — then list the differences
instead of guessing.

---

## 2. `EXPO_TOKEN` — 5 minutes, one secret

**Why:** FlashList, MMKV, push notifications and camera are native modules. Until one
EAS build runs, nobody — me included — can claim they work.

**Steps**

1. Go to <https://expo.dev> → sign in → **Account settings → Access tokens**.
2. **Create token**, name it `github-actions`, copy it.
3. Open the GitHub repo → **Settings → Secrets and variables → Actions → New repository
   secret**.
4. Name: `EXPO_TOKEN`, value: the token. Save.

**Do not paste the token in chat.** The steps above put it where CI can read it and
nowhere else. Once it exists I will run the `customer-preview` APK build and report the
result.

---

## 3. One restore point before any database change — 3 minutes

**Why:** migrations 121, 122 and 123 are tested and **not deployed**. Deploying them is a
one-way act on live data, so it needs a restore point first.

**Steps**

1. Supabase dashboard → project `zaff-it-prod` → **Database → Backups**.
2. Confirm a backup exists from the last 24 hours. If the plan has **Point in Time
   Recovery**, note the earliest restorable time.
3. Screenshot or copy that time into chat and say **"backup ready, migrations chalao"**.

**What I do:** apply 121–123 in one reviewed batch, then run the invariant queries against
production and show you the before/after.

---

## 4. Two credentials that only you can register

| What                                                  | Where                                                                                    | What it unlocks                                                |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| **DLT registration** (entity + header + OTP template) | <https://www.trai.gov.in> → DLT portal of your SMS provider (Fast2SMS/MSG91 handle this) | Real OTP login. Without it, phone auth cannot go live in India |
| **Razorpay KYC → live keys**                          | Razorpay dashboard → **Account & Settings → API keys**                                   | Real payments. Test mode is already verified server-side       |

Both are paperwork, not engineering. Both have waiting periods, so starting them today is
the cheapest thing on this list.

For Razorpay keys: put them in **Supabase → Project Settings → Edge Functions → Secrets**
as `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`. Again, not in chat.

---

## 5. One request to Arena support — makes me much better

**Why:** I cannot see my own UI. Playwright's browser download host is not reachable from
this sandbox, so screenshot-based verification — the rule you set — is impossible for me
to satisfy alone.

**Ask support to allow outbound access to:**

- `cdn.playwright.dev`
- `playwright.download.prss.microsoft.com`

**What it unlocks the moment it is allowed**

| Today                            | With browsers                     |
| -------------------------------- | --------------------------------- |
| I write UI, you screenshot it    | I render at 385 and 360 dp myself |
| Visual regressions found by you  | Pixel diffs in CI                 |
| Accessibility checked by reading | axe-core run on every screen      |
| "Looks right" is a claim         | "Looks right" is a diff           |

Until then I will keep shipping a **component gallery page** in the web export, so at
least every state is one URL away and reviewable without a phone.

---

## Order I would do them in

1. **Backup confirmation** (3 min) — unblocks the database work already written
2. **Figma link** (2 min) — unblocks design parity
3. **`EXPO_TOKEN`** (5 min) — unblocks native verification
4. **Razorpay KYC + DLT** (paperwork, start now, finish whenever)
5. **Arena support** (one message) — unblocks screenshots

Nothing above requires you to install anything, run a command, or own a laptop.
