/**
 * Zaffy AI assistant client — typed wrapper over the zaffy-ai-assistant
 * edge function (orchestrator v14). Handles fresh-session tokens, consistent
 * error surfacing and the proposal confirmation lifecycle.
 */
import { SUPABASE_FUNCTIONS_URL, ensureFreshSession } from '@/core/api/supabase';

const FN = `${SUPABASE_FUNCTIONS_URL}/zaffy-ai-assistant`;

export type ZaffyLocale = 'en-IN' | 'hi' | 'hinglish';

/**
 * Screens Zaffy may reference — the same closed set the edge function validates
 * (`chatSchema.screen`). Kept as a union, not `string`: an unknown screen must
 * be a type error here rather than a silent no-op at runtime.
 */
export type ZaffyScreen =
  | 'home'
  | 'search'
  | 'product'
  | 'basket'
  | 'orders'
  | 'wallet'
  | 'request_item'
  | 'services'
  | 'reuse';

export interface ZaffyProposal {
  id: string;
  action_type: string;
  action_payload: Record<string, unknown>;
  expires_at: string;
  [k: string]: unknown;
}

export interface ZaffyPendingMemory {
  id: string;
  memory_type: string;
  memory_content: string;
}

export interface ZaffyChatResult {
  reply: string;
  conversation_id: string | null;
  proposals: ZaffyProposal[];
  tool_trace: Array<{ tool: string; ok: boolean; write: boolean }>;
  /**
   * Provider/model are internal. The edge function stopped sending them in
   * Pass 10: Zaffy is Zaffy to the customer, and a payload field is a leak
   * surface (see IDENTITY in the assistant's system prompt). Still parsed when
   * present because an older deployed function may send them during a rollout.
   */
  provider?: string;
  model?: string;
  mode: 'user' | 'anon';
  role: string;
  /** Tone mode detected for this turn (friendly, professional, complaints, payments, merchant). */
  personality?: string;
  /**
   * Charter §3: the screen Zaffy pointed at, and any params for it.
   *
   * Server-side the assistant decides WHERE, not what happens there — the user
   * still presses the button. Sent as a separate field rather than embedded in
   * `reply` so the client routes deterministically instead of parsing prose.
   */
  navigate_to?: ZaffyScreen;
  navigate_params?: Record<string, unknown>;
  /** true = sab AI providers down the; reply honest "busy" message hai (v17). */
  ai_degraded?: boolean;
  /** New preferences saved this turn — show approve/delete right in the chat. */
  pending_memories?: ZaffyPendingMemory[];
}

export interface ZaffyConfirmResult {
  confirmed: boolean;
  action: string;
  result: Record<string, unknown>;
}

export interface ZaffyConversation {
  id: string;
  title: string;
  language: string;
  updated_at: string;
}

export interface ZaffyMessage {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  provider?: string | null;
  model?: string | null;
  message_metadata?: Record<string, unknown>;
  created_at: string;
}

export interface ZaffyListItem {
  id: string;
  name: string;
  qty: number;
  unit: string | null;
  product_id: string | null;
  checked: boolean;
  position: number;
}

export interface ZaffyMemory {
  id: string;
  memory_type: string;
  memory_content: string;
  source: string;
  user_approved: boolean;
}

/**
 * The charter's modes as a union, not `string`.
 *
 * The server validates the same set. Typing it here means an old mode name is a
 * compile error rather than a saved-looking setting that silently does nothing —
 * which is exactly what the previous free-form `string` allowed.
 */
export type ZaffyPersonality = 'auto' | 'friendly' | 'witty' | 'professional' | 'serious';

export interface ZaffySettings {
  preferred_language: ZaffyLocale;
  personality_mode: ZaffyPersonality;
  response_length: 'brief' | 'balanced' | 'detailed';
  memory_enabled: boolean;
}

export class ZaffyApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(
  path: string,
  init: RequestInit & { auth?: 'user' | 'anon' } = {},
): Promise<T> {
  const { auth = 'user', ...rest } = init;
  const session = await ensureFreshSession();
  if (auth === 'user' && session.mode !== 'user') {
    throw new ZaffyApiError(401, 'SIGN_IN_REQUIRED', 'Sign in to use Zaffy fully');
  }
  // AUDIT H2: a failed refresh means the token is stale — calling with it
  // would 401 anyway; fail fast so the UI can route to re-auth.
  if (auth === 'user' && session.needsReauth) {
    throw new ZaffyApiError(401, 'SIGN_IN_REQUIRED', 'Your session expired. Please sign in again.');
  }
  /*
   * A rejected `fetch` means the request never reached a server: offline, DNS,
   * TLS, or the platform's own timeout. That is the ONLY case that may be
   * described as a network problem, so it is wrapped with a stable code the UI
   * can recognise. Everything the server actually answered (429 included) comes
   * back as a `ZaffyApiError` below and must not be blamed on the customer's
   * connection.
   */
  let res: Response;
  try {
    res = await fetch(`${FN}${path}`, {
      ...rest,
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
        ...(rest.headers ?? {}),
      },
    });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    throw new ZaffyApiError(0, 'NETWORK', `Zaffy could not be reached (${detail})`);
  }
  // No initial value: both paths below assign it, and a pre-set null would
  // never be read (eslint no-useless-assignment).
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
    /*
     * Translate the statuses a user can actually hit into language they can act
     * on, and keep the server's own message when it has one.
     *
     * Why this is explicit rather than "just show e.message": before this, every
     * non-429/401 failure surfaced the raw string, so a missing function showed
     * `Zaffy error 404` and a body of `{code:"BOOT_ERROR"}` showed nothing at
     * all. Both read as "Zaffy is broken" with no clue which half.
     */
    const fallback =
      res.status === 404
        ? 'Zaffy is not available on this build yet. Please update the app.'
        : res.status === 503 || res.status === 502
          ? 'Zaffy is starting up. Try again in a few seconds.'
          : res.status >= 500
            ? 'Zaffy hit a server error. Please try again.'
            : `Zaffy error ${res.status}`;
    throw new ZaffyApiError(res.status, err?.code ?? 'ERROR', err?.message ?? fallback);
  }
  /*
   * A 200 with no body is not a reply. Returning `null` here would make every
   * caller throw on the first property access (`.tool_trace`) and blame the
   * network for what is actually a bad server response.
   */
  if (body === null || typeof body !== 'object') {
    throw new ZaffyApiError(
      res.status,
      'EMPTY_RESPONSE',
      'Zaffy sent an empty reply. Please try again.',
    );
  }
  return body as T;
}

export const zaffyApi = {
  chat: (query: string, conversationId: string | null, locale: ZaffyLocale, screen?: ZaffyScreen) =>
    call<ZaffyChatResult>('/chat', {
      method: 'POST',
      auth: 'anon',
      body: JSON.stringify({
        query,
        /*
         * Omitted, not sent as null. The server accepts both now, but a deployed
         * function from before this fix read null as "not a UUID" and answered
         * 400 to the first message of every conversation.
         */
        ...(conversationId ? { conversation_id: conversationId } : {}),
        locale,
        /* The current screen, so Zaffy answers for where the user actually is.
         * Optional: the function validates it against the same closed set and
         * ignores an unknown value rather than splicing it into the prompt. */
        ...(screen ? { screen } : {}),
      }),
    }),

  confirmAction: (proposalId: string) =>
    call<ZaffyConfirmResult>(`/actions/${proposalId}/confirm`, { method: 'POST' }),

  listConversations: () => call<{ conversations: ZaffyConversation[] }>('/conversations'),

  getConversation: (id: string) =>
    call<{ conversation: ZaffyConversation; messages: ZaffyMessage[] }>(`/conversations/${id}`),

  deleteConversation: (id: string) =>
    call<{ deleted: boolean }>(`/conversations/${id}`, { method: 'DELETE' }),

  listMemories: () => call<{ enabled: boolean; memories: ZaffyMemory[] }>('/memory'),

  addMemory: (memory_type: string, memory_content: string) =>
    call<{ memory: { id: string } }>('/memory', {
      method: 'POST',
      body: JSON.stringify({ memory_type, memory_content }),
    }),

  patchMemory: (
    id: string,
    patch: { user_approved?: boolean; status?: 'confirmed' | 'rejected'; memory_content?: string },
  ) =>
    call<{ updated: boolean }>(`/memory/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  deleteMemory: (id: string) => call<{ deleted: boolean }>(`/memory/${id}`, { method: 'DELETE' }),

  /** "Clear all memories" — one call, scoped server-side to this customer. */
  clearMemories: () => call<{ cleared: boolean }>('/memory', { method: 'DELETE' }),

  getShoppingList: () => call<{ list_id: string; items: ZaffyListItem[] }>('/shopping-list'),

  addListItem: (item: { name: string; qty?: number; unit?: string; product_id?: string }) =>
    call<{ item: ZaffyListItem }>('/shopping-list', {
      method: 'POST',
      body: JSON.stringify(item),
    }),

  patchListItem: (
    id: string,
    patch: { checked?: boolean; name?: string; qty?: number; unit?: string | null },
  ) =>
    call<{ updated: boolean }>(`/shopping-list/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteListItem: (id: string) =>
    call<{ deleted: boolean }>(`/shopping-list/${id}`, { method: 'DELETE' }),

  clearShoppingList: () => call<{ cleared: boolean }>('/shopping-list', { method: 'DELETE' }),

  /**
   * Fill the cart from the list. The server picks one store (a cart belongs to
   * one store) and answers with what went in and what did not, so the screen
   * never has to guess which shop was chosen.
   */
  fillCartFromList: () =>
    call<{
      ok: boolean;
      store: string | null;
      added: Array<{ name: string; qty: number; price_paise: number | null }>;
      missing: Array<{ name: string; reason: 'not_found' | 'out_of_stock' | 'other_store' }>;
    }>('/shopping-list/fill-cart', { method: 'POST' }),

  getSettings: () => call<{ settings: ZaffySettings }>('/settings'),

  saveSettings: (patch: Partial<ZaffySettings>) =>
    call<{ saved: boolean }>('/settings', { method: 'POST', body: JSON.stringify(patch) }),

  /**
   * Record standalone-Zaffy interest (charter §7).
   *
   * Called only from a real tap — the server stores this as consent, so calling
   * it speculatively would be recording an agreement the user never gave.
   * Returns the server's own `consent_at` / `next_invite_at`; the client must
   * never compute the cooldown itself.
   */
  recordWaitlist: (
    status: 'joined' | 'declined' | 'withdrawn',
    channel: 'chat' | 'settings' | 'profile' | 'onboarding' = 'chat',
  ) =>
    call<{
      ok: boolean;
      waitlist: { status: string; consent_at: string | null; next_invite_at: string | null };
    }>('/waitlist', { method: 'POST', body: JSON.stringify({ status, channel }) }),

  sendFeedback: (rating: number, conversationId: string | null, comment?: string) =>
    call<{ received: boolean }>('/feedback', {
      method: 'POST',
      body: JSON.stringify({ rating, conversation_id: conversationId ?? undefined, comment }),
    }),
};
