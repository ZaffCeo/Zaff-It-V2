#!/usr/bin/env node
/**
 * Which of our migrations does a live database actually contain?
 *
 * `infrastructure/database/*.sql` is a history, and `public.ops_applied_migrations`
 * is the memory of that history. A database migrated by hand has no memory, so
 * before a ledger can be written the history has to be *read off the schema* —
 * which is what this does.
 *
 * Each file leaves fingerprints: the tables, functions, types, indexes, policies
 * and columns it introduces. The first file to mention a name is the one that
 * introduced it, so an object that exists proves the introducing file ran, and an
 * object that is absent proves the file that would have created it never did.
 *
 * That distinction is the whole point. A redefinition (`create or replace
 * function build_seller_settlements`) proves nothing — the function existed
 * before the file did — so files whose fingerprints are all redefinitions are
 * marked `faith`: recorded as applied because nothing can be checked, and said
 * out loud rather than hidden.
 *
 * Two consumers:
 *   --sql   a single read-only psql script that classifies every file against the
 *           database it is pointed at (used by .github/workflows/db-migrate.yml)
 *   --json  the same information, for anything else
 *
 * Deliberately dependency-free: CI runs it before any install.
 *
 *   node scripts/migration-signatures.mjs --sql > /tmp/signatures.sql
 *   psql "$DB_URL" -tA -f /tmp/signatures.sql
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'infrastructure/database';

/** The schemas we own. An object in `auth` or `storage` is not our fingerprint. */
const OWN_SCHEMA = 'public';

/**
 * Comment-stripped source. A commented-out `create table` (091 and 096 both
 * carry their rollback that way) must never count as a fingerprint.
 */
function stripComments(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const two = sql.slice(i, i + 2);
    if (two === '--') {
      const nl = sql.indexOf('\n', i);
      i = nl === -1 ? sql.length : nl;
      continue;
    }
    if (two === '/*') {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? sql.length : end + 2;
      out += ' ';
      continue;
    }
    out += sql[i];
    i += 1;
  }
  return out;
}

function unquote(raw) {
  const bare = raw.trim().replace(/^["']|["']$/g, '');
  const dot = bare.lastIndexOf('.');
  const schema = dot === -1 ? OWN_SCHEMA : bare.slice(0, dot).toLowerCase();
  const name = (dot === -1 ? bare : bare.slice(dot + 1)).toLowerCase();
  return { schema, name };
}

/** Strip a leading `public.` (or any schema) and return {schema, name}. */
function qualify(raw) {
  return unquote(raw);
}

/**
 * Every fingerprint in one file, in the order the statements appear.
 *
 * `kind` is what the database will be asked about:
 *   table | function | type | index | policy | column | cron
 * `name` is bare for the first four and `table.column` / `table.policy` for the
 * last three, so a check needs no second argument.
 */
function fingerprints(sql) {
  const found = [];
  const body = stripComments(sql);

  // `select cron.schedule( 'name', ... )` — a job name is a fingerprint, and the
  // call is always top-level, so it is safe to look for it anywhere.
  for (const m of body.matchAll(/cron\.schedule\s*\(\s*(?:'([^']+)'|\$\$([^$]+)\$\$)/gi)) {
    found.push({ kind: 'cron', name: (m[1] ?? m[2]).trim() });
  }

  const lines = body.split('\n').map((l) => l.trim());
  // Statements wrap. Joining a line with the two after it reads `create unique
  // index` and `alter table ... add column` whole however they were broken up.
  const window = (i) =>
    lines
      .slice(i, i + 3)
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ');

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!/^create\s/i.test(line)) {
      const addCol =
        /^alter\s+table\s+(?:only\s+)?(?:if\s+exists\s+)?([\w."]+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?([\w"]+)/i.exec(
          window(i),
        );
      if (addCol) {
        const table = qualify(addCol[1]);
        if (table.schema === OWN_SCHEMA) {
          found.push({ kind: 'column', name: `${table.name}.${unquote(addCol[2]).name}` });
        }
      }
      continue;
    }
    const stmt = window(i);
    let m;
    if ((m = /^create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/i.exec(stmt))) {
      const t = qualify(m[1]);
      if (t.schema === OWN_SCHEMA) found.push({ kind: 'table', name: t.name });
    } else if ((m = /^create\s+(?:or\s+replace\s+)?function\s+([\w."]+)\s*\(/i.exec(stmt))) {
      const f = qualify(m[1]);
      if (f.schema === OWN_SCHEMA) found.push({ kind: 'function', name: f.name });
    } else if ((m = /^create\s+type\s+([\w."]+)/i.exec(stmt))) {
      const t = qualify(m[1]);
      if (t.schema === OWN_SCHEMA) found.push({ kind: 'type', name: t.name });
    } else if (
      (m =
        /^create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?([\w."]+)/i.exec(
          stmt,
        ))
    ) {
      const idx = qualify(m[1]);
      if (idx.schema === OWN_SCHEMA) found.push({ kind: 'index', name: idx.name });
    } else if ((m = /^create\s+policy\s+([\w"]+)\s+on\s+([\w."]+)/i.exec(stmt))) {
      const table = qualify(m[2]);
      if (table.schema === OWN_SCHEMA) {
        found.push({ kind: 'policy', name: `${table.name}.${unquote(m[1]).name}` });
      }
    }
  }
  return found;
}

/**
 * Fingerprints a later migration removes. A dropped object says nothing about
 * whether its creator ran, and leaving it in would read the schema today as
 * "this file never ran" and re-run it — which is how a dropped table comes back.
 */
function drops(sql) {
  const gone = new Set();
  for (const raw of stripComments(sql).split('\n')) {
    const line = raw.trim();
    let m;
    if ((m = /^drop\s+(?:table|function|type|index)\s+(?:if\s+exists\s+)?([\w."]+)/i.exec(line))) {
      const { name } = qualify(m[1]);
      for (const kind of ['table', 'function', 'type', 'index']) gone.add(`${kind}:${name}`);
      continue;
    }
    if ((m = /^drop\s+policy\s+(?:if\s+exists\s+)?([\w"]+)\s+on\s+([\w."]+)/i.exec(line))) {
      const table = qualify(m[2]);
      gone.add(`policy:${table.name}.${unquote(m[1]).name}`);
    }
  }
  return gone;
}

export function signatures(dir = DIR) {
  // `ls *.sql | sort` — the order the workflow applies them in, so the file that
  // "introduced" a name is the first one that would have run, not the first that
  // happens to sort that way by number.
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const parsed = files.map((file) => ({
    file,
    anchors: fingerprints(readFileSync(join(dir, file), 'utf8')),
    dropped: drops(readFileSync(join(dir, file), 'utf8')),
  }));

  // Everything any later file removes cannot be used as evidence for an earlier one.
  const seen = new Set();
  return parsed.map((entry, i) => {
    const laterDrops = new Set();
    for (let j = i + 1; j < parsed.length; j += 1) {
      for (const key of parsed[j].dropped) laterDrops.add(key);
    }
    const anchors = entry.anchors
      .filter((a) => !laterDrops.has(`${a.kind}:${a.name}`))
      .map((a) => {
        const key = `${a.kind}:${a.name}`;
        const introducing = !seen.has(key);
        return { ...a, introducing };
      });
    for (const a of anchors) seen.add(`${a.kind}:${a.name}`);
    return { file: entry.file, anchors };
  });
}

const PRESENT_FN = `
create or replace function pg_temp.sig_present(kind text, name text) returns boolean
language plpgsql as $sig$
begin
  if kind = 'table' then
    return to_regclass('public.' || quote_ident(name)) is not null;
  elsif kind = 'index' then
    return exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'i' and c.relname = lower(name)
    );
  elsif kind = 'function' then
    return exists (
      select 1 from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.proname = lower(name)
    );
  elsif kind = 'type' then
    return exists (
      select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
       where n.nspname = 'public' and t.typname = lower(name)
    );
  elsif kind = 'policy' then
    return exists (
      select 1 from pg_policies
       where schemaname = 'public'
         and tablename = lower(split_part(name, '.', 1))
         and policyname = lower(split_part(name, '.', 2))
    );
  elsif kind = 'column' then
    return exists (
      select 1 from information_schema.columns
       where table_schema = 'public'
         and table_name = lower(split_part(name, '.', 1))
         and column_name = lower(split_part(name, '.', 2))
    );
  elsif kind = 'cron' then
    if to_regclass('cron.job') is null then return false; end if;
    return exists (select 1 from cron.job where jobname = name);
  end if;
  return false;
end $sig$;
`;

/**
 * One row per file: how many of its introducing fingerprints the database has,
 * how many it should have, and — when a file can only be guessed at — that too.
 *
 *   verdict  present | pending | partial | faith
 */
export function sqlScript(sigs) {
  const values = [];
  for (const { file, anchors } of sigs) {
    anchors.forEach((a, ord) => {
      values.push(
        `('${file.replace(/'/g, "''")}', ${ord}, '${a.kind}', '${a.name.replace(/'/g, "''")}', ${
          a.introducing ? 'true' : 'false'
        })`,
      );
    });
  }
  return `${PRESENT_FN}
drop table if exists pg_temp.sig;
create temp table sig (file text, ord int, kind text, name text, introducing boolean);
${values.length ? `insert into pg_temp.sig values\n  ${values.join(',\n  ')};` : ''}

with checked as (
  select file, ord, kind, name, introducing, pg_temp.sig_present(kind, name) as present
    from pg_temp.sig
),
per_file as (
  select file,
         count(*) filter (where introducing and present) as intro_present,
         count(*) filter (where introducing) as intro_total,
         count(*) filter (where present) as any_present,
         count(*) as any_total
    from checked group by file
)
select f.file || '|' || coalesce(p.intro_present, 0) || '|' || coalesce(p.intro_total, 0) || '|' ||
       coalesce(p.any_present, 0) || '|' || coalesce(p.any_total, 0)
  from (values ${sigs.map((s) => `('${s.file.replace(/'/g, "''")}')`).join(', ')}) as f(file)
  left join per_file p on p.file = f.file
 order by f.file;
`;
}

if (process.argv[1] && process.argv[1].endsWith('migration-signatures.mjs')) {
  const sigs = signatures();
  if (process.argv.includes('--sql')) {
    process.stdout.write(sqlScript(sigs));
  } else {
    const rows = sigs.map(({ file, anchors }) => {
      const intro = anchors.filter((a) => a.introducing);
      const verdict = !anchors.length ? 'faith' : !intro.length ? 'faith' : 'check';
      return { file, verdict, anchors: anchors.length, introducing: intro.length };
    });
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    const faith = rows.filter((r) => r.verdict === 'faith');
    process.stderr.write(
      `${rows.length} migration(s); ${rows.length - faith.length} checkable, ${faith.length} unverifiable (redefinitions only or no DDL).\n`,
    );
  }
}
