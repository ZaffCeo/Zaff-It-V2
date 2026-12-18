/**
 * ReUse notifications: three things that are invisible when wrong.
 *
 *  1. **The kind exists in the database.** `notifications.kind` is a CHECK constraint, so a
 *     trigger writing `reuse_chat` against the old list fails *silently* (the trigger
 *     swallows its own errors by design). The migration has to widen the constraint in the
 *     same file that writes the row.
 *  2. **The actor is never notified.** A customer who sends a message must not receive a
 *     notification about their own message; that is the classic chat-notification bug and it
 *     is one `where` clause away.
 *  3. **The tap goes somewhere.** A notification centre that only marks rows read is a dead
 *     end — the whole point of the ReUse rows is that tapping one lands in the conversation.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(import.meta.dirname, '..', '..', '..');
const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const MIGRATION = readFileSync(
  join(REPO, 'infrastructure', 'database', '195_reuse_notifications.sql'),
  'utf8',
);

test('the three ReUse kinds are allowed by the constraint the triggers write into', () => {
  const constraint = MIGRATION.slice(MIGRATION.indexOf('add constraint notifications_kind_check'));
  for (const kind of ['reuse_chat', 'reuse_offer', 'reuse_deal']) {
    assert.ok(constraint.includes(`'${kind}'`), `${kind} missing from the CHECK`);
  }
  /* The five that existed must survive: a widened constraint that drops `order` breaks
   * every order notification already in production. */
  for (const kind of ['order', 'promo', 'system', 'zaffy', 'wallet']) {
    assert.ok(constraint.includes(`'${kind}'`), `${kind} was dropped`);
  }
});

test('a message notifies the other party and never the sender', () => {
  const body = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_notify_message'),
    MIGRATION.indexOf('create or replace function public.reuse_notify_offer'),
  );
  assert.match(
    body,
    /v_to := case when new\.sender_id = v_buyer then v_seller else v_buyer end/,
    'the recipient is the other side of the thread',
  );
  assert.match(body, /v_to = new\.sender_id/, 'and the sender is guarded against, twice');
  assert.match(body, /'reuse_chat'/);
  assert.match(body, /'thread_id', new\.thread_id/, 'the tap needs to know which thread');
  /* A reporting trigger must never break the thing it reports on. */
  assert.match(body, /exception[\s\S]*when others then[\s\S]*raise warning/);
});

test('an offer notifies the seller, with the amount on the row', () => {
  const body = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.reuse_notify_offer'),
  );
  assert.match(body, /'reuse_offer'/);
  assert.match(body, /'amount_paise', new\.amount_paise/);
  assert.match(body, /'listing_id', new\.listing_id/);
  assert.match(
    body,
    /v_seller = new\.buyer_id/,
    'a seller is not notified about their own listing',
  );
});

test('the triggers are wired, and not callable by a client', () => {
  assert.match(MIGRATION, /create trigger reuse_notify_message_on_insert/);
  assert.match(MIGRATION, /create trigger reuse_notify_offer_on_insert/);
  assert.match(
    MIGRATION,
    /revoke all on function public\.reuse_notify_message\(\) from public, anon, authenticated;/,
  );
  /* The rows carry no push timestamp: they wait for the dispatcher, which owns quiet
   * hours. A trigger that sets `push_dispatched_at` would claim a push it never sent. */
  assert.ok(
    !/push_dispatched_at\s*\)/.test(MIGRATION),
    'the trigger must not write push_dispatched_at',
  );
});

test('the home header has a bell, and it opens the centre', () => {
  const header = read('features/home/components/header/HomeHeaderTop.tsx');
  assert.match(header, /navigation\.navigate\('NotificationCenter'\)/);
  assert.match(header, /useUnreadNotifications\(\)/);
  assert.match(header, /t\.headerBellA11y/);
  /* The number is announced to a screen reader, not only drawn. */
  assert.match(header, /unread > 0 \? `\$\{t\.headerBellA11y\}, \$\{unread\}`/);
});

test('a ReUse row in the centre opens the conversation it came from', () => {
  const centre = read('screens/customer/account/NotificationCenterScreen.tsx');
  assert.match(centre, /if \(kind === 'reuse_chat'\) return 'chatbubbles-outline'/);
  assert.match(centre, /row\.kind === 'reuse_chat'/);
  assert.match(centre, /navigation\.navigate\('ReUseChat', \{/);
  assert.match(centre, /navigation\.navigate\('ReUse', \{ listingId/);
  /* An order row still only marks itself read: no invented destination. */
  assert.match(centre, /if \(!route\) return;/);
});
