/**
 * The return-reason list is a contract with the database, not a UI detail.
 *
 * `request_order_return` (infrastructure/database/052_refund_dup_guard.sql)
 * validates the reason with a literal NOT IN (...) list. Both sides have to
 * agree:
 *
 *   - a reason in the UI but not the function fails at submit with
 *     "Invalid return reason" — the customer picks an option and the app errors;
 *   - a reason in the function but not the UI is simply unreachable.
 *
 * The extraction of the orders screen (3fdb254) dropped 'not_as_described' and
 * 'late' from the UI while the server kept accepting them, and nothing caught
 * it because the two lists live in different languages. This test reads the SQL
 * and the TypeScript directly and compares them, so the next edit on either side
 * fails here instead of in production.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const SQL_PATH = join(repoRoot, 'infrastructure/database/052_refund_dup_guard.sql');
const HOOK_PATH = join(here, '..', 'src/features/customer/hooks/useOrderReturn.ts');

/** The reasons the database will accept, read out of the plpgsql guard. */
function serverReasons(): string[] {
  const sql = readFileSync(SQL_PATH, 'utf8');
  const guard = /v_reason\s+NOT\s+IN\s*\(([^)]*)\)/i.exec(sql);
  assert.ok(guard, 'could not find the v_reason NOT IN (...) guard in 052');
  return [...guard[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

/** The reasons the modal renders, read out of the extracted hook. */
function uiReasons(): string[] {
  const source = readFileSync(HOOK_PATH, 'utf8');
  const list = /export const RETURN_REASONS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(source);
  assert.ok(list, 'could not find RETURN_REASONS in useOrderReturn.ts');
  return [...list[1].matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
}

test('every UI return reason is accepted by the database', () => {
  const server = new Set(serverReasons());
  const missing = uiReasons().filter((id) => !server.has(id));
  assert.deepEqual(
    missing,
    [],
    `these reasons are offered in the UI but rejected by request_order_return: ${missing.join(', ')}`,
  );
});

test('every database return reason is offered in the UI', () => {
  const ui = new Set(uiReasons());
  const unreachable = serverReasons().filter((id) => !ui.has(id));
  assert.deepEqual(
    unreachable,
    [],
    `these reasons are accepted by the database but cannot be chosen: ${unreachable.join(', ')}`,
  );
});

test('the reason list has no duplicates', () => {
  const ids = uiReasons();
  assert.equal(new Set(ids).size, ids.length, 'RETURN_REASONS has a repeated id');
});

test('the reason list is not empty (a parse failure must not pass)', () => {
  // Guards the regexes above: if either file is renamed or reformatted, the
  // parsers return nothing and an empty-vs-empty comparison would look green.
  assert.ok(serverReasons().length >= 5, 'parsed too few reasons from the SQL');
  assert.ok(uiReasons().length >= 5, 'parsed too few reasons from the hook');
});
