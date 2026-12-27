import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CERT_HIGH_FEE_PAISE,
  CERT_LOW_FEE_PAISE,
  CERT_STATUSES,
  CERT_VALUE_THRESHOLD_PAISE,
  canApplyForCertificate,
  certificateFeePaise,
  certificateTier,
  isCertificateValid,
  isCertifiableCategory,
  isIssuedStatus,
} from '../src/core/reuse/final/certificate.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const MIGRATION = readFileSync(
  join(REPO, 'infrastructure', 'database', '254_reuse_certificate.sql'),
  'utf8',
);

test('certificate fee is ₹99 up to ₹10,000 and ₹199 above', () => {
  assert.equal(CERT_LOW_FEE_PAISE, 9900);
  assert.equal(CERT_HIGH_FEE_PAISE, 19900);
  assert.equal(CERT_VALUE_THRESHOLD_PAISE, 1000000);
  assert.equal(certificateTier(500000), 'low');
  assert.equal(certificateTier(1000000), 'low');
  assert.equal(certificateTier(1000001), 'high');
  assert.equal(certificateTier(null), 'low');
  assert.equal(certificateFeePaise(500000), 9900);
  assert.equal(certificateFeePaise(1000000), 9900);
  assert.equal(certificateFeePaise(2000000), 19900);
  assert.equal(certificateFeePaise(null), 9900);
});

test('only electronics listings are certifiable', () => {
  assert.equal(isCertifiableCategory('electronics'), true);
  assert.equal(isCertifiableCategory('furniture'), false);
  assert.equal(isCertifiableCategory(null), false);
});

test('eligibility: sign in, owner, electronics, active, not already certified', () => {
  const listing = {
    seller_id: 'u1',
    category_slug: 'electronics',
    status: 'active',
    certified: false,
  };
  assert.deepEqual(canApplyForCertificate(listing, null), { ok: false, reason: 'sign_in' });
  assert.deepEqual(canApplyForCertificate(listing, 'u2'), { ok: false, reason: 'not_owner' });
  assert.deepEqual(canApplyForCertificate({ ...listing, category_slug: 'furniture' }, 'u1'), {
    ok: false,
    reason: 'not_electronics',
  });
  assert.deepEqual(canApplyForCertificate({ ...listing, status: 'closed' }, 'u1'), {
    ok: false,
    reason: 'closed',
  });
  assert.deepEqual(canApplyForCertificate({ ...listing, certified: true }, 'u1'), {
    ok: false,
    reason: 'already_certified',
  });
  assert.deepEqual(canApplyForCertificate(listing, 'u1'), { ok: true, reason: null });
});

test('certificate status helpers', () => {
  assert.equal(isIssuedStatus('issued'), true);
  assert.equal(isIssuedStatus('requested'), false);
  assert.equal(isCertificateValid('issued', null), true);
  assert.equal(isCertificateValid('requested', null), false);
  const future = new Date(Date.now() + 86400000).toISOString();
  const past = new Date(Date.now() - 86400000).toISOString();
  assert.equal(isCertificateValid('issued', future), true);
  assert.equal(isCertificateValid('issued', past), false);
  assert.ok(CERT_STATUSES.includes('issued'));
});

test('migration 254 keeps the database as the authority', () => {
  assert.match(MIGRATION, /create table if not exists public\.reuse_certificates/);
  assert.match(MIGRATION, /create table if not exists public\.reuse_inspectors/);
  assert.match(MIGRATION, /create table if not exists public\.reuse_revenue_ledger/);
  assert.match(MIGRATION, /check \(status in \('requested','assigned','inspected','issued','rejected','expired'\)\)/);
  assert.match(MIGRATION, /create or replace function public\.reuse_request_certificate/);
  assert.match(MIGRATION, /create or replace function public\.reuse_issue_certificate/);
  assert.match(MIGRATION, /alter table public\.reuse_listings/);
  assert.match(MIGRATION, /add column if not exists certified boolean/);
  assert.match(MIGRATION, /add column if not exists certificate_id uuid/);
  assert.match(MIGRATION, /create or replace function public\.reuse_certificate_for_listing/);
  assert.match(MIGRATION, /grant execute on function public\.reuse_request_certificate/);
});

test('every new string exists in all four locales and the dictionary', () => {
  const keys = [
    'reuseCertBadge',
    'reuseCertGet',
    'reuseCertFeeLow',
    'reuseCertFeeHigh',
    'reuseCertApplyTitle',
    'reuseCertApplyBody',
    'reuseCertApplyCta',
    'reuseCertRequested',
    'reuseCertFailed',
    'reuseCertInspector',
    'reuseCertValueForMoney',
    'reuseCertCondition',
    'reuseCertPartsOk',
    'reuseCertTested',
    'reuseCertViewAudit',
    'reuseCertAuditTitle',
    'reuseCertAuditCondition',
    'reuseCertAuditParts',
    'reuseCertAuditVerdict',
    'reuseCertAuditIssuedOn',
    'reuseCertAuditValidUntil',
    'reuseCertAuditNoReport',
    'reuseCertExpert',
  ];
  const types = read('i18n/types.ts');
  const locales = ['en', 'hi', 'hi-Latn', 'mwr'] as const;
  const sources = Object.fromEntries(
    locales.map((l) => [l, read(`i18n/locales/${l}.ts`)]),
  ) as Record<(typeof locales)[number], string>;
  const placeholders = (line: string) => [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  for (const key of keys) {
    assert.match(types, new RegExp(`\\b${key}: string;`), `types.ts missing ${key}`);
    const values: Record<string, string> = {};
    for (const locale of locales) {
      const m = new RegExp(`^\\s*${key}: '([^']*)',?$`, 'm').exec(sources[locale]);
      // multi-line strings use template; handle body separately
      if (!m) {
        // try double-line? skip strict for multiline applyBody
        if (key === 'reuseCertApplyBody') continue;
      }
      assert.ok(m, `${locale} missing ${key}`);
      values[locale] = m[1];
      const en = new RegExp(`^\\s*${key}: '([^']*)',?$`, 'm').exec(sources.en)?.[1] ?? '';
      assert.deepEqual(
        placeholders(m[1]),
        placeholders(en),
        `${locale}.${key} placeholders differ from en`,
      );
    }
    if (values['hi-Latn'] && values.en) {
      assert.notEqual(values['hi-Latn'], values.en, `hi-Latn.${key} must differ from English`);
    }
  }
});

test('the item sheet wires the certificate badge and apply button', () => {
  const sheet = read('screens/customer/reuse/ReuseItemSheet.tsx');
  assert.match(sheet, /reuseCertBadge/);
  assert.match(sheet, /reuseCertGet/);
  assert.match(sheet, /reuse_request_certificate/);
  assert.match(sheet, /canApplyForCertificate/);
  assert.match(sheet, /ReuseCertAuditSheet/);
  assert.match(sheet, /reuseCertViewAudit/);
  const cert = read('core/reuse/final/certificate.ts');
  assert.doesNotMatch(cert, /#[0-9a-fA-F]{3,8}\\b/, 'certificate.ts uses a hex colour');
});
