/**
 * Which Android channel a push lands in — and therefore whether it makes a sound.
 *
 * ## The bug this replaces
 *
 * `notify-sweep` sent every notification with `channelId: 'orders'` and
 * `sound: 'default'`, and the app created exactly one channel: `orders`, at HIGH
 * importance. So a ₹40 promo, a Zaffy tip and "your order was cancelled" all
 * arrived with the same loud buzz. A customer who mutes that once has muted the
 * money news too — and a customer who does not mute it gets taught to ignore the
 * buzz, which is worse.
 *
 * Android decides sound at the *channel*, not per notification, and a channel's
 * importance and sound are immutable once created on a device. That is why the
 * split has to be by channel, and why it has to be decided here — on the server,
 * where the `kind` and the event are known — rather than guessed at render time.
 *
 * ## The rule
 *
 * A push is audible if the customer may have to *do* something about it: an
 * order moving, money moving, or a neighbour actually talking to them. It is
 * silent if it is something to browse later: promotions, Zaffy's nudges, a deal
 * offer waiting in the reuse feed.
 *
 * `rider_arrived` gets its own channel because it is the one notification whose
 * whole value is that it is heard — the rider is at the gate *now*. It is
 * reserved here (and created by the app) even before the delivery event that
 * raises it exists, so that event has somewhere to land on the day it ships.
 *
 * An unrecognised `kind` is routed audible on purpose: the constraint in 195
 * allows eight kinds, so anything else is a new kind somebody forgot to classify,
 * and failing loud is the mistake we can see. Marketing can never be the default.
 */

export type PushChannelId = 'rider_arrived' | 'order_updates' | 'quiet_updates';

export interface PushRouting {
  channelId: PushChannelId;
  /** `'default'` plays the system tone; `null` is an Expo silent arrival. */
  sound: 'default' | null;
}

/** The `data.event` value the future arrival notification will carry. */
export const ARRIVAL_EVENT = 'rider_arrived';

/** Kinds the customer may have to act on: order, money, a human talking. */
const AUDIBLE_KINDS = new Set(['order', 'wallet', 'system', 'reuse_chat', 'reuse_deal']);

/** Kinds to browse later. Deliberately quiet, still in the tray and in-app feed. */
const QUIET_KINDS = new Set(['promo', 'zaffy', 'reuse_offer']);

/**
 * Route one notification row.
 *
 * `data` is the row's jsonb payload as stored by the trigger that wrote it —
 * `190` writes `{ event, order_id, order_number, amount_paise, screen }`.
 */
export function pushRouting(
  kind: string | null | undefined,
  data?: { event?: unknown } | null,
): PushRouting {
  if (data?.event === ARRIVAL_EVENT) {
    return { channelId: 'rider_arrived', sound: 'default' };
  }
  if (kind && QUIET_KINDS.has(kind)) {
    return { channelId: 'quiet_updates', sound: null };
  }
  /* The known actionable kinds, and — by falling through — anything we have not
   * classified yet. Silence is a decision, so it must be made explicitly above. */
  if (kind && AUDIBLE_KINDS.has(kind)) {
    return { channelId: 'order_updates', sound: 'default' };
  }
  return { channelId: 'order_updates', sound: 'default' };
}

/** Every channel the app must create, so a server route can never be unlanded. */
export const PUSH_CHANNEL_IDS: readonly PushChannelId[] = [
  'rider_arrived',
  'order_updates',
  'quiet_updates',
];
