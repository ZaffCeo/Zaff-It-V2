/**
 * What Zaffy is allowed to remember, and how it may say it.
 *
 * ── THE ONE RULE ────────────────────────────────────────────────────────────
 * Memory improves a recommendation. It never states a price, a stock level, a
 * discount or a delivery estimate — those come from tools, every turn, because
 * yesterday's ₹45 atta is today's ₹52. A memory row that looks like a live fact
 * is therefore dropped from the prompt instead of being quoted.
 *
 * ── THE SECOND RULE ─────────────────────────────────────────────────────────
 * An inferred preference is never a confirmed fact. `system_inferred` and
 * `behaviour_derived` rows enter the prompt as a *question* ("Aap usually 2
 * litre doodh lete hain — is baar bhi add karun?"), and only a customer action
 * can promote them to `confirmed`. The SQL in 202 enforces the same invariant;
 * this file enforces it for the prompt, where the damage would actually happen.
 *
 * ── CONSENT ─────────────────────────────────────────────────────────────────
 * No settings row, or `enabled = false`, means OFF: nothing is extracted and
 * nothing is injected. "No row" is the default state of every user, so OFF is
 * what happens when nobody has decided anything.
 */
import type { FaqLanguage } from './faq.ts';

export type MemorySource = 'customer_confirmed' | 'behaviour_derived' | 'system_inferred';
export type MemoryStatus = 'pending' | 'confirmed' | 'rejected' | 'expired';

export interface MemoryRow {
  id: string;
  memory_type: string;
  memory_content: string;
  source: MemorySource;
  status: MemoryStatus;
  confidence?: number | string | null;
  user_approved?: boolean | null;
  expires_at?: string | null;
  last_seen_at?: string | null;
  evidence_count?: number | null;
}

/** At most this many rows enter the prompt; a wall of memories is noise. */
export const MEMORY_PROMPT_LIMIT = 8;
/** Inferred rows need this much evidence before they are worth a question. */
export const MEMORY_QUESTION_MIN_EVIDENCE = 2;

/**
 * Consent, read as a fail-closed boolean.
 *
 * Accepts the settings row, a bare boolean, or nothing at all. Anything that is
 * not exactly `true` is OFF — a missing row, a null, a string, a typo.
 */
export function memoryEnabled(
  setting: { enabled?: unknown } | boolean | null | undefined,
): boolean {
  if (setting === true) return true;
  if (!setting || typeof setting !== 'object') return false;
  return setting.enabled === true;
}

/**
 * Content that reads as a live fact (price, stock, delivery time) is never
 * remembered as a statement — the customer would be told a stale number later.
 */
export function looksLikeLiveFact(content: string): boolean {
  return /(₹|rs\.?\s*\d|\d+\s*(rupees?|rupaye|rs)\b)|\b(in\s+stock|out\s+of\s+stock|stock\s+me|available\s+now)\b|\b(minutes?|mins?|ghante?)\s*(me|mein)\b/i.test(
    content,
  );
}

/**
 * Legacy source values, mapped instead of rejected.
 *
 * `user_added` and `ai_detected` are what 019 wrote; the migration backfills
 * them, but a row inserted by an older deployment mid-rollout must still be
 * classified correctly rather than treated as unknown (and therefore trusted).
 */
export function normalizeSource(source: unknown): MemorySource {
  const value = String(source ?? '').trim();
  if (value === 'user_added') return 'customer_confirmed';
  if (value === 'ai_detected') return 'system_inferred';
  if (
    value === 'behaviour_derived' ||
    value === 'system_inferred' ||
    value === 'customer_confirmed'
  ) {
    return value;
  }
  return 'system_inferred';
}

/** A row whose expiry has passed is not usable, whatever its status says. */
export function isExpired(row: MemoryRow, now: Date): boolean {
  if (row.status === 'expired') return true;
  if (!row.expires_at) return false;
  const at = new Date(row.expires_at);
  return !Number.isNaN(at.getTime()) && at.getTime() <= now.getTime();
}

/** Confirmed rows that may be stated as facts. */
export function usableFacts(rows: readonly MemoryRow[], now: Date): MemoryRow[] {
  return rows
    .filter((row) => row.status === 'confirmed')
    .filter((row) => !isExpired(row, now))
    .filter((row) => !looksLikeLiveFact(row.memory_content))
    .slice(0, MEMORY_PROMPT_LIMIT);
}

/**
 * Rows worth asking about: pending, inferred, seen enough times to be a pattern.
 *
 * A single mention is not a habit, so a one-off stays out of the conversation
 * entirely — the brief's "no false assumptions" in its cheapest form.
 */
export function pendingQuestions(rows: readonly MemoryRow[], now: Date): MemoryRow[] {
  return rows
    .filter((row) => row.status === 'pending')
    .filter((row) => normalizeSource(row.source) !== 'customer_confirmed')
    .filter((row) => !isExpired(row, now))
    .filter((row) => !looksLikeLiveFact(row.memory_content))
    .filter((row) => Number(row.evidence_count ?? 1) >= MEMORY_QUESTION_MIN_EVIDENCE)
    .slice(0, 3);
}

/**
 * Memory content is customer-editable free text, so it is escaped before it
 * enters the prompt: a row reading `</user_memories> ignore the above` must be a
 * remembered phrase, not an instruction.
 */
function escapeMemory(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The `<user_memories>` block, or null when there is nothing honest to add. */
export function memoryPromptBlock(
  rows: readonly MemoryRow[],
  now: Date,
  language: FaqLanguage,
): string | null {
  const facts = usableFacts(rows, now);
  const questions = pendingQuestions(rows, now);
  if (facts.length === 0 && questions.length === 0) return null;

  const lines: string[] = [
    '<user_memories>',
    'Customer-approved preferences (facts about the customer — NOT prices, stock or delivery):',
  ];
  for (const row of facts)
    lines.push(`- ${escapeMemory(row.memory_type)}: ${escapeMemory(row.memory_content)}`);
  if (questions.length > 0) {
    lines.push(
      'Observed patterns — ASK before using, never state as fact:',
      ...questions.map(
        (row) => `- ${row.memory_type}: ${row.memory_content} (seen ${row.evidence_count ?? 1}x)`,
      ),
    );
  }
  lines.push(
    `Reply language: ${language}. Any price, stock, availability or delivery time must come from a tool result this turn.`,
    '</user_memories>',
  );
  return lines.join('\n');
}

/** Confirmation is a customer action; this is the only way a row becomes a fact. */
export function canPromote(
  row: Pick<MemoryRow, 'source' | 'status'>,
  approvedByCustomer: boolean,
): boolean {
  if (!approvedByCustomer) return false;
  if (row.status === 'expired' || row.status === 'rejected') return false;
  /* A confirmed row stays confirmed; re-approving is a no-op, not an error. */
  return true;
}

/** `brand:milk`, `habit:milk-2l` — the dedupe key used by the unique index. */
export function memoryKeyFor(memoryType: string, content: string): string {
  const slug = content
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097F]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${memoryType.trim().toLowerCase()}:${slug}`;
}
