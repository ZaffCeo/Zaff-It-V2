#!/usr/bin/env node
/**
 * Cloudflare read-only inspector. Answers "what is this account actually doing?"
 * without opening the dashboard.
 *
 * ## The problem this exists for
 *
 * Cloudflare's dashboard and the sandbox's network allowlist do not overlap:
 * `api.cloudflare.com` returns 000 here. So an agent working in this repo cannot
 * see the account at all, and every Cloudflare diagnosis so far has been
 * inference — "511 builds, so probably this" — rather than a measurement. Twice
 * that inference was wrong in a way that cost days.
 *
 * The fix is to move the HTTP call to a machine that CAN reach Cloudflare, and
 * keep the interpretation here. GitHub Actions is that machine, and it already
 * holds the token.
 *
 * ## Read-only, by construction
 *
 * Every request in this file is a GET. There is no branch that sends anything
 * else, and the workflow that runs it is `workflow_dispatch` only. Nothing here
 * can change a build, a trigger, a secret or a version. If a write is ever
 * wanted, that is a separate script with its own review — not a flag on this one.
 *
 * ## What it does NOT print
 *
 * Environment variable values, tokens, and the contents of any binding. The
 * account's secrets are not this script's business; it reports counts and
 * booleans for those.
 *
 * Usage (inside a runner that has network + a token):
 *   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/cf-inspect.mjs
 */

import { writeFileSync } from 'node:fs';

const TOKEN = process.env.CLOUDFLARE_API_TOKEN ?? '';
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
const OUT = process.env.CF_INSPECT_OUT ?? '';
const API = 'https://api.cloudflare.com/client/v4';

const findings = [];
const failures = [];

function note(section, message) {
  findings.push({ section, message });
}

/** GET with the token in a header, never in the URL (URLs land in logs). */
async function get(path) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    // A transport failure is data too — and one unreadable endpoint must not
    // take the rest of the report with it. This is also what a network
    // allowlist looks like from the inside, which is the whole reason the
    // script runs on a runner instead of in the sandbox.
    failures.push({
      path,
      status: 'network',
      error: `${error?.cause?.code ?? 'fetch failed'} — ${error?.message ?? String(error)}`,
    });
    return null;
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    const err = (body.errors ?? []).map((e) => `${e.code}: ${e.message}`).join('; ');
    failures.push({ path, status: res.status, error: err || 'no error body' });
    return null;
  }
  return body.result;
}

function section(title) {
  process.stdout.write(`\n${'='.repeat(64)}\n${title}\n${'='.repeat(64)}\n`);
}

async function main() {
  if (!TOKEN) {
    process.stderr.write('✖ CLOUDFLARE_API_TOKEN is not set.\n');
    process.exit(1);
  }
  if (!ACCOUNT) {
    process.stderr.write('✖ CLOUDFLARE_ACCOUNT_ID is not set.\n');
    process.exit(1);
  }

  // ── 1. Workers, and the tag the Builds API needs ────────────────────────────
  // The Builds endpoints identify a Worker by `tag`, an immutable id — not by
  // name. Asking for scripts first is not optional paperwork.
  section('1. Workers on this account');
  const scripts = await get(`/accounts/${ACCOUNT}/workers/scripts`);
  const targets = [];
  if (scripts) {
    for (const s of scripts) {
      process.stdout.write(`  ${s.id}\n    tag: ${s.tag}\n    modified: ${s.modified_on}\n`);
      targets.push({ name: s.id, tag: s.tag });
    }
    note('workers', `${scripts.length} Worker script(s) visible to this token`);
  }

  // ── 2. Build triggers: the settings that decide WHEN a build runs ───────────
  section('2. Build triggers (branch control, commands, watch paths)');
  for (const w of targets) {
    const trigger = await get(`/accounts/${ACCOUNT}/builds/workers/${w.tag}/triggers`);
    if (!trigger) continue;
    const t = Array.isArray(trigger) ? trigger[0] : trigger;
    const meta = t?.build_trigger_metadata ?? t ?? {};
    process.stdout.write(`\n  ${w.name}\n`);
    process.stdout.write(`    production branch : ${meta.branch ?? '(unset)'}\n`);
    process.stdout.write(`    build command     : ${meta.build_command ?? '(empty)'}\n`);
    process.stdout.write(`    deploy command    : ${meta.deploy_command ?? '(empty)'}\n`);
    process.stdout.write(`    root directory    : ${meta.root_directory || '/'}\n`);
    const inc = t?.branch_includes ?? [];
    const exc = t?.branch_excludes ?? [];
    process.stdout.write(`    branch includes   : ${inc.length ? inc.join(', ') : '(all)'}\n`);
    process.stdout.write(`    branch excludes   : ${exc.length ? exc.join(', ') : '(none)'}\n`);
    const pinc = t?.path_includes ?? [];
    const pexc = t?.path_excludes ?? [];
    process.stdout.write(`    path includes     : ${pinc.length ? pinc.join(', ') : '(all)'}\n`);
    process.stdout.write(`    path excludes     : ${pexc.length ? pexc.join(', ') : '(none)'}\n`);
    process.stdout.write(`    build caching     : ${t?.build_caching_enabled ? 'on' : 'off'}\n`);

    // The two settings that decide whether quota is burned at all. Reported as
    // plain answers rather than raw JSON, because these were guessed wrong twice.
    const deployCmd = String(meta.deploy_command ?? '');
    if (deployCmd.includes('preview')) {
      note(
        'trigger',
        `${w.name}: deploy command contains "preview" — production will not update. Should be \`npx wrangler deploy\`.`,
      );
    }
    if (exc.length === 0 && inc.length === 0) {
      note(
        'trigger',
        `${w.name}: no watch paths — every pushed file starts a build, including .md files.`,
      );
    }
    if (inc.length > 0 && inc.some((p) => p.includes('*'))) {
      note('trigger', `${w.name}: watch paths present (${inc.join(', ')})`);
    }
  }

  // ── 3. Recent builds, and the outcome distribution ──────────────────────────
  section('3. Recent builds — outcome, branch, commit');
  const rows = [];
  for (const w of targets) {
    const builds = await get(`/accounts/${ACCOUNT}/builds/workers/${w.tag}/builds?per_page=100`);
    if (!builds) continue;
    const list = Array.isArray(builds) ? builds : (builds.builds ?? []);
    for (const b of list) {
      rows.push({
        worker: w.name,
        uuid: b.build_uuid,
        outcome: b.build_outcome ?? b.status ?? '?',
        branch: b.build_trigger_metadata?.branch ?? '?',
        commit: b.build_trigger_metadata?.commit_hash?.slice(0, 7) ?? '?',
        created: b.created_on ?? b.build_trigger_metadata?.created_on ?? '',
        source: b.build_trigger_metadata?.build_trigger_source ?? '?',
      });
    }
  }
  rows.sort((a, b) => String(b.created).localeCompare(String(a.created)));
  for (const r of rows.slice(0, 40)) {
    process.stdout.write(
      `  ${String(r.created).slice(0, 16)}  ${r.outcome.padEnd(8)} ${r.branch.padEnd(24)} ${r.commit}  ${r.worker}\n`,
    );
  }
  if (rows.length) {
    const counts = rows.reduce((acc, r) => ((acc[r.outcome] = (acc[r.outcome] ?? 0) + 1), acc), {});
    process.stdout.write(
      `\n  totals over ${rows.length} returned builds: ${Object.entries(counts)
        .map(([k, v]) => `${k}=${v}`)
        .join('  ')}\n`,
    );
    const branches = [...new Set(rows.map((r) => r.branch))];
    process.stdout.write(`  branches seen: ${branches.join(', ')}\n`);
    note('builds', `${rows.length} builds returned; outcomes ${JSON.stringify(counts)}`);
  }

  // ── 4. The newest FAILED build's log — the thing that was never readable ────
  section('4. Logs of the most recent failed build');
  const failed = rows.find((r) => /fail/i.test(r.outcome));
  if (!failed) {
    process.stdout.write('  no failed build in the returned page\n');
  } else {
    process.stdout.write(`  build ${failed.uuid} (${failed.branch}, ${failed.commit})\n\n`);
    const log = await get(`/accounts/${ACCOUNT}/builds/builds/${failed.uuid}/logs`);
    if (log?.lines) {
      for (const line of log.lines) {
        const [ts, text] = Array.isArray(line) ? line : ['', String(line)];
        const when = typeof ts === 'number' ? new Date(ts * 1000).toISOString().slice(11, 19) : '';
        process.stdout.write(`  ${when}  ${text}\n`);
      }
      if (log.truncated) process.stdout.write('  (log truncated — more lines available)\n');
    }
  }

  // ── 5. Usage: the number the dashboard shows and the API may not ────────────
  section('5. Account usage (build minutes, if exposed to this token)');
  const usage = await get(`/accounts/${ACCOUNT}/billing/usage`);
  if (usage) {
    for (const [k, v] of Object.entries(usage)) {
      if (/build|worker/i.test(k)) process.stdout.write(`  ${k}: ${JSON.stringify(v)}\n`);
    }
  } else {
    process.stdout.write('  not readable with this token — read it in the dashboard:\n');
    process.stdout.write('  Manage Account → Billing → Billing & Usage\n');
  }

  // ── Report ─────────────────────────────────────────────────────────────────
  section('SUMMARY');
  if (findings.length === 0 && failures.length === 0) {
    process.stdout.write('  nothing read — the token may lack every scope this needs.\n');
  }
  for (const f of findings) process.stdout.write(`  [${f.section}] ${f.message}\n`);
  if (failures.length) {
    process.stdout.write('\n  unreadable (endpoint or scope):\n');
    for (const f of failures) {
      process.stdout.write(`    ${f.path}\n      ${f.status} ${f.error}\n`);
    }
    process.stdout.write(
      '\n  Reminder: the Builds API requires a USER-scoped token. An account-scoped\n' +
        '  token returns "Invalid token" on these endpoints, which looks like a bug\n' +
        '  and is not one.\n',
    );
  }

  if (OUT) {
    writeFileSync(
      OUT,
      [
        '# Cloudflare inspection',
        '',
        `Account: ${ACCOUNT}`,
        `Read at: ${new Date().toISOString()}`,
        '',
        '## Findings',
        '',
        ...findings.map((f) => `- **${f.section}** — ${f.message}`),
        '',
        '## Builds (newest first)',
        '',
        '| created | outcome | branch | commit | worker |',
        '|---|---|---|---|---|',
        ...rows
          .slice(0, 100)
          .map(
            (r) =>
              `| ${String(r.created).slice(0, 19)} | ${r.outcome} | ${r.branch} | ${r.commit} | ${r.worker} |`,
          ),
        '',
        failures.length ? '## Unreadable\n' : '',
        ...failures.map((f) => `- \`${f.path}\` → ${f.status} ${f.error}`),
        '',
      ].join('\n'),
    );
    process.stdout.write(`\n  wrote ${OUT}\n`);
  }
}

main().catch((error) => {
  process.stderr.write(`✖ ${error?.stack ?? String(error)}\n`);
  process.exit(1);
});
