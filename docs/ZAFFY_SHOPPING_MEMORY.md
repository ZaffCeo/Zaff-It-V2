# Zaffy Shopping Memory — architecture and staged plan

Approved decision: **Customer-Controlled Shopping Memory.** Memory improves a
recommendation; it never states a price, a stock level or a delivery estimate.

## What already exists (reuse, do not duplicate)

| Piece | Where | State |
|---|---|---|
| Memory rows | `public.zaffy_user_memories` (019) | exists: `memory_type`, `memory_content`, `source` (`ai_detected`/`user_added`), `confidence`, `user_approved` |
| Owner RLS | 019, policies `zaffy_mem_*_own` | exists: owner CRUD, admin read |
| Endpoints | `zaffy-ai-assistant` `/memory`, `/memory/:id` | exists: list, add, approve/edit, delete |
| Extraction | `zaffy-ai-assistant` preference extractor | exists: writes `ai_detected`, `user_approved=false`, returns the row to the client |
| Retrieval | prompt block `<user_memories>` | exists, but **not consent-gated** |
| Audit | `public.audit_logs` (001) | exists, unused by memory |

There is no consent switch, no source taxonomy beyond two values, no expiry, no
audit trail, and no way to say "this is inferred, show it as a question".

## Schema (migration `238_zaffy_shopping_memory.sql`)

### 1. Consent — OFF by default

```sql
create table public.zaffy_memory_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
```

A row that does not exist means OFF. The edge function reads this before it
extracts or injects anything, so "no row" and "enabled = false" behave the same.

### 2. Memory rows — extend `zaffy_user_memories`

| Column | Type | Why |
|---|---|---|
| `source` | `customer_confirmed` \| `behaviour_derived` \| `system_inferred` | the brief's three origins; old `user_added` → `customer_confirmed`, old `ai_detected` → `system_inferred` (backfilled) |
| `status` | `pending` \| `confirmed` \| `rejected` \| `expired` | `pending` is shown as a question, never used as a fact |
| `confidence` | existing numeric(3,2) | inferred rows start at 0.75, behaviour-derived at 0.6 |
| `expires_at` | timestamptz null | habits decay; a preference may not |
| `last_seen_at` | timestamptz | when the evidence last repeated |
| `evidence_count` | int default 1 | one mention is not a habit |
| `memory_key` | text null | dedupe key (`brand:milk`), unique per user where not null |

Invariants enforced in SQL, not in prose:

- `source = 'system_inferred'` **cannot** be `status = 'confirmed'` unless
  `user_approved` is true → `check (not (source = 'system_inferred' and status = 'confirmed' and not user_approved))`.
- `status = 'confirmed'` requires `user_approved` for every source. Confirmation
  is a customer action, never a server inference.

### 3. Audit — server-side, not caller-side

A trigger on `zaffy_user_memories` writes `insert` / `update` / `delete` into
`public.audit_logs` with `entity_type = 'zaffy_user_memory'`, the old and new
row, and `actor_id = auth.uid()`. A trigger is used because it cannot be
forgotten by a new code path, and because it also covers direct client writes
that pass RLS.

### 4. Retrieval contract

`memoryPolicy.ts` decides what may enter the prompt:

- only `status = 'confirmed'` rows may be stated as facts;
- `pending` rows are rendered as a question ("Aap usually 2 litre doodh lete
  hain — is baar bhi add karun?"), never as a fact;
- `expired` and `rejected` are never rendered;
- memory is always rendered **outside** `<tool_result>`, and the prompt rule
  stays: price, stock, availability and delivery come only from tools.

## Stages

| Stage | Scope | Verifiable by |
|---|---|---|
| **1 (this commit)** | migration 202: settings table, extended columns, backfill, invariants, audit trigger, RLS; `memoryPolicy.ts` (pure) + tests | `node --test`, structure/lint gates |
| 2 | Edge wiring: consent gate on extract + inject, `/memory/settings` GET/PUT, `DELETE /memory` (clear all), status-aware PATCH, audit on the endpoint path | source-level tests + manual curl |
| 3 | Client: Settings → "Shopping memory" toggle (OFF default), memory list with edit/delete, clear-all confirm | screen test + manual |
| 4 | Behaviour-derived writes: repeat-purchase detection from `orders` (read-only, consent-gated), `evidence_count`, `last_seen_at` | pure tests over fixtures |
| 5 | RLS + isolation tests against a real database (pgTAP or a scripted psql harness) — needs the DB available in CI | CI job |

Stage 5 is deliberately last: the repo has no database in the test loop today,
and writing RLS tests that cannot run is worse than writing none. The migration
is written so those tests are the only thing missing.

## Non-goals

- No vector database, no embeddings, no paid infrastructure.
- No new user, order or catalogue tables — `profiles`, `orders`, `products`
  stay the single source of truth.
- No storage of payment credentials, OTPs, addresses or anything the brief
  calls unnecessary sensitive information.
