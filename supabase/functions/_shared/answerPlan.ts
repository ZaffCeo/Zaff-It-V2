/**
 * One function that decides how a Zaffy message gets answered, cheapest first.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * The order of the free probes was spread across ~120 lines inside the edge
 * function: greeting, then identity, then canned FAQ, then the DB cache, then a
 * tool plan, then the model. Each probe carried its own guard, and the guards
 * had to agree — `needsLiveData` before identity, `mayAnswerMidChat` before FAQ,
 * greeting only on the first message. Three copies of that reasoning is how the
 * identity probe once swallowed every turn after the first.
 *
 * Here the order is a single list you can read, test, and measure:
 *
 *   1. greeting   — the whole message is "hi"/"namaste", first turn only
 *   2. identity   — "tum kaun ho", "kisne banaya"
 *   3. faq        — published shop facts (delivery fee, COD, timings, returns)
 *   4. catalogue  — "tata salt ka price" — one search RPC and a formatter, no
 *                   model (`productAnswers.ts`). Free only when rows come back;
 *                   the edge function falls through to the model when they do not
 *   5. tool       — the question names a live-data topic; the tool answers it
 *                   with no model round (`directAnswers.ts`)
 *   6. model      — everything else, on the tier `modelRouting.ts` chooses
 *
 * `routeAnswer` returns which of those fired. `apps/mobile/__tests__/
 * zaffy-answer-plan.test.ts` runs the 179-question corpus through it and prints
 * the split, so "how much of Zaffy costs nothing" is a number in CI rather than
 * a claim in a document.
 *
 * ── WHAT THIS IS NOT ────────────────────────────────────────────────────────
 * Not the cache. `answerCache.ts` needs a database round-trip, so it stays a
 * separate step in the edge function, between `faq` and `tool`; including it
 * here would make this function async and untestable in a sub-second test.
 */

import { cacheableRole } from './answerCache.ts';
import { greetingFor, isGreetingOnly } from './content.ts';
import {
  matchLiveTopic,
  matchFaq,
  mayAnswerMidChat,
  needsLiveData,
  type FaqLanguage,
} from './faq.ts';
import { matchIdentity, type IdentityLanguage } from './identity.ts';
import { routeTier, type ModelTier } from './modelRouting.ts';
import { productQuery } from './productAnswers.ts';
import { directPlan, type DirectTool } from './directAnswers.ts';

export type FreeVia = 'greeting' | 'identity' | 'faq';

export interface FreeAnswer {
  via: FreeVia;
  answer: string;
  /** What lands in `zaffy_messages.model`, so the savings stay countable. */
  model: string;
}

export interface PlanContext {
  /** How many messages the conversation already has. */
  historyLength: number;
  /** `customers` | `merchants` | `riders` | … — shop copy is customer-only. */
  role: string;
  /** 0–23, already converted to IST by the caller. */
  hourIst: number;
  language: FaqLanguage;
}

/**
 * The free answer for this message, or null.
 *
 * Order matters and is the whole point: greeting is only checked on the first
 * message (a "hi" mid-checkout is a reply, not a greeting), identity before FAQ
 * (a model asked "which model are you" answers with its own vendor), and
 * `needsLiveData` gates both so "order kahan hai aur tum kaun ho" is answered by
 * the order tools rather than an introduction.
 */
export function freeAnswer(query: string, ctx: PlanContext): FreeAnswer | null {
  if (ctx.historyLength === 0 && isGreetingOnly(query)) {
    return {
      via: 'greeting',
      answer: greetingFor(ctx.hourIst, ctx.language),
      model: 'greeting',
    };
  }

  /* Live-data questions own their turn: the answer is in a row, not in copy. */
  if (needsLiveData(query)) return null;

  const identity = matchIdentity(query, ctx.language as IdentityLanguage);
  if (identity) {
    return {
      via: 'identity',
      answer: identity.answer,
      model: `identity:${identity.entry.topic}`,
    };
  }

  /*
   * Shop facts are customer copy. A merchant asking "delivery charge kitna hai"
   * is asking about their own payouts, and a customer's sentence is the wrong
   * answer to that.
   */
  if (!cacheableRole(ctx.role)) return null;
  if (ctx.historyLength > 0 && !mayAnswerMidChat(query)) return null;

  const faq = matchFaq(query, ctx.language);
  if (faq) return { via: 'faq', answer: faq.answer, model: faq.entry.id };

  return null;
}

export type AnswerRoute = 'free' | 'catalogue' | 'tool' | 'model';

export interface AnswerPlan {
  route: AnswerRoute;
  /** Present when `route === 'free'`. */
  free: FreeAnswer | null;
  /** Which live-data topic a `tool` route will call. */
  toolTopic: ReturnType<typeof matchLiveTopic>;
  /** The catalogue search term, when `route === 'catalogue'`. */
  catalogueTerm: string | null;
  /**
   * When set, the `tool` route is answered by a formatter instead of a model
   * round (`directAnswers.ts`): wallet, offers, and the caller's own order.
   */
  directTool: DirectTool | null;
  /** The model tier, when `route === 'model'`. */
  tier: ModelTier;
}

/**
 * The full plan, in cost order.
 *
 * `tier` is computed for every route because the caller logs it either way, and
 * because a tool round is followed by a model round that must be `quality`
 * (`routeTier` sees `hasToolResult` in the real loop; here the conservative
 * `quality` is what a tool-routed question will need).
 */
export function routeAnswer(query: string, ctx: PlanContext): AnswerPlan {
  const free = freeAnswer(query, ctx);
  if (free) {
    return {
      route: 'free',
      free,
      toolTopic: null,
      catalogueTerm: null,
      directTool: null,
      tier: 'cheap',
    };
  }

  const term = cacheableRole(ctx.role) ? productQuery(query) : null;
  if (term)
    return {
      route: 'catalogue',
      free: null,
      toolTopic: null,
      catalogueTerm: term,
      directTool: null,
      tier: 'cheap',
    };

  const toolTopic = matchLiveTopic(query);
  if (toolTopic)
    return {
      route: 'tool',
      free: null,
      toolTopic,
      catalogueTerm: null,
      directTool: directPlan(query, ctx.role, 'user'),
      tier: 'quality',
    };

  return {
    route: 'model',
    free: null,
    toolTopic: null,
    catalogueTerm: null,
    directTool: null,
    tier: routeTier(query, false),
  };
}
