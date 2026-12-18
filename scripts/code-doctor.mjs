#!/usr/bin/env node
/**
 * The code doctor — a bot that reads every file and reports what is wrong with it.
 *
 * ## Why this exists
 *
 * The repo already has narrow gates: `structure:check` (where code may live),
 * `hex-ratchet` (colour literals), `i18n:check` (untranslated copy), `tsc` and
 * `eslint`. Each is excellent at its own question. None of them asks the questions
 * that produced the last two real bugs found by hand — a `setLoading(true)` screen
 * that awaited a request with no bound and could spin for ever, and a file that
 * still contained the `if (!isSupabaseConfigured(…))` shape this project banned.
 *
 * Those are *shapes*, not types, so the compiler cannot see them and the linter
 * has no rule for them. This script is where they get a rule: it walks every
 * `.ts`/`.tsx` under `apps/mobile/src`, applies one regex per known-bad shape,
 * and writes a report a human can act on.
 *
 * ## What it is not
 *
 * It is a report, not a gate. It exits 0 unless `--fail-on` is passed, because a
 * bot that blocks a build on a heuristic teaches people to disable the bot. The
 * point is that the findings are *enumerated and counted* — so a fix is provable
 * and a regression shows up as a number that went up.
 *
 * ## Usage
 *
 *   node scripts/code-doctor.mjs                  # report to docs/CODE_DOCTOR_REPORT.md
 *   node scripts/code-doctor.mjs --json           # machine-readable, to stdout
 *   node scripts/code-doctor.mjs --fail-on=error  # CI: exit 1 if any error-severity rule fires
 *   node scripts/code-doctor.mjs --top=20         # cap the rows printed per rule
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'apps', 'mobile', 'src');
const REPORT = path.join(ROOT, 'docs', 'CODE_DOCTOR_REPORT.md');

const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const JSON_OUT = args.includes('--json');
const FAIL_ON = flag('fail-on', null);
const TOP = Number(flag('top', '12'));

/* ------------------------------------------------------------------ walking */

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__snapshots__') continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(SRC).map((full) => ({
  full,
  rel: path.relative(SRC, full).split(path.sep).join('/'),
  text: fs.readFileSync(full, 'utf8'),
}));
for (const f of files) f.lines = f.text.split('\n');

const isTest = (rel) => /(__tests__|\.test\.|\.spec\.)/.test(rel);

/**
 * Is this line inside a comment?
 *
 * Every rule here is a regex on source, and the repo's house style is prose in
 * comments — often *about* the very shapes these rules look for ("a `catch {}`
 * that swallowed every failure"). Reporting a comment as a bug is how a bot gets
 * ignored, so every rule skips them.
 */
const isComment = (line) => /^\s*(\/\/|\*|\/\*)/.test(line);

/* ------------------------------------------------------------------- rules */

/**
 * Each rule is a shape, a severity, and the sentence that tells a human what to
 * do about it. `hit(file)` returns the lines to report; `scope` narrows the files
 * the rule reads so the report stays signal instead of noise.
 */
const RULES = [
  {
    id: 'unbounded-await',
    title: 'A loading state with no bound on the request',
    severity: 'warn',
    why:
      'The file shows a loading state and awaits a network call with no bound. If the ' +
      'host never answers, nothing resolves: a spinner that never stops, or a screen ' +
      'that quietly keeps showing yesterday’s data. This is the class of bug the ReUse ' +
      'hub shipped with. A hit is a question, not a verdict — some of these files render ' +
      'a fixture while they wait, which is a fine answer.',
    fix: 'Wrap the call in `withTimeout` from `core/api/withTimeout` and give the screen the third state it is missing.',
    scope: (rel) => !isTest(rel),
    hit(file) {
      const loads = /\bsetLoading\(\s*true\s*\)|\bsetRefreshing\(\s*true\s*\)/.test(file.text);
      if (!loads) return [];
      if (/Promise\.race|withTimeout|AbortController/.test(file.text)) return [];
      const rows = [];
      file.lines.forEach((line, i) => {
        if (/\bawait\s+(supabase|fetch\(|fetchProducts|loadFeed|load[A-Z])/.test(line)) {
          rows.push({ line: i + 1, snippet: line.trim() });
        }
      });
      return rows.slice(0, 3);
    },
  },
  {
    id: 'config-guard-inventory',
    title: 'Branches on `isSupabaseConfigured` (inventory)',
    severity: 'info',
    why:
      'An inventory, not a verdict. The repo uses this guard deliberately for guest ' +
      'browsing — an unconfigured build shows fixtures instead of an error — so it is ' +
      'counted rather than condemned. It is listed because the shape hides a real ' +
      'failure behind an empty screen whenever it is used to skip a *call* rather than ' +
      'to choose a *source*, and that is worth reading one file at a time.',
    fix: 'Leave guest-mode guards alone; delete the ones that skip a fetch the screen needs.',
    scope: (rel) => !isTest(rel),
    hit(file) {
      const rows = [];
      file.lines.forEach((line, i) => {
        if (/if\s*\(\s*!?\s*isSupabaseConfigured\(/.test(line))
          rows.push({ line: i + 1, snippet: line.trim() });
      });
      return rows;
    },
  },
  {
    id: 'empty-catch',
    title: 'A failure nobody sees',
    severity: 'warn',
    why: 'An empty catch turns an error into silence, and silence is indistinguishable from success.',
    fix: 'Log it through `core/logging`, or set a visible state on the screen.',
    scope: (rel) => !isTest(rel),
    hit(file) {
      const rows = [];
      file.lines.forEach((line, i) => {
        if (/catch\s*(\([^)]*\))?\s*\{\s*\}/.test(line))
          rows.push({ line: i + 1, snippet: line.trim() });
      });
      return rows;
    },
  },
  {
    id: 'console-in-app',
    title: 'A console call in shipped code',
    severity: 'warn',
    why: 'Console output is invisible to the crash report and to every screen; the app has a logger seam for this.',
    fix: 'Use `log.warn` / `log.error` from `core/logging`.',
    /* The logger's whole job is to be the one place that talks to the console. */
    scope: (rel) => !isTest(rel) && !rel.startsWith('core/logging/'),
    hit(file) {
      const rows = [];
      file.lines.forEach((line, i) => {
        if (/console\.(log|warn|error|info|debug)\(/.test(line))
          rows.push({ line: i + 1, snippet: line.trim() });
      });
      return rows;
    },
  },
  {
    id: 'any-cast',
    title: 'An `any` that switches the compiler off',
    severity: 'info',
    why: 'One `as any` disables the only check that would have caught the next rename.',
    fix: 'Type the value, or keep the cast and add the reason in a comment.',
    scope: (rel) => !isTest(rel),
    hit(file) {
      const rows = [];
      file.lines.forEach((line, i) => {
        if (/\bas any\b|:\s*any\b/.test(line) && !/eslint-disable/.test(line)) {
          rows.push({ line: i + 1, snippet: line.trim() });
        }
      });
      return rows;
    },
  },
  {
    id: 'effect-without-cancel',
    title: 'An async effect with no cancellation',
    severity: 'info',
    why: 'A response that lands after the screen unmounted still calls setState — a leak, and in dev a warning.',
    fix: 'Keep a `cancelled` flag in the effect and check it before every setState.',
    scope: (rel) => !isTest(rel) && rel.endsWith('.tsx'),
    hit(file) {
      const rows = [];
      file.lines.forEach((line, i) => {
        if (!/useEffect\(/.test(line)) return;
        const window = file.lines.slice(i, i + 14).join('\n');
        if (/await\s/.test(window) && !/cancelled|isMounted|abort/i.test(window)) {
          rows.push({ line: i + 1, snippet: line.trim() });
        }
      });
      return rows;
    },
  },
  {
    id: 'pressable-unlabelled',
    title: 'An icon-only control a screen reader cannot name',
    severity: 'warn',
    why:
      'A control announced by its own text needs no label — the reader says the text. ' +
      'What is left is the gap: an icon-only button, or a sheet scrim, which a screen ' +
      'reader user hears as "button" and cannot tell from any other, or cannot reach at all.',
    fix: 'Add `accessibilityLabel` (translated) and `accessibilityRole`; for a scrim, label it as the close control.',
    scope: (rel) => !isTest(rel) && rel.endsWith('.tsx'),
    hit(file) {
      const rows = [];
      for (let i = 0; i < file.lines.length; i += 1) {
        /* `<PressableScale>` is not a `<Pressable>`: the boundary keeps a wrapper's
         * own props out of this rule's judgement. */
        if (!/<Pressable[\s>]|<TouchableOpacity[\s>]/.test(file.lines[i])) continue;
        /*
         * The tag can span a dozen attributes, and every arrow function inside it
         * contains a `>`, so "stop at the first line with a >" cut the tag off at
         * `onPress={() =>` and reported 332 controls as unlabelled. The scan strips
         * `=>` first, tracks brace depth, and only ends when the tag's own bracket
         * closes.
         */
        let tag = '';
        let depth = 0;
        let tagEnd = i;
        for (let j = i; j < Math.min(file.lines.length, i + 24); j += 1) {
          const raw = file.lines[j];
          tag += `${raw}\n`;
          for (const ch of raw) {
            if (ch === '{') depth += 1;
            else if (ch === '}') depth = Math.max(0, depth - 1);
          }
          const withoutArrows = raw.split('=>').join('  ');
          if (depth === 0 && /(^|[^=])>/.test(withoutArrows)) {
            tagEnd = j;
            break;
          }
        }
        /*
         * Read the children too: a control holding a `<Text>` (or an interpolated
         * translated string) is announced by that text. Counting those as gaps is
         * how this rule first reported 332 non-problems.
         */
        let children = '';
        for (let j = tagEnd + 1; j < Math.min(file.lines.length, tagEnd + 16); j += 1) {
          children += `${file.lines[j]}\n`;
          if (/<\/Pressable>|<\/TouchableOpacity>/.test(file.lines[j])) break;
        }
        const hasOwnText = /<Text[\s>]|\{t\.[A-Za-z]/.test(children);
        /* A spread (`{...rest}`) may carry the label from the caller; a grep cannot
         * prove it either way, so it is not reported as a gap. */
        const named =
          hasOwnText ||
          /\.\.\./.test(tag) ||
          /accessibilityLabel=|aria-label=|accessibilityLabelledBy=|accessible=\{false\}/.test(tag);
        if (/onPress/.test(tag) && !named) {
          rows.push({ line: i + 1, snippet: file.lines[i].trim() });
        }
      }
      return rows;
    },
  },
  {
    id: 'dead-export',
    title: 'An export nothing imports',
    severity: 'info',
    why: 'A function nobody calls is a promise nobody keeps — usually a half-finished feature.',
    fix: 'Wire it, or delete it.',
    scope: (rel) => /\.(ts|tsx)$/.test(rel) && !isTest(rel) && !rel.endsWith('index.ts'),
    hit(file) {
      const rows = [];
      const exported = [
        ...file.text.matchAll(/export\s+(?:const|function)\s+([A-Za-z_$][\w$]*)/g),
      ].map((m) => m[1]);
      for (const name of exported) {
        if (name.length < 4) continue; // `App`, `t`, `go` — too common to judge by grep
        const uses = files.reduce((count, other) => {
          if (other.rel === file.rel) return count;
          return count + (other.text.includes(name) ? 1 : 0);
        }, 0);
        if (uses === 0) rows.push({ line: 0, snippet: `export ${name}` });
      }
      return rows.slice(0, 4);
    },
  },
  {
    id: 'untranslated-jsx',
    title: 'English typed straight into the UI',
    severity: 'info',
    why: 'Anything in visible JSX text is English in all four languages.',
    fix: 'Move it to `i18n/locales/*` and read it from `t`.',
    scope: (rel) => !isTest(rel) && rel.endsWith('.tsx') && !rel.includes('i18n'),
    hit(file) {
      const rows = [];
      file.lines.forEach((line, i) => {
        const text = line.trim();
        if (!/^>\s*[A-Z][A-Za-z]/.test(text)) return;
        if (/^\s*\{/.test(text) || text.includes('{t.')) return;
        rows.push({ line: i + 1, snippet: text.slice(0, 80) });
      });
      return rows.slice(0, 3);
    },
  },
];

/* ------------------------------------------------------------------- report */

const report = { generatedAt: new Date().toISOString(), files: files.length, rules: [] };

for (const rule of RULES) {
  const findings = [];
  for (const file of files) {
    if (!rule.scope(file.rel)) continue;
    for (const row of rule.hit(file)) {
      const source = file.lines[row.line - 1] ?? '';
      if (row.line > 0 && isComment(source)) continue;
      findings.push({ file: file.rel, ...row });
    }
  }
  report.rules.push({
    id: rule.id,
    title: rule.title,
    severity: rule.severity,
    why: rule.why,
    fix: rule.fix,
    count: findings.length,
    files: new Set(findings.map((f) => f.file)).size,
    findings,
  });
}

if (JSON_OUT) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  const icon = { error: '✖', warn: '▲', info: '·' };
  const lines = [
    '# Code doctor report',
    '',
    `_Generated ${report.generatedAt} by \`scripts/code-doctor.mjs\` over ${report.files} files._`,
    '',
    'A report, not a gate: run `node scripts/code-doctor.mjs --fail-on=error` to make the',
    'error rules block. Counts are the point — a fix is provable, a regression is a number',
    'that went up.',
    '',
    '| rule | severity | findings | files |',
    '| ---- | -------- | -------- | ----- |',
    ...report.rules.map((r) => `| ${r.title} | ${r.severity} | ${r.count} | ${r.files} |`),
    '',
  ];
  for (const rule of report.rules) {
    if (rule.count === 0) continue;
    lines.push(
      `## ${icon[rule.severity]} ${rule.title} — ${rule.count}`,
      '',
      `_${rule.why}_`,
      '',
      `**Fix:** ${rule.fix}`,
      '',
    );
    for (const finding of rule.findings.slice(0, TOP)) {
      lines.push(`- \`${finding.file}:${finding.line}\` — ${finding.snippet}`);
    }
    if (rule.count > TOP) lines.push(`- …and ${rule.count - TOP} more`);
    lines.push('');
  }
  fs.writeFileSync(REPORT, `${lines.join('\n').trimEnd()}\n`);

  const errors = report.rules
    .filter((r) => r.severity === 'error')
    .reduce((n, r) => n + r.count, 0);
  const warns = report.rules.filter((r) => r.severity === 'warn').reduce((n, r) => n + r.count, 0);
  const infos = report.rules.filter((r) => r.severity === 'info').reduce((n, r) => n + r.count, 0);
  for (const rule of report.rules) {
    console.log(
      `${icon[rule.severity]} ${rule.id.padEnd(24)} ${String(rule.count).padStart(4)}  (${rule.files} files)`,
    );
  }
  console.log(
    `\ncode-doctor: ${errors} errors, ${warns} warnings, ${infos} notes · report → docs/CODE_DOCTOR_REPORT.md`,
  );
  if (FAIL_ON === 'error' && errors > 0) process.exit(1);
  if (FAIL_ON === 'warn' && errors + warns > 0) process.exit(1);
}
