/**
 * ReUse reports + admin queue (migration 252).
 *
 * Before 252 a customer had no way to flag a ReUse listing and an admin had no
 * queue to read. These tests pin the three pieces:
 *
 *  1. The database owns the rules — table with RLS, one-per-reason, admin-only
 *     RPCs that check `is_admin()` inside the body (proved end to end on PGlite
 *     by `scripts/test-sql-reuse-reports.mjs`; the shape is pinned here).
 *  2. The item sheet files a report — fixed reason chips, never on your own
 *     listing, already-reported counts as success, every string translated.
 *  3. The admin queue lists open reports and resolves them with keep/remove.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(import.meta.dirname, '..', '..', '..');
const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const MIGRATION = readFileSync(
  join(REPO, 'infrastructure', 'database', '252_reuse_reports.sql'),
  'utf8',
);

test('the table is customer-write, reporter-private, and one complaint per reason', () => {
  assert.match(MIGRATION, /create table if not exists public\.reuse_reports/);
  assert.match(MIGRATION, /reason in \('sold', 'wrong_photo', 'no_answer', 'scam', 'other'\)/);
  assert.match(MIGRATION, /create unique index if not exists reuse_reports_one_per_reason/);
  assert.match(MIGRATION, /alter table public\.reuse_reports enable row level security/);
  assert.match(MIGRATION, /reporter_id = \(select auth\.uid\(\)\)/);
  assert.match(MIGRATION, /l\.seller_id <> \(select auth\.uid\(\)\)/, 'never your own listing');
  assert.match(MIGRATION, /revoke all on public\.reuse_reports from anon, authenticated/);
  assert.match(MIGRATION, /grant select, insert on public\.reuse_reports to authenticated/);
});

test('both admin RPCs are definer, admin-gated, and not callable by anon', () => {
  const list = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.admin_list_reuse_reports'),
    MIGRATION.indexOf('create or replace function public.admin_resolve_reuse_report'),
  );
  assert.match(list, /security definer/);
  assert.match(list, /set search_path = public, pg_temp/);
  assert.match(list, /if not public\.is_admin\(\) then/);
  assert.match(list, /p_status not in \('open', 'closed', 'all'\)/);
  assert.match(
    list,
    /revoke all on function public\.admin_list_reuse_reports\(text\) from public, anon, authenticated/,
  );
  assert.match(
    list,
    /grant execute on function public\.admin_list_reuse_reports\(text\) to authenticated/,
  );

  const resolve = MIGRATION.slice(
    MIGRATION.indexOf('create or replace function public.admin_resolve_reuse_report'),
  );
  assert.match(resolve, /security definer/);
  assert.match(resolve, /if not public\.is_admin\(\) then/);
  assert.match(resolve, /p_decision not in \('keep', 'remove'\)/);
  assert.match(resolve, /set status = 'closed', resolved_at = now\(\)/);
  assert.match(resolve, /set status = 'closed', updated_at = now\(\)/, 'remove closes the listing');
  assert.match(resolve, /'removed', p_decision = 'remove'/);
  assert.doesNotMatch(resolve, /grant execute[\s\S]*to anon/);
});

test('the item sheet files a report and speaks through i18n, not literals', () => {
  const sheet = read('screens/customer/reuse/ReuseItemSheet.tsx');
  assert.match(sheet, /supabase\.from\('reuse_reports'\)\.insert\(/);
  assert.match(sheet, /listing_id: listing\.id,\s+reporter_id: userId,\s+reason,/);
  assert.match(sheet, /listing\.seller_id !== userId/, 'a seller cannot report their own listing');
  assert.match(sheet, /error\.code === '23505'/, 'already reported is a success');
  for (const key of [
    'reuseReportListing',
    'reuseReportSold',
    'reuseReportWrongPhoto',
    'reuseReportNoAnswer',
    'reuseReportScam',
    'reuseReportSent',
    'reuseReportFailed',
  ]) {
    assert.match(sheet, new RegExp(`t\\.${key}\\b`), `${key} must be translated`);
  }
});

test('the admin queue lists open reports and resolves with keep/remove', () => {
  const queue = read('features/admin/components/ReuseReportsQueue.tsx');
  assert.match(queue, /rpc\('admin_list_reuse_reports', \{\s+p_status: 'open',/);
  assert.match(
    queue,
    /rpc\('admin_resolve_reuse_report', \{\s+p_report_id: row\.id,\s+p_decision: decision,/,
  );
  assert.match(queue, /decision === 'remove' \? t\.reuseReportsRemoved : t\.reuseReportsKept/);
  for (const key of [
    'reuseReportsEmpty',
    'reuseReportsFailed',
    'reuseReportsKeep',
    'reuseReportsRemove',
    'reuseReportsKept',
    'reuseReportsRemoved',
    'reuseReportsActionFailed',
    'reuseReportSold',
    'reuseReportWrongPhoto',
    'reuseReportNoAnswer',
    'reuseReportScam',
  ]) {
    assert.match(queue, new RegExp(`t\\.${key}\\b`), `${key} must be translated`);
  }
  assert.doesNotMatch(queue, /#[0-9a-fA-F]{3,8}\b/, 'no raw hex — use tokens');
});

test('the approvals screen has a reports segment that renders the queue', () => {
  const screen = read('screens/admin/AdminApprovalsScreen.tsx');
  assert.match(screen, /<ReuseReportsQueue refreshToken=\{reportsRefresh\} onToast=\{flash\} \/>/);
  assert.match(screen, /setQueueMode\('reports'\)/);
  assert.match(screen, /t\.apvReuseReportsQueueA11y/);
  assert.match(screen, /t\.apvReuseReportsQueue\b/);
});
