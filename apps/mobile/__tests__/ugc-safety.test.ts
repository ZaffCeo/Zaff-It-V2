/**
 * Static verification for Play Store UGC safety:
 *   - migration 255 declares `ugc_user_blocks` and `ugc_content_reports` with RLS & grants
 *   - Peer/listing/review/service views wire `UgcSafetyBar` / `useUserBlocksStore`
 *   - UGC creation modals display `UgcGuidelinesNote` before submission
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

test('migration 255 sets up ugc_user_blocks and ugc_content_reports with RLS', () => {
  const sql = read('infrastructure/database/265_ugc_user_blocks_and_reports.sql');
  assert.match(sql, /create table if not exists public\.ugc_user_blocks/);
  assert.match(sql, /create table if not exists public\.ugc_content_reports/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.ugc_user_blocks from anon, authenticated/);
});

test('all UGC viewing surfaces include reporting and blocking controls', () => {
  for (const rel of [
    'apps/mobile/src/screens/customer/reuse/ReuseChatThreadScreen.tsx',
    'apps/mobile/src/screens/customer/reuse/ReuseSellerSheet.tsx',
    'apps/mobile/src/screens/customer/reuse/ReuseItemSheet.tsx',
    'apps/mobile/src/screens/customer/property/PropertyItemSheet.tsx',
    'apps/mobile/src/features/catalog/pdp/PdpReviews.tsx',
    'apps/mobile/src/screens/customer/services/ServicesScreen.tsx',
    'apps/mobile/src/screens/customer/services/ServiceJobsScreen.tsx',
  ]) {
    const src = read(rel);
    assert.match(src, /UgcSafetyBar/, `${rel} must render UgcSafetyBar`);
  }
  for (const rel of [
    'apps/mobile/src/screens/customer/reuse/ReUseScreen.tsx',
    'apps/mobile/src/screens/customer/reuse/ReuseChatsPane.tsx',
    'apps/mobile/src/features/home/components/ReuseEntry.tsx',
    'apps/mobile/src/screens/customer/property/PropertyScreen.tsx',
  ]) {
    const src = read(rel);
    assert.match(src, /useUserBlocksStore/, `${rel} must filter out blocked users`);
  }
});

test('UGC composers render community guidelines note before publish', () => {
  for (const rel of [
    'apps/mobile/src/screens/customer/reuse/ReuseComposer.tsx',
    'apps/mobile/src/screens/customer/property/PropertyComposeSheet.tsx',
    'apps/mobile/src/screens/customer/services/PostJobModal.tsx',
    'apps/mobile/src/screens/customer/reuse/ReuseReviewStrip.tsx',
  ]) {
    const src = read(rel);
    assert.match(src, /UgcGuidelinesNote/, `${rel} must render UgcGuidelinesNote`);
  }
});
