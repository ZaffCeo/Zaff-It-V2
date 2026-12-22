/**
 * Which channel a push lands in, and whether it makes a sound.
 *
 * Two halves live apart on purpose: the server decides the channel
 * (`supabase/functions/_shared/pushChannels.ts`, from the row's `kind` and event),
 * the app creates the channels (`integrations/notifications/push.ts`, because
 * importance and sound are fixed at creation on Android and cannot be edited
 * later). Neither half is useful alone and neither fails loudly when they drift —
 * a push addressed to a channel the phone never created lands in the fallback
 * channel and buzzes at whatever importance that has. So the drift is what this
 * file tests.
 *
 *   1. **A promo is not as loud as a cancellation.** The bug: every push went to
 *      one HIGH channel with the default sound, so muting marketing muted money.
 *   2. **Arrival has its own channel.** The rider-at-the-gate push is reserved
 *      before its event exists, so the event has somewhere to land.
 *   3. **Silence is a decision, never a default.** An unclassified kind is routed
 *      audible, which is visible; a new marketing kind cannot silently inherit
 *      "quiet" and disappear.
 *   4. **Both sides name the same three channels.** Read out of the app's own
 *      source, because that is the half a refactor moves without noticing.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  ARRIVAL_EVENT,
  PUSH_CHANNEL_IDS,
  pushRouting,
} from '../../../supabase/functions/_shared/pushChannels.ts';

const pushSource = readFileSync('apps/mobile/src/integrations/notifications/push.ts', 'utf8');

test('the order, money and human kinds are audible', () => {
  for (const kind of ['order', 'wallet', 'system', 'reuse_chat', 'reuse_deal']) {
    assert.deepEqual(pushRouting(kind, null), { channelId: 'order_updates', sound: 'default' });
  }
});

test('marketing and browsing kinds are silent, not invisible', () => {
  for (const kind of ['promo', 'zaffy', 'reuse_offer']) {
    assert.deepEqual(pushRouting(kind, null), { channelId: 'quiet_updates', sound: null });
  }
});

test('arrival wins over its kind, because the event is the louder fact', () => {
  assert.deepEqual(pushRouting('order', { event: ARRIVAL_EVENT }), {
    channelId: 'rider_arrived',
    sound: 'default',
  });
  /* And it is the event that decides, not the payload's spelling of anything else. */
  assert.equal(pushRouting('promo', { event: 'rider_arrived' }).channelId, 'rider_arrived');
});

test('an unclassified kind is loud, so a forgotten kind is noticed', () => {
  assert.deepEqual(pushRouting('brand_new_kind', null), {
    channelId: 'order_updates',
    sound: 'default',
  });
  assert.deepEqual(pushRouting(null, undefined), {
    channelId: 'order_updates',
    sound: 'default',
  });
});

test('the app creates every channel the server can address', () => {
  for (const id of PUSH_CHANNEL_IDS) {
    assert.match(pushSource, new RegExp(`id: '${id}'`), `push.ts does not create channel ${id}`);
  }
});

test('the silent channel is created without a sound', () => {
  const quiet = pushSource.slice(pushSource.indexOf("id: 'quiet_updates'"));
  const entry = quiet.slice(0, quiet.indexOf('},'));
  assert.match(entry, /sound: null/);
});
