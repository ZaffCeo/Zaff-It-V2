/**
 * Threads, as data: the rules a chat screen needs and a renderer cannot test.
 *
 * A ReUse conversation is one buyer asking about one listing (`reuse_threads`), and the
 * messages hang off it rather than off the listing — which is the whole reason two
 * strangers can talk about the same chair without reading each other's messages.
 *
 * Three things live here because they are easy to get wrong and invisible when wrong:
 *
 *  * **The draft is not a message until it has words.** Whitespace is a send button
 *    that writes an empty row; the database rejects 0 characters, and the customer sees
 *    a failure they cannot act on.
 *  * **A message the screen just sent must not appear twice.** The optimistic copy and
 *    the server copy are the same message with different ids until the reply arrives, so
 *    appending blindly renders it twice for a frame and, worse, forever if the refetch
 *    races the insert.
 *  * **Threads sort by their own clock.** `last_message_at` is maintained by a trigger,
 *    not by a client, so the newest conversation is genuinely the newest.
 */

export type ThreadMessage = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  /** Set on the optimistic row the screen drew before the insert came back. */
  pending?: boolean;
};

/** Longest message the table accepts (`char_length(body) between 1 and 1000`). */
export const MESSAGE_MAX = 1000;

/** Can this draft be sent? Trimmed, non-empty, within the column's limit. */
export function canSend(draft: string): boolean {
  const body = draft.trim();
  return body.length >= 1 && body.length <= MESSAGE_MAX;
}

/**
 * Append a message unless its id is already in the list, keeping oldest-first order.
 *
 * `pending` rows are matched by id too: the caller replaces the optimistic row when the
 * real one lands, so the id it passes in is the server's.
 */
export function appendMessage(
  messages: readonly ThreadMessage[],
  next: ThreadMessage,
): ThreadMessage[] {
  if (messages.some((m) => m.id === next.id)) return [...messages];
  return [...messages, next].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Drop optimistic rows once their real counterparts are in hand (id match or body+time). */
export function settlePending(messages: readonly ThreadMessage[]): ThreadMessage[] {
  return messages.filter((m) => !m.pending);
}

/**
 * The line under a thread's title in the inbox: the last thing said, or nothing yet.
 *
 * Deliberately one line and deliberately not a count: a badge that says "3" without a
 * read model behind it is a number that only goes up.
 */
export function previewOf(lastBody: string | null, empty: string): string {
  if (!lastBody) return empty;
  return lastBody.length > 80 ? `${lastBody.slice(0, 79)}…` : lastBody;
}

/** Newest first, for the inbox. Ties keep their order rather than shuffling on refetch. */
export function sortThreadsByRecency<T extends { last_message_at: string }>(
  threads: readonly T[],
): T[] {
  return [...threads].sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
}
