/**
 * The `/chat` payload, validated once, in a module both runtimes can import.
 *
 * ── THE BUG THIS FILE EXISTS BECAUSE OF ────────────────────────────────────
 * `chatSchema` in the edge function required `conversation_id` to be a UUID when
 * present. The client sends `conversation_id: conversationId`, and that value is
 * `null` until the first reply comes back — so the *first message of every new
 * conversation* was answered 400 "Invalid chat payload". Nothing about the
 * message was wrong; the field was null, which is the normal state of a new
 * chat. The same schema also listed seven screens while the client's `ZaffyScreen`
 * union offered ten, so `request_item`, `services` and `reuse` were rejected the
 * moment any screen passed one.
 *
 * ── WHY PLAIN CODE AND NOT ZOD ─────────────────────────────────────────────
 * The function imports zod as `npm:zod@^4.6.7`, a specifier Node cannot resolve,
 * so a schema built with it cannot be exercised by `node --test`. Validation that
 * only runs in production is how the null got through. This module is plain
 * TypeScript: the function calls it, the tests call it, and there is one copy.
 *
 * Validation stays strict where strictness protects the prompt (the locale is
 * mapped to three literals, never passed through), and forgiving where the client
 * cannot be expected to know better (a null or absent conversation id is a new
 * chat; an unknown screen is ignored, which is what the old doc comment promised
 * even though the enum rejected it).
 */
import { isScreenName, type ZaffyScreenName } from './permissions.ts';

export const CHAT_LOCALES = ['en-IN', 'hi', 'hinglish'] as const;
export type ChatLocale = (typeof CHAT_LOCALES)[number];

/**
 * Every tag the app can put in front of a user, mapped to the three the prompt
 * understands. `mwr` (Marwari) reads Hindi, exactly as `RiderZaffyScreen` already
 * assumes; `hi-Latn` is Hinglish by definition. The table is a whitelist so an
 * unknown value — including anything that looks like prompt text — becomes the
 * default rather than reaching the system prompt.
 */
const LOCALE_ALIASES: Readonly<Record<string, ChatLocale>> = {
  en: 'en-IN',
  'en-in': 'en-IN',
  'en-us': 'en-IN',
  'en-gb': 'en-IN',
  english: 'en-IN',
  hi: 'hi',
  'hi-in': 'hi',
  mwr: 'hi',
  marwari: 'hi',
  'hi-latn': 'hinglish',
  hinglish: 'hinglish',
};

export function normaliseChatLocale(input: unknown): ChatLocale {
  if (typeof input !== 'string') return 'hinglish';
  return LOCALE_ALIASES[input.trim().toLowerCase()] ?? 'hinglish';
}

export interface ChatPayload {
  readonly query: string;
  readonly conversationId: string | null;
  readonly locale: ChatLocale;
  readonly screen: ZaffyScreenName | null;
}

export type ChatPayloadResult = { ok: true; value: ChatPayload } | { ok: false; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `reason` is returned, not thrown, and the route puts it in the 400 body. A bare
 * "Invalid chat payload" is what made this bug take a session to find: the
 * message named the envelope but not the field.
 */
export function normaliseChatPayload(raw: unknown, maxChars: number): ChatPayloadResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: 'body must be a JSON object' };
  }
  const body = raw as Record<string, unknown>;

  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (!query) return { ok: false, reason: 'query is required' };
  if (query.length > maxChars) {
    return { ok: false, reason: `query is longer than ${maxChars} characters` };
  }

  const rawConversation = body.conversation_id;
  let conversationId: string | null = null;
  if (rawConversation !== undefined && rawConversation !== null && rawConversation !== '') {
    if (typeof rawConversation !== 'string' || !UUID.test(rawConversation)) {
      return { ok: false, reason: 'conversation_id must be a UUID or null' };
    }
    conversationId = rawConversation;
  }

  return {
    ok: true,
    value: {
      query,
      conversationId,
      locale: normaliseChatLocale(body.locale),
      screen: isScreenName(body.screen) ? body.screen : null,
    },
  };
}
