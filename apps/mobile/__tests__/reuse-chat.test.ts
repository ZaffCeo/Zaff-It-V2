/**
 * ReUse chat: the rules that are invisible when they are wrong.
 *
 * The interesting failures in a chat screen are not layout — they are:
 *
 *  * a send button that writes an empty row (the column rejects 0 characters, and the
 *    customer sees a failure they cannot act on);
 *  * a message that renders twice because the optimistic copy and the server copy are
 *    both on screen;
 *  * a phone number that arrives at the table unmasked, which is the one thing the whole
 *    feature exists to prevent.
 *
 * The first two are pure functions in `core/reuse/threads.ts`; the third is a source
 * assertion on the screen, because masking has to happen on the way in — a test that only
 * checks `maskMessage` would pass while the screen inserted `draft` instead of its output.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  MESSAGE_MAX,
  appendMessage,
  canSend,
  previewOf,
  settlePending,
  sortThreadsByRecency,
  type ThreadMessage,
} from '../src/core/reuse/threads.ts';
import { maskMessage } from '../src/core/reuse/maskedChat.ts';

const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');

const msg = (id: string, created_at: string, body = 'hi'): ThreadMessage => ({
  id,
  sender_id: 'me',
  body,
  created_at,
});

test('a draft needs words before it can be sent', () => {
  assert.equal(canSend(''), false);
  assert.equal(canSend('   '), false, 'whitespace is not a message');
  assert.equal(canSend('hai?'), true);
  assert.equal(canSend('a'.repeat(MESSAGE_MAX)), true);
  assert.equal(canSend('a'.repeat(MESSAGE_MAX + 1)), false);
});

test('appending keeps one copy of each message, in time order', () => {
  const first = msg('1', '2026-12-17T10:00:00.000Z');
  const second = msg('2', '2026-12-17T10:01:00.000Z');

  const list = appendMessage(appendMessage([], second), first);
  assert.deepEqual(
    list.map((m) => m.id),
    ['1', '2'],
    'oldest first, whatever order they arrived in',
  );

  /* The same id again is not a second bubble. */
  const again = appendMessage(list, first);
  assert.equal(again.length, 2);
});

test('an optimistic message is replaced, not kept beside its twin', () => {
  const optimistic: ThreadMessage = {
    id: 'pending-1',
    sender_id: 'me',
    body: 'hai?',
    created_at: '2026-12-17T10:00:00.000Z',
    pending: true,
  };
  /* The screen swaps the pending id for the server id in place; `settlePending` is the
   * safety net for any row the swap missed. */
  const settled = settlePending([optimistic]);
  assert.equal(settled.length, 0);
});

test('the inbox preview is one short line, not a paragraph', () => {
  assert.equal(previewOf(null, 'Abhi koi sandesh nahi'), 'Abhi koi sandesh nahi');
  assert.equal(previewOf('cycle abhi hai?', 'x'), 'cycle abhi hai?');
  const long = 'a'.repeat(200);
  const preview = previewOf(long, 'x');
  assert.equal(preview.length, 80);
  assert.ok(preview.endsWith('…'));
});

test('threads sort by the clock the database keeps', () => {
  const sorted = sortThreadsByRecency([
    { id: 'old', last_message_at: '2026-12-17T09:00:00.000Z' },
    { id: 'new', last_message_at: '2026-12-17T11:00:00.000Z' },
    { id: 'mid', last_message_at: '2026-12-17T10:00:00.000Z' },
  ]);
  assert.deepEqual(
    sorted.map((t) => t.id),
    ['new', 'mid', 'old'],
  );
});

/* ── the parts a pure test cannot see ─────────────────────────────────────── */

test('the thread screen masks before it inserts, and never sends the draft', () => {
  const screen = read('screens/customer/reuse/ReuseChatThreadScreen.tsx');
  assert.match(screen, /const masked = maskMessage\(draft\.trim\(\)\)/);
  assert.match(screen, /body: masked\.body/);
  assert.match(screen, /masked_count: masked\.masked/);
  /* The raw draft must not reach the insert in any form. */
  assert.ok(
    !/body:\s*draft/.test(screen),
    'the unmasked draft was inserted — masking would be decoration',
  );
});

test('masking really does hide a number and a link in a chat sentence', () => {
  const result = maskMessage('call me 9876543210 or https://x.co/abc');
  assert.ok(!result.body.includes('9876543210'), 'the number survived masking');
  assert.ok(!result.body.includes('https://x.co/abc'), 'the link survived masking');
  assert.ok(result.masked >= 2);
});

test('the sheet offers the conversation, and chat lives below the offer chips', () => {
  const sheet = read('screens/customer/reuse/ReuseItemSheet.tsx');
  const chips = sheet.indexOf('{chips.length > 0 ? (');
  const chat = sheet.indexOf('accessibilityLabel={t.reuseChatStart}');
  assert.ok(chips > 0 && chat > 0, 'both are in the sheet');
  assert.ok(chat > chips, 'the numbers stay above the conversation');
});

test('the migration gives threads two parties and nobody else', () => {
  const sql = readFileSync(
    join(
      import.meta.dirname,
      '..',
      '..',
      '..',
      'infrastructure',
      'database',
      '194_reuse_threads.sql',
    ),
    'utf8',
  );
  assert.match(sql, /constraint reuse_thread_once unique \(listing_id, buyer_id\)/);
  assert.match(sql, /constraint reuse_thread_parties check \(buyer_id <> seller_id\)/);
  assert.match(sql, /using \(buyer_id = auth\.uid\(\) or seller_id = auth\.uid\(\)\)/);
  /* The seller cannot be invented by a client. */
  assert.match(sql, /l\.seller_id = reuse_threads\.seller_id/);
  /* A message is anchored to a thread or a deal, never to nothing. */
  assert.match(sql, /check \(deal_id is not null or thread_id is not null\)/);
});
