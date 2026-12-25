#!/usr/bin/env node
/**
 * Rider tools on Zaffy — read-only, own rows only, and not visible to other roles.
 *
 * The rider surface has real writes (accept/decline, pickup, handover OTP, COD
 * deposit) and every one of them is a Level 3-shaped action: it moves a task or
 * cash. So Zaffy gets two L1 reads and nothing else. These tests lock that, and
 * lock the role scoping that keeps a merchant from seeing rider tools and a
 * rider from seeing merchant tools.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SHARED = join(ROOT, 'supabase/functions/_shared');
const FN = join(ROOT, 'supabase/functions/zaffy-ai-assistant/index.ts');

const { levelOf, isWriteTool, checkToolPermission } = await import(join(SHARED, 'permissions.ts'));
const src = readFileSync(FN, 'utf8');

const riderNames = ['get_my_delivery_tasks', 'get_my_rider_earnings'];

function riderRegion() {
  const start = src.indexOf('const riderTools');
  const end = src.indexOf('export const ALL_TOOLS');
  assert.ok(start !== -1 && end > start, 'riderTools region must exist');
  return src.slice(start, end);
}

test('rider tools are registered, read-only, and scoped to the rider actor', () => {
  const region = riderRegion();
  for (const name of riderNames) {
    assert.ok(region.includes(`name: '${name}'`), `${name} must be registered`);
  }
  const actors = [...region.matchAll(/actor:\s*'([a-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(actors, ['rider', 'rider']);
  const writes = [...region.matchAll(/write:\s*(true|false)/g)].map((m) => m[1]);
  assert.deepEqual(writes, ['false', 'false'], 'rider tools must never write');
});

test('rider tools are Level 1 and never write-tier in the permission gate', () => {
  for (const name of riderNames) {
    const d = checkToolPermission(name);
    assert.equal(d.allowed, true, `${name} must be allowed`);
    assert.equal(d.level, 1, `${name} must be read-only`);
    assert.equal(levelOf(name), 1);
    assert.equal(isWriteTool(name), false, `${name} must not be a write tool`);
  }
});

test('rider tools are in ALL_TOOLS and the docs gate sees them', () => {
  assert.match(
    src,
    /export const ALL_TOOLS = \[\.\.\.customerTools, \.\.\.merchantTools, \.\.\.riderTools\]/,
  );
});

test('rider tools never reach another role and merchant tools never reach a rider', () => {
  const doc = src.slice(src.indexOf('function toolDocFor'), src.indexOf('Cart snapshot'));
  assert.match(doc, /role === 'merchant'\) return t\.actor !== 'rider'/);
  assert.match(doc, /role === 'rider'\) return t\.actor !== 'merchant'/);
  assert.match(doc, /accessMode === 'anon'\) return t\.actor === 'customer' && !t\.write/);
});

test('the task read filters on the caller rider_id explicitly, not by RLS alone', () => {
  const region = riderRegion();
  assert.match(region, /\.eq\('rider_id', ctx\.userId\)/);
  assert.match(region, /\.eq\('rider_id', ctx\.userId\)\s*\.maybeSingle\(\)/);
});

test('earnings come from the server RPC, never summed in the tool', () => {
  const region = riderRegion();
  assert.match(region, /rpc\('my_rider_earnings'\)/);
  assert.doesNotMatch(region, /reduce\(/);
});

test('rider mode tells the model that delivery writes are screen actions', () => {
  assert.match(src, /ctx\.actorRole === 'rider'/);
  assert.match(src, /Handover OTP and cash deposit are NOT tools/i);
});

test('the permission gate accepts the current edge function', async () => {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, [join(ROOT, 'scripts/check-permissions.mjs')], {
    encoding: 'utf8',
  });
  assert.match(out, /permissions OK/);
});
