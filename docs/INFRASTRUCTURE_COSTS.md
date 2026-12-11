# Infrastructure costs (free-first)

All figures are the published free tiers as of 2026-11-26. **A free tier is a limit,
not a promise** — each row says what happens when it runs out.

| Service                                       | Free tier                                                                                  | Card required                 | When exceeded                                                 | Self-hosting                                              |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| **Supabase** (Postgres, Auth, Edge Functions) | 2 projects, 500 MB DB, 1 GB storage, 5 GB egress, 50k MAU; edge functions 500k invocations | No                            | Project pauses / reads blocked until upgrade (Pro $25/mo)     | Yes — `supabase/` is portable Postgres; would need a host |
| **Cloudflare Workers**                        | 100k requests/day                                                                          | No                            | Requests fail (error 1027) until the next day or a $5/mo plan | Partly — Workers runtime is proprietary                   |
| **Cloudflare R2**                             | 10 GB storage, class A 1M/mo, class B 10M/mo, **no egress fee**                            | No (card on file for overage) | Billed per GB after the free tier                             | Yes — S3-compatible                                       |
| **Cloudflare CDN**                            | Unlimited bandwidth on free plan                                                           | No                            | —                                                             | n/a                                                       |
| **GitHub Actions**                            | 2,000 minutes/mo private, unlimited public                                                 | No                            | Billed per minute                                             | Self-hosted runner                                        |
| **GitHub Dependabot/CodeQL**                  | Included, CodeQL free for public repos                                                     | No                            | —                                                             | n/a                                                       |
| **Sentry** (if Batch 1 lands)                 | 5k errors/mo, 30-day retention, 1 user                                                     | No                            | Events dropped                                                | Yes — self-hosted is heavy; GlitchTip is the light option |
| **PostHog** (if ever)                         | 1M events/mo, EU or US host                                                                | No                            | Events dropped                                                | Yes                                                       |
| **Expo EAS Build**                            | 30 builds/mo on free                                                                       | No                            | Queued / paid tier                                            | Yes — local `expo run:android`                            |
| **Maestro**                                   | Open source                                                                                | No                            | —                                                             | n/a                                                       |
| **Context7 / Supabase MCP**                   | Free                                                                                       | No                            | —                                                             | n/a                                                       |

## What the pilot actually costs

Today: **₹0/month** — Supabase free, Cloudflare free, GitHub free, no analytics, no
crash service. The only cost that appears with growth is Supabase Pro ($25) once the
database passes 500 MB or the project needs to stay un-paused, and Cloudflare Workers
past 100k requests/day (roughly 2–3k orders/day at this request shape).

## Deliberately rejected on cost

- **Redis / a second database** — a monthly bill for a problem Postgres already solves.
- **PostHog today** — a privacy surface and a second SDK for a pilot that has no
  analyst reading it.
