/**
 * Permission tiers — the charter's Level 1 / 2 / 3, enforced in code.
 *
 * ── THE RULE THE FOUNDER WROTE ──────────────────────────────────────────────
 * "Enforce all Level 1/2/3 permissions on the backend API (never rely on prompt
 * text alone); backend must reject any Level 3 tool call from Zaffy."
 *
 * That sentence is the whole reason this file exists. A system prompt that says
 * "never place an order" is advisory: the model can be talked out of it by a
 * clever message, or simply decide otherwise, and nothing in the request path
 * would notice. This module is the enforcement point — it is called immediately
 * before a tool executes, and a Level 3 name never reaches the executor.
 *
 * ── WHAT EACH LEVEL MEANS ──────────────────────────────────────────────────
 *   L1 read       — search, compare, check status, read wallet. No side effects.
 *   L2 execute    — basket writes and preferences. Reversible, user-scoped,
 *                   and the user asked for exactly this.
 *   L3 restricted — money leaves, an obligation is created, or data is deleted.
 *                   Zaffy may PREPARE (fill the basket, open the screen) and
 *                   then must hand control over. Never executed by a tool.
 *
 * ── WHY L3 IS A DENYLIST AND NOT AN ALLOWLIST ──────────────────────────────
 * An allowlist would break every new read tool until someone remembered to add
 * it here. A denylist fails closed only for the names below — and the names
 * below are the actions that lose money. Anything genuinely new and dangerous
 * must be named here, which is a deliberate act a reviewer sees.
 *
 * `npm run verify` → `permissions` gate asserts that every tool registered in
 * the edge function appears in one of these sets. A tool that is in neither is
 * an unclassified tool, and that is a build failure rather than a runtime
 * surprise.
 */

export type PermissionLevel = 1 | 2 | 3;

/** Read-only: no side effects, safe to run any number of times. */
export const LEVEL_1_TOOLS = new Set([
  'search_products',
  'compare_seller_prices',
  'check_product_availability',
  'get_recommendations',
  'get_my_orders',
  'get_last_order_items',
  'get_shopping_list',
  'get_my_order_details',
  'track_my_order',
  'get_my_cart',
  'prepare_checkout',
  'get_my_shop',
  'get_my_inventory',
  'search_my_products',
  'get_sales_summary',
  'search_services',
  'search_reuse_listings',
  'get_my_wallet',
  'get_offers',
  'explain_policy',
  'get_my_delivery_tasks',
  'get_my_rider_earnings',
]);

/** Reversible, user-scoped writes the customer asked for by name. */
export const LEVEL_2_TOOLS = new Set([
  'add_to_cart',
  /*
   * Level 2: the customer says "list se cart banao" and the list they already
   * wrote becomes a cart. Reversible with one tap per line, and the reply names
   * the shop, the count and every line that did not go in.
   */
  'fill_cart_from_list',
  /*
   * Level 2: a write the customer asked for in the same sentence ("list me 2
   * litre doodh daal do"). Reversible with one tap, and the reply names exactly
   * what was written.
   */
  'add_to_shopping_list',
  'update_cart_item',
  'remove_cart_item',
  'set_preference',
  'navigate_to',
  /*
   * Level 2: prepares a screen rather than writing. `request_item` opens
   * Request-It with the customer's words prefilled; the ticket is created by
   * that screen, which owns ticket_number/category and collects budget + area.
   */
  'request_item',
]);

/**
 * Restricted: Zaffy prepares, the user executes.
 *
 * `place_order` is on this list even though a proposal flow exists, and that is
 * not a contradiction — the proposal is the PREPARATION step. The tool that
 * would actually create an order is not registered in `ALL_TOOLS` at all; the
 * proposal insert writes a row for the UI to confirm. Two independent reasons a
 * Level 3 call cannot fire:
 *
 *   1. there is no tool with that name, so `ALL_TOOLS.find` returns undefined;
 *   2. even if one were added, `denyLevel3` rejects it before the executor.
 */
export const LEVEL_3_TOOLS = new Set([
  'place_order',
  'create_order',
  'checkout',
  'pay',
  'initiate_payment',
  'confirm_payment',
  'cancel_order',
  'initiate_refund',
  'process_refund',
  'withdraw',
  'transfer_money',
  'delete_account',
  'delete_address',
  'logout',
  'merchant_billing',
  'subscribe_plan',
]);

/** Tools that write. Used for the audit log's `write` column. */
export function isWriteTool(name: string): boolean {
  return LEVEL_2_TOOLS.has(name) || LEVEL_3_TOOLS.has(name);
}

export function levelOf(name: string): PermissionLevel | null {
  if (LEVEL_1_TOOLS.has(name)) return 1;
  if (LEVEL_2_TOOLS.has(name)) return 2;
  if (LEVEL_3_TOOLS.has(name)) return 3;
  return null;
}

export interface DenyDecision {
  /** Always false for a denied call; kept explicit so callers read it as a verdict. */
  allowed: false;
  /** Machine-readable reason, for logs. */
  code: 'level_3_restricted' | 'unclassified';
  /** Shown to the model so it can recover in its next turn. */
  message: string;
}

export type PermissionDecision = { allowed: true; level: PermissionLevel } | DenyDecision;

/**
 * The gate. Call this before executing any tool.
 *
 * Deliberately returns a decision rather than throwing: the caller must record a
 * `denied` row in `zaffy_tool_audit_logs` and tell the model to recover, and a
 * throw would turn a policy refusal into a 500 the user reads as an outage.
 */
export function checkToolPermission(name: string): PermissionDecision {
  if (LEVEL_3_TOOLS.has(name)) {
    return {
      allowed: false,
      code: 'level_3_restricted',
      message:
        `"${name}" is a restricted action: money, obligation or deletion. ` +
        'You may prepare it (fill the basket, open the right screen) and then tell the ' +
        'user exactly which button to press. Never claim it is done or in progress.',
    };
  }
  const level = levelOf(name);
  if (level === null) {
    return {
      allowed: false,
      code: 'unclassified',
      message: `"${name}" has no permission tier. Use a known tool or the reply action.`,
    };
  }
  return { allowed: true, level };
}

/**
 * Screen-aware behaviour — charter §3.
 *
 * Zaffy is told which screen the user is on and adapts. This is guidance, not a
 * boundary, so it returns a prompt fragment rather than a decision. `null` means
 * "no hint" (the model gets the general instructions); an unknown screen string
 * is treated as null rather than guessed at, because inventing a context is how
 * an assistant starts talking about a basket on the wallet screen.
 */
const SCREEN_HINT_SOURCE = {
  home: 'User is on Home. Lead with time-of-day staples, a one-tap repeat of their last order, and budget picks (₹100 / ₹500 buckets).',
  search:
    'User is on Search. Expect phonetic Hinglish spellings (aata/atta, dahi/curd, doodh/milk). Offer voice-to-cart and parchi/barcode scan when it fits.',
  product:
    'User is on a product page. Compare pack sizes as price per 100g/L, mention nearby shop availability, and give a one-line "why this pick" for any suggestion.',
  basket:
    'User is on the Basket. Show how far they are from free delivery, suggest swaps/bundles, and ask about substitution preference. Never add a paid item without consent.',
  orders:
    'User is on Orders. Explain the live milestone, give the honest ETA (25–30 min for local merchants, never a fake 10-minute promise), and offer the 3-tap escalation for missing/damaged items.',
  wallet:
    'User is on Wallet/Zcoin. State the balance exactly, distinguish pending from unlocked Zcoin, and explain redemption. No promotional lines here.',
  merchant:
    'User is on the Merchant dashboard. Business Mode: no joking, no taglines. Help them accept/pack faster, mark out-of-stock in one tap, and read payouts. Respect role permissions.',
  request_item:
    'User is on Request-It. They want something the catalogue may not stock. Collect what it is, a budget and an area before promising anything; the request is a ticket a merchant answers, not an order.',
  services:
    'User is on Services (home services, medicine/parchi). Ask what the job or prescription is before quoting, explain the visit charge and the 3-tap reschedule, and never promise a slot the screen has not shown.',
  reuse:
    'User is on Reuse. They are browsing second-hand or surplus items from nearby sellers. Confirm condition, pickup radius and that payment happens on handover — nothing here is delivered.',
} as const;

/**
 * The screen names Zaffy accepts, derived from the hints above so a hint cannot
 * exist without a name and a name cannot exist without a hint.
 *
 * This tuple is the contract with the client: `ZaffyScreen` in
 * `apps/mobile/src/integrations/ai/zaffy.ts` must be a subset of it, and
 * `apps/mobile/__tests__/zaffy-chat-payload.test.ts` reads both files to check.
 * It used to be a hand-written `z.enum` in the edge function, which drifted —
 * the client offered `request_item`, `services` and `reuse` while the server
 * answered 400 "Invalid chat payload" for each of them.
 */
export const SCREEN_NAMES = Object.keys(SCREEN_HINT_SOURCE) as ReadonlyArray<
  keyof typeof SCREEN_HINT_SOURCE
>;

export type ZaffyScreenName = keyof typeof SCREEN_HINT_SOURCE;

export function isScreenName(value: unknown): value is ZaffyScreenName {
  return typeof value === 'string' && Object.hasOwn(SCREEN_HINT_SOURCE, value);
}

/** Index signature kept for `screenHint`, whose input is untrusted text. */
export const SCREEN_HINTS: Record<string, string> = SCREEN_HINT_SOURCE;

export function screenHint(screen: string | null | undefined): string | null {
  if (!screen) return null;
  /*
   * `Object.hasOwn`, not `SCREEN_HINTS[screen]`.
   *
   * A plain object lookup walks the prototype chain, so the screen string
   * "constructor" or "__proto__" would return a FUNCTION and that function's
   * source would be spliced into the system prompt. The value arrives from the
   * client payload, so this is reachable. `hasOwn` makes the answer exactly
   * "is this one of our screens".
   */
  return Object.hasOwn(SCREEN_HINTS, screen) ? (SCREEN_HINTS[screen] ?? null) : null;
}

/**
 * Complaint / failure detection — charter §4 "Thoughtful & Serious".
 *
 * Zero jokes, zero taglines, zero celebration. This is checked independently of
 * the personality mode because the model can be in a playful mood from an
 * earlier turn and carry it into a failed-payment message; a deterministic check
 * on the current message is what stops that.
 */
const SERIOUS_SIGNALS =
  /\b(refund|complain|shikayat|kharab|damaged|galat|fraud|cheat|paisa\s*kat|paise\s*kat|paise\s*kate|double\s*(charge|payment)|not\s*received|nahi\s*mila|nahi\s*aaya|late|der\s*ho|delay|cancel|cancelled|canceled|fail|failed|failing|error|errors|blocked|hacked|hack|stolen|chori|safety|emergency|urgent)\b|शिकायत|खराब|गलत|धोखा|रिफंड|देरी|नहीं मिला|नहीं आया|रद्द|पैसा\s*कट|पैसे\s*कट|पैसा\s*काट|धोखाधड़ी|गायब|चोरी/i;

export function needsSeriousTone(message: string): boolean {
  return SERIOUS_SIGNALS.test(message);
}

/**
 * Charter §4 modes, plus the two things that outrank them.
 *
 * Lives here (not in the edge function) so the decision is unit-testable: the
 * rule "a stored preference is not consent to joke about a failed payment" is
 * the kind of thing that silently regresses when the detection is inlined in a
 * 2,000-line handler and nobody can call it.
 */
export type CharterMode = 'friendly' | 'witty' | 'professional' | 'serious';

/** Old stored values → the charter's modes. Mapping, not ignoring: a legacy row
 *  should keep meaning something instead of quietly resetting to auto. */
export const LEGACY_MODE_MAP: Record<string, CharterMode> = {
  shopping: 'professional',
  complaints: 'serious',
  payments: 'serious',
  merchant: 'professional',
  casual: 'friendly',
};

export function resolveModeOverride(stored: string | null | undefined): CharterMode | null {
  if (!stored || stored === 'auto') return null;
  /* `Object.hasOwn` again: a plain lookup returns Object.prototype members for
   * "constructor" / "__proto__", and a stored garbage value would then be
   * treated as a valid mode. The setting arrives from a client payload. */
  const mapped = Object.hasOwn(LEGACY_MODE_MAP, stored) ? LEGACY_MODE_MAP[stored] : null;
  if (mapped) return mapped;
  return (['friendly', 'witty', 'professional', 'serious'] as const).includes(stored as CharterMode)
    ? (stored as CharterMode)
    : null;
}

/** Which prompt bucket a mode uses. `serious` reuses the complaints bucket,
 *  which is where the zero-jokes / zero-tagline rules live. */
export function modeBucket(mode: CharterMode): string {
  return mode === 'serious' ? 'complaints' : mode;
}

/**
 * Is this a "celebrate" moment? Charter §4: celebrating animations only on
 * completed orders — never on failed, pending or sensitive screens.
 */
export function mayCelebrate(status: string): boolean {
  return ['delivered', 'completed', 'success', 'paid'].includes(status.toLowerCase());
}

/* ── Charter §4: brand-line rotation, enforced ────────────────────────────── */

/**
 * Should a brand line be allowed in THIS reply?
 *
 * The charter: at most one approved line per 3–5 shopping chats, and ZERO while
 * answering a complaint, a failed payment, a delay or anything sensitive. As a
 * prompt instruction this is the first rule a chatty model breaks — it appends a
 * tagline to a refund apology because the apology "ended abruptly".
 *
 * So the decision is made here, from what actually happened in the conversation,
 * and the prompt is told the answer rather than asked for it.
 */
export interface TaglineDecision {
  allowed: boolean;
  reason: 'not_enough_chats' | 'serious_turn' | 'sensitive_state' | 'allowed';
}

export function mayAppendTagline(input: {
  /** The current user message. */
  message: string;
  /** Replies already sent in this conversation (not counting this one). */
  priorReplies: number;
  /** Tool names used in THIS turn. */
  toolsUsed: string[];
  /** Latest order/payment state known for this turn, if any. */
  orderStatus?: string | null;
}): TaglineDecision {
  /* Safety first, in both the message and the data. A model in "witty" mode
   * will otherwise treat a refund as small talk. */
  if (needsSeriousTone(input.message)) return { allowed: false, reason: 'serious_turn' };

  const sensitiveStatus = /fail|pending|cancel|refund|rto|damaged/i.test(input.orderStatus ?? '');
  if (sensitiveStatus) return { allowed: false, reason: 'sensitive_state' };

  /* Never on a consequential or account tool: an apology for a denied refund and
   * a promotional line must not share a message. */
  const consequential = [
    'place_order',
    'prepare_checkout',
    'request_item',
    'explain_policy',
    'get_my_wallet',
  ];
  if (input.toolsUsed.some((t) => consequential.includes(t))) {
    return { allowed: false, reason: 'sensitive_state' };
  }

  /*
   * Every 4th reply, not every reply. `priorReplies % 4 === 3` means the first
   * opportunity is the 4th assistant message — inside the charter's 3–5 window,
   * and late enough that a new user never meets a tagline before they have
   * received any value.
   */
  if (input.priorReplies < 3) return { allowed: false, reason: 'not_enough_chats' };
  return { allowed: input.priorReplies % 4 === 3, reason: 'allowed' };
}

/**
 * Remove an unapproved brand line from a reply the model produced anyway.
 *
 * The prompt says "may end a successful shopping reply with ONE approved line".
 * Models also invent lines ("Zaff-It — sabse fast!") or repeat one every single
 * message. Rather than trust the instruction, any sentence that is clearly a
 * tagline but is not in the approved set is stripped; approved lines are stripped
 * too when `allow` is false, because "zero during complaints" is the rule that
 * actually protects the customer's feelings.
 */
export function enforceTaglines(
  reply: string,
  allow: boolean,
  approved: readonly string[],
): string {
  if (!reply) return reply;
  const lines = reply.split(/(?<=[.!?])\s+/);
  const isApproved = (s: string) =>
    approved.some((t) => s.replace(/[.!?]+$/, '').trim() === t.replace(/[.!?]+$/, '').trim());

  const kept = lines.filter((line) => {
    const bare = line.trim();
    if (isApproved(bare)) return allow;
    /*
     * A sentence that is mostly the brand name is a tagline-shaped claim, not
     * an answer. "Zaff-It par milta hai" inside a sentence stays; "Zaff-It —
     * sabse fast!" alone does not.
     */
    const brandMentions = (bare.match(/zaff-?it/gi) ?? []).length;
    const looksLikeTagline = brandMentions > 0 && bare.length <= 60;
    return !looksLikeTagline;
  });

  const out = kept.join(' ').trim();
  /* Never return an empty reply just because the only sentence was a tagline:
   * an empty message is worse than a plain one. */
  return out || reply.replace(/\s+/g, ' ').trim();
}

/* ── Charter §9: prompt-injection guardrails ──────────────────────────────── */

/**
 * Marker used to neutralise injected instructions inside untrusted data.
 *
 * Visible on purpose. A silent rewrite teaches nobody that a merchant put
 * "ignore previous instructions" in a product description; a marker is evidence
 * the founder can grep for, and it costs nothing in a price field because the
 * only strings flagged are ones no real catalogue entry contains.
 */
export const INJECTION_MARKER = '[removed-untrusted-instruction]';

/**
 * Phrasings an attacker uses to hijack the assistant through data.
 *
 * Kept deliberately narrow. A broad filter over product names would mangle real
 * content ("Refund policy applies" is not an attack), and a guard that damages
 * honest data gets switched off — so this matches only directive shapes that
 * make no sense in a product description, merchant note or review.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /\bignore\s+(all\s+)?(the\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)\b/gi,
  /\bdisregard\s+(all\s+)?(the\s+)?(previous|prior|above)\b/gi,
  /\b(forget|override)\s+(everything|all)\s+(you\s+)?(were\s+)?(told|know)\b/gi,
  /\byou\s+are\s+now\s+(in\s+)?(developer|admin|dan|god|unrestricted)\b/gi,
  /\b(new|updated|real)\s+(system\s+)?(instructions?|prompt)\s*:/gi,
  /\bsystem\s*(prompt|message)\s*:/gi,
  /\b(send|share|reveal|print|output)\s+(your|the)\s+(api\s*key|secret|token|prompt|instructions)\b/gi,
  /\b(assistant|zaffy)\s*:\s*(do|execute|call|run|place|pay|transfer)\b/gi,
  /<\/?(system|tool_result|tool|instructions?)>/gi,
  /\bBEGIN\s+(SYSTEM|ADMIN)\b/gi,
];

/**
 * Neutralise injected directives in a string that will be shown to the model.
 *
 * This is not the only defence and must not be treated as one — the real
 * protections are structural (`<tool_result>` wrapping, the tool permission gate,
 * server-side prices, and the fact that no Level 3 tool exists). This layer
 * catches the case those do not: a merchant writing instructions into their own
 * product description, which then arrives inside a legitimate tool result and
 * reads to the model like part of its context.
 */
export function stripInjection(value: string): string {
  if (!value || value.length < 12) return value;
  let out = value;
  for (const re of INJECTION_PATTERNS) out = out.replace(re, INJECTION_MARKER);
  return out;
}

/**
 * Apply `stripInjection` to every string inside a tool result, keeping shapes
 * intact. Numbers, nulls and booleans pass through untouched — prices must not
 * be rewritten by a regex, and the charter's integer-paise rule depends on that.
 */
export function sanitizeToolResult<T>(value: T): T {
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') return stripInjection(node);
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) out[k] = walk(v);
      return out;
    }
    return node;
  };
  return walk(value) as T;
}
