import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const SRC = 'apps/mobile/src';

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.tsx$/.test(entry)) out.push(path);
  }
  return out;
}

/**
 * Seven dark screens had drawn the "could not load" block by hand: the same six
 * styles, five different button styles, and four bodies in English only that no
 * locale file knew about. They share `ScreenErrorState` now, and this test is
 * what stops the eighth screen from starting over.
 */
test('every load-error branch renders ScreenErrorState, not its own block', () => {
  const offenders: string[] = [];
  for (const file of walk(SRC)) {
    const source = readFileSync(file, 'utf8');
    const marker = "loadState === 'error'";
    const at = source.indexOf(marker);
    if (at === -1) continue;
    const branch = source.slice(at, at + 400);
    if (!branch.includes('ScreenErrorState')) offenders.push(file);
  }
  assert.deepEqual(offenders, [], 'render <ScreenErrorState> instead of a hand-rolled error block');
});

test('every load-loading branch renders ScreenSkeleton, not its own grey boxes', () => {
  const offenders: string[] = [];
  for (const file of walk(SRC)) {
    const source = readFileSync(file, 'utf8');
    const marker = "loadState === 'loading'";
    const at = source.indexOf(marker);
    if (at === -1) continue;
    const branch = source.slice(at, at + 300);
    if (!branch.includes('ScreenSkeleton')) offenders.push(file);
  }
  assert.deepEqual(offenders, [], 'render <ScreenSkeleton> instead of flat grey views');
});

test('every full-screen empty branch renders ScreenEmptyState', () => {
  const offenders: string[] = [];
  for (const file of walk(SRC)) {
    const source = readFileSync(file, 'utf8');
    const at = source.indexOf("if (loadState === 'empty'");
    if (at === -1) continue;
    const branch = source.slice(at, at + 400);
    if (!branch.includes('ScreenEmptyState')) offenders.push(file);
  }
  assert.deepEqual(offenders, [], 'render <ScreenEmptyState> instead of a hand-rolled block');
});

test('an in-list empty renders InlineEmptyCard, not a second hand-rolled card', () => {
  const offenders: string[] = [];
  for (const file of walk(SRC)) {
    const source = readFileSync(file, 'utf8');
    const marker = "loadState === 'empty' ||";
    const at = source.indexOf(marker);
    if (at === -1) continue;
    // `if (...)` returns the full-screen state, which the test above owns.
    if (source.slice(Math.max(0, at - 6), at).includes('if (')) continue;
    if (!source.slice(at, at + 500).includes('InlineEmptyCard')) offenders.push(file);
  }
  assert.deepEqual(offenders, [], 'render <InlineEmptyCard> for empties inside a list');
});

test('the shared error state keeps its own styles, declared once', () => {
  const source = readFileSync(join(SRC, 'shared/ui/ScreenState.tsx'), 'utf8');
  for (const key of ['container', 'title', 'body', 'retry']) {
    assert.match(source, new RegExp(`\\b${key}: \\{`), `ScreenState must define the ${key} style`);
  }
});
