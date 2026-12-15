/**
 * Two apps, two Expo projects: a batch may never mix them.
 *
 * Expo's push API belongs to a project. A request that carries a token from
 * another project is rejected as a batch, so the whole batch — valid tokens
 * included — fails. `notify-sweep` therefore groups by
 * `device_tokens.expo_project_id` before it calls `sendExpoBatch`, and this
 * test pins the rule the grouping is built on.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { batchesByProject } from '../../../supabase/functions/_shared/pushBatches.ts';

const CUSTOMER = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const RIDER = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';

const task = (id: string, project_id: string | null = null) => ({ id, project_id });

test('no batch ever mixes two projects', () => {
  const tasks = [task('a', CUSTOMER), task('b', RIDER), task('c', CUSTOMER), task('d', RIDER)];
  const batches = batchesByProject(tasks, CUSTOMER, 100);
  assert.equal(batches.length, 2);
  assert.deepEqual(
    batches.map((b) => b.projectId),
    [CUSTOMER, RIDER],
  );
  for (const batch of batches) {
    const projects = new Set(batch.tasks.map((t) => t.project_id));
    assert.equal(projects.size, 1, 'a batch carried two projects');
  }
});

test('legacy rows without a project fall back to the sweep default', () => {
  const batches = batchesByProject([task('a'), task('b', CUSTOMER)], CUSTOMER, 100);
  assert.equal(batches.length, 1);
  assert.equal(batches[0]!.projectId, CUSTOMER);
  assert.deepEqual(
    batches[0]!.tasks.map((t) => t.id),
    ['a', 'b'],
  );
});

test('an empty project id is treated as unknown, not as a project', () => {
  const batches = batchesByProject([task('a', ''), task('b', RIDER)], CUSTOMER, 100);
  assert.deepEqual(batches.map((b) => b.projectId).sort(), [CUSTOMER, RIDER].sort());
});

test('a single project still splits at the Expo batch size', () => {
  const tasks = Array.from({ length: 250 }, (_, i) => task(`t${i}`, RIDER));
  const batches = batchesByProject(tasks, CUSTOMER, 100);
  assert.deepEqual(
    batches.map((b) => b.tasks.length),
    [100, 100, 50],
  );
});

test('order inside a project is preserved — the lease bookkeeping depends on it', () => {
  const tasks = [task('a'), task('b'), task('c'), task('d')];
  const flat = batchesByProject(tasks, CUSTOMER, 100).flatMap((b) => b.tasks.map((t) => t.id));
  assert.deepEqual(flat, ['a', 'b', 'c', 'd']);
});

test('nothing to send means no batches and no empty request', () => {
  assert.deepEqual(batchesByProject([], CUSTOMER, 100), []);
});

test('a nonsense batch size cannot produce an empty batch', () => {
  const batches = batchesByProject([task('a'), task('b')], CUSTOMER, 0);
  assert.deepEqual(
    batches.map((b) => b.tasks.length),
    [1, 1],
  );
});
