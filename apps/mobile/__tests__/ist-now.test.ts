/**
 * `npm run now` — the same instant, in the time zone this repo writes deadlines in.
 *
 * Every clock rule in the database is IST: the 22:00–07:00 quiet window (190), the
 * 08:10 seller-settlement cron (031), the UTR window, "aaj" on a customer's screen.
 * The machine editing them usually runs in UTC, and a date that is off by a day is
 * the kind of mistake that reads as fine in review. These tests pin the two things
 * that actually differ:
 *
 *   1. **A UTC evening is already tomorrow in Makrana.** 20:00Z is 01:30 IST the
 *      next day — so "aaj 20 Dec" and a UTC `2026-12-19` are both true, and only
 *      one of them is what a customer means.
 *   2. **The weekday moves with it.** Sunday in UTC can be Saturday in IST; a
 *      cron described as "Sunday 00:30 IST" fires while UTC still says Saturday.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { istLine, istNow } from '../../../scripts/ist-now.mjs';

test('a UTC evening is already the next day in IST', () => {
  const t = istNow(new Date('2026-12-19T20:00:00Z'));
  assert.equal(t.istDate, '2026-12-20');
  assert.equal(t.istTime, '01:30:00');
  assert.equal(t.weekday, 'Sunday');
  assert.equal(t.utc, '2026-12-19T20:00:00.000Z');
});

test('midnight IST is 18:30Z on the previous day', () => {
  const t = istNow(new Date('2026-12-19T18:30:00Z'));
  assert.equal(t.istDate, '2026-12-20');
  assert.equal(t.istTime, '00:00:00');
  assert.equal(t.offset, '+05:30');
});

test('the quiet window boundary reads the same in both columns', () => {
  /* 22:00 IST = 16:30Z — the hour 190 stops pushing, checked without arithmetic. */
  const t = istNow(new Date('2026-12-20T16:30:00Z'));
  assert.equal(t.istTime, '22:00:00');
  assert.equal(t.weekday, 'Sunday');
});

test('the one-line form carries both clocks', () => {
  const line = istLine(new Date('2026-12-20T04:43:00Z'));
  assert.equal(line, '2026-12-20 10:13:00 IST · Sunday · 04:43:00Z');
});
