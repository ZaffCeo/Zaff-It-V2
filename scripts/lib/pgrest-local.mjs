/**
 * A small PostgREST, in-process, over the PGlite database from `pg-local.mjs`.
 *
 * Why it exists: the edge functions and the app talk to the database through
 * PostgREST, not SQL. Half the bugs found on 2026-12-22 lived in that gap — a column
 * that does not exist, `inventory[0]` on a relation PostgREST returns as an object, a
 * call made with the service role where the function reads `auth.uid()`. A SQL-only
 * test cannot see any of them.
 *
 * It implements the subset supabase-js sends for this repository: select with
 * embedded relations, filters, order, limit, count, insert, upsert, update, delete and
 * rpc. Every request runs in its own transaction as the caller's role with the
 * caller's claims, so grants and RLS policies are the real ones.
 */

const ident = (name) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`bad identifier: ${name}`);
  return `"${name}"`;
};

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An unsigned JWT: the harness reads the claims, it does not check signatures. */
export function token(sub, role = 'authenticated') {
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub, role, exp: 4102444800 })}.x`;
}

export function claimsOf(jwt) {
  try {
    return JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString());
  } catch {
    return null;
  }
}

/** Split on commas that are not inside parentheses or quotes. */
function splitTop(text) {
  const out = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '(') depth += 1;
    if (!quoted && ch === ')') depth -= 1;
    if (!quoted && depth === 0 && ch === ',') {
      out.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current !== '') out.push(current);
  return out;
}

const fail = (code, message) => Object.assign(new Error(message), { code });

export function makePgrest(db) {
  let relations = null;
  let queue = Promise.resolve();
  /* PGlite has one connection: requests take turns, as one session. */
  const serial = (work) => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  async function loadRelations() {
    if (relations) return relations;
    const { rows } = await db.query(`
      select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
             a.attname as child_col, fa.attname as parent_col, c.conname as name,
             exists (
               select 1 from pg_index i
                where i.indrelid = c.conrelid and i.indisunique and i.indnatts = 1
                  and i.indkey[0] = a.attnum and i.indpred is null
             ) as child_unique
        from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
        join pg_attribute fa on fa.attrelid = c.confrelid and fa.attnum = c.confkey[1]
       where c.contype = 'f' and array_length(c.conkey, 1) = 1`);
    relations = rows.map((r) => ({
      ...r,
      child: r.child.replace(/^public\./, ''),
      parent: r.parent.replace(/^public\./, ''),
    }));
    return relations;
  }

  /** `delivery_address:delivery_address_id(line1)` → { alias, target, hint, inner, body }. */
  function parseEmbed(part) {
    const m = part.trim().match(/^(?:([\w]+):)?([\w]+)((?:!\w+)*)\s*\(([\s\S]*)\)$/);
    if (!m) return null;
    const mods = m[3].split('!').filter(Boolean);
    return {
      alias: m[1] ?? m[2],
      target: m[2],
      inner: mods.includes('inner'),
      hint: mods.find((x) => x !== 'inner' && x !== 'left') ?? null,
      body: m[4],
    };
  }

  function relate(table, embed) {
    const fits = relations.filter((r) => {
      const toOne =
        r.child === table && (r.parent === embed.target || r.child_col === embed.target);
      const back = r.parent === table && r.child === embed.target;
      if (!toOne && !back) return false;
      if (!embed.hint) return true;
      return r.name === embed.hint || r.child_col === embed.hint;
    });
    if (fits.length === 0) {
      throw fail(
        'PGRST200',
        `Could not find a relationship between '${table}' and '${embed.target}' in the schema cache`,
      );
    }
    if (fits.length > 1) {
      throw fail(
        'PGRST201',
        `Could not embed because more than one relationship was found for '${table}' and '${embed.target}'`,
      );
    }
    const r = fits[0];
    const forward =
      r.child === table && (r.parent === embed.target || r.child_col === embed.target);
    return forward
      ? { table: r.parent, on: [r.parent_col, r.child_col], single: true }
      : { table: r.child, on: [r.child_col, r.parent_col], single: r.child_unique };
  }

  function selectList(table, alias, list, state) {
    const cols = [];
    const joins = [];
    for (const raw of splitTop(list)) {
      const part = raw.trim();
      if (part === '') continue;
      const embed = parseEmbed(part);
      if (embed) {
        const rel = relate(table, embed);
        const child = `e${(state.n += 1)}`;
        const inner = selectList(rel.table, child, embed.body, state);
        const filters = state.filters.filter(
          (f) => f.scope === embed.alias || f.scope === embed.target,
        );
        const where = [
          `${child}.${ident(rel.on[0])} = ${alias}.${ident(rel.on[1])}`,
          ...filters.map((f) => filterSql(child, f.col, f.expr, state.args)),
          ...inner.required,
        ].join(' and ');
        const from = `public.${ident(rel.table)} ${child} ${inner.joins.join(' ')}`;
        const row = `(select row_to_json(x) from (select ${inner.cols.join(', ')}) x)`;
        const sub = rel.single
          ? `(select ${row} from ${from} where ${where} limit 1)`
          : `(select coalesce(json_agg(${row}), '[]'::json) from ${from} where ${where})`;
        cols.push(`${sub} as ${ident(embed.alias)}`);
        if (embed.inner) state.required.push(`exists (select 1 from ${from} where ${where})`);
        continue;
      }
      if (part === '*') {
        cols.push(`${alias}.*`);
        continue;
      }
      const m = part.match(/^(?:(\w+):)?(\w+)(?:->>?(\w+))?(?:::\w+)?$/);
      if (!m) throw fail('PGRST100', `unsupported select item: ${part}`);
      const expr = m[3] ? `${alias}.${ident(m[2])}->>'${m[3]}'` : `${alias}.${ident(m[2])}`;
      cols.push(`${expr} as ${ident(m[1] ?? m[3] ?? m[2])}`);
    }
    return { cols: cols.length ? cols : ['1 as one'], joins, required: [] };
  }

  function filterSql(alias, col, expression, args) {
    let text = expression;
    let negate = false;
    if (text.startsWith('not.')) {
      negate = true;
      text = text.slice(4);
    }
    const m = text.match(/^(\w+)\.([\s\S]*)$/);
    if (!m) throw fail('PGRST100', `unsupported filter: ${col}=${expression}`);
    const [, op, value] = m;
    const json = col.match(/^(\w+)->>(\w+)$/);
    const left = json ? `${alias}.${ident(json[1])}->>'${json[2]}'` : `${alias}.${ident(col)}`;
    const bind = (v) => {
      args.push(v);
      return `$${args.length}`;
    };
    let sql;
    if (op === 'is') {
      if (!/^(null|true|false|unknown)$/i.test(value)) throw fail('PGRST100', `bad is.${value}`);
      sql = `${left} is ${value}`;
    } else if (op === 'in') {
      const values = splitTop(value.slice(1, -1)).map((v) => v.replace(/^"|"$/g, ''));
      sql = values.length ? `(${left})::text in (${values.map(bind).join(', ')})` : 'false';
    } else if (op === 'eq') sql = `(${left})::text = ${bind(value)}`;
    else if (op === 'neq') sql = `(${left})::text <> ${bind(value)}`;
    else if (op === 'like' || op === 'ilike') {
      sql = `(${left})::text ${op} ${bind(value.replace(/\*/g, '%'))}`;
    } else if (op === 'cs') sql = `${left} @> ${bind(value)}`;
    else {
      const sign = { gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
      if (!sign) throw fail('PGRST100', `unsupported operator: ${op}`);
      sql = `${left} ${sign} ${bind(value)}`;
    }
    return negate ? `not (${sql})` : sql;
  }

  function logicSql(alias, inner, args, joiner) {
    const parts = splitTop(inner).map((part) => {
      const nested = part.match(/^(and|or)\(([\s\S]*)\)$/);
      if (nested) return logicSql(alias, nested[2], args, nested[1]);
      const at = part.indexOf('.');
      return filterSql(alias, part.slice(0, at), part.slice(at + 1), args);
    });
    return `(${parts.join(` ${joiner} `)})`;
  }

  const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

  function readFilters(url, args) {
    const top = [];
    const scoped = [];
    for (const [key, value] of url.searchParams) {
      if (RESERVED.has(key)) continue;
      if (key === 'or' || key === 'and') {
        top.push(logicSql('t', value.replace(/^\(|\)$/g, ''), args, key));
      } else if (/^\w+\.\w+$/.test(key)) {
        const [scope, col] = key.split('.');
        scoped.push({ scope, col, expr: value });
      } else {
        top.push(filterSql('t', key, value, args));
      }
    }
    return { top, scoped };
  }

  const reply = (status, body, headers = {}) =>
    new Response(body === undefined || status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });

  function shape(rows, headers, status, extra = {}) {
    if (/vnd\.pgrst\.object/.test(headers.get('accept') ?? '')) {
      if (rows.length !== 1) {
        return reply(406, {
          code: 'PGRST116',
          message: 'JSON object requested, multiple (or no) rows returned',
          details: `The result contains ${rows.length} rows`,
          hint: null,
        });
      }
      return reply(status, rows[0], extra);
    }
    return reply(status, rows, extra);
  }

  async function callFunction(name, url, headers, body) {
    const params = body ? JSON.parse(body) : Object.fromEntries(url.searchParams);
    const keys = Object.keys(params);
    const { rows } = await db.query(
      `select p.proargnames as names, p.pronargs as n, p.pronargdefaults as defaults,
              (select array_agg(format_type(t, null) order by o)
                 from unnest(p.proargtypes) with ordinality x(t, o)) as types,
              p.proretset as is_set, p.prorettype::regtype::text as returns,
              exists (select 1 from pg_type ty where ty.oid = p.prorettype and ty.typtype = 'c')
                or p.prorettype = 'record'::regtype as is_row
         from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
        where ns.nspname = 'public' and p.proname = $1`,
      [name],
    );
    const fits = rows.filter((f) => {
      const names = (f.names ?? []).slice(0, f.n);
      return (
        keys.every((k) => names.includes(k)) &&
        names.slice(0, f.n - f.defaults).every((k) => keys.includes(k))
      );
    });
    if (fits.length === 0) {
      throw fail(
        'PGRST202',
        `Could not find the function public.${name}(${keys.join(', ')}) in the schema cache`,
      );
    }
    if (fits.length > 1) {
      throw fail('PGRST203', `Could not choose the best candidate function for public.${name}`);
    }
    const f = fits[0];
    const args = [];
    const list = keys.map((k) => {
      const type = f.types[f.names.indexOf(k)];
      let value = params[k];
      if (value !== null && /^jsonb?$/.test(type)) value = JSON.stringify(value);
      args.push(value);
      return `${ident(k)} => $${args.length}::${type}`;
    });
    const call = `public.${ident(name)}(${list.join(', ')})`;
    if (f.returns === 'void') {
      await db.query(`select ${call}`, args);
      return reply(204);
    }
    if (f.is_set || f.is_row) {
      const out = (await db.query(`select * from ${call} t`, args)).rows;
      const scalar = !f.is_row && f.is_set;
      const data = scalar ? out.map((r) => Object.values(r)[0]) : out;
      if (!f.is_set) return reply(200, data[0] ?? null);
      return shape(data, headers, 200);
    }
    const out = await db.query(`select ${call} as v`, args);
    return reply(200, out.rows[0]?.v ?? null);
  }

  async function writeRows(table, method, url, headers, body) {
    const prefer = headers.get('prefer') ?? '';
    const args = [];
    const bind = (v) => {
      args.push(v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v);
      return `$${args.length}`;
    };
    const { rows: types } = await db.query(
      `select attname, format_type(atttypid, null) as type from pg_attribute
        where attrelid = ('public.' || quote_ident($1))::regclass and attnum > 0 and not attisdropped`,
      [table],
    );
    const typeOf = Object.fromEntries(types.map((t) => [t.attname, t.type]));
    const typed = (col, v) => {
      if (!(col in typeOf)) {
        throw fail(
          'PGRST204',
          `Could not find the '${col}' column of '${table}' in the schema cache`,
        );
      }
      const value = v !== null && /^jsonb?$/.test(typeOf[col]) ? JSON.stringify(v) : v;
      return `${bind(value)}::${typeOf[col]}`;
    };
    const wantsRows = /return=representation/.test(prefer);
    const returning = wantsRows ? ' returning *' : '';
    let sql;
    if (method === 'POST') {
      const parsed = JSON.parse(body);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      if (list.length === 0) return reply(201, wantsRows ? [] : undefined);
      const cols = [...new Set(list.flatMap((row) => Object.keys(row)))];
      const values = list.map(
        (row) => `(${cols.map((c) => (c in row ? typed(c, row[c]) : 'default')).join(', ')})`,
      );
      sql = `insert into public.${ident(table)} (${cols.map(ident).join(', ')}) values ${values.join(', ')}`;
      const conflict = url.searchParams.get('on_conflict');
      if (/resolution=merge-duplicates/.test(prefer)) {
        const target = conflict ? conflict.split(',') : ['id'];
        const updates = cols.filter((c) => !target.includes(c));
        sql += ` on conflict (${target.map(ident).join(', ')}) do ${
          updates.length
            ? `update set ${updates.map((c) => `${ident(c)} = excluded.${ident(c)}`).join(', ')}`
            : 'nothing'
        }`;
      } else if (/resolution=ignore-duplicates/.test(prefer)) {
        sql += ` on conflict ${conflict ? `(${conflict.split(',').map(ident).join(', ')})` : ''} do nothing`;
      }
    } else if (method === 'PATCH') {
      const patch = JSON.parse(body);
      const sets = Object.entries(patch).map(([c, v]) => `${ident(c)} = ${typed(c, v)}`);
      const { top } = readFilters(url, args);
      sql = `update public.${ident(table)} t set ${sets.join(', ')}${top.length ? ` where ${top.join(' and ')}` : ''}`;
    } else {
      const { top } = readFilters(url, args);
      sql = `delete from public.${ident(table)} t${top.length ? ` where ${top.join(' and ')}` : ''}`;
    }
    const done = await db.query(sql + returning, args);
    if (!wantsRows) return reply(method === 'POST' ? 201 : 204);
    const select = url.searchParams.get('select');
    let rows = done.rows;
    if (select && select !== '*') {
      const plain = splitTop(select).filter((c) => /^\w+$/.test(c.trim()));
      rows = rows.map((r) => Object.fromEntries(plain.map((c) => [c.trim(), r[c.trim()]])));
    }
    return shape(rows, headers, method === 'POST' ? 201 : 200);
  }

  async function readRows(table, method, url, headers) {
    const args = [];
    const { top, scoped } = readFilters(url, args);
    const state = { n: 0, args, filters: scoped, required: [] };
    const list = selectList(table, 't', url.searchParams.get('select') ?? '*', state);
    const where = [...top, ...state.required];
    const base = `from public.${ident(table)} t${where.length ? ` where ${where.join(' and ')}` : ''}`;
    const order = (url.searchParams.get('order') ?? '')
      .split(',')
      .filter(Boolean)
      .map((o) => {
        const [col, ...rest] = o.split('.');
        const dir = rest.includes('desc') ? 'desc' : 'asc';
        const nulls = rest.includes('nullsfirst')
          ? ' nulls first'
          : rest.includes('nullslast')
            ? ' nulls last'
            : '';
        return `t.${ident(col)} ${dir}${nulls}`;
      });
    const limit = url.searchParams.get('limit');
    const offset = url.searchParams.get('offset');
    const sql =
      `select ${list.cols.join(', ')} ${base}` +
      (order.length ? ` order by ${order.join(', ')}` : '') +
      (limit ? ` limit ${Number(limit)}` : '') +
      (offset ? ` offset ${Number(offset)}` : '');
    const extra = {};
    if (/count=/.test(headers.get('prefer') ?? '')) {
      /* The count shares the filters but not the select list, so bind them again. */
      const countArgs = [];
      const again = readFilters(url, countArgs);
      const total = await db.query(
        `select count(*)::int as n from public.${ident(table)} t${again.top.length ? ` where ${again.top.join(' and ')}` : ''}`,
        countArgs,
      );
      extra['content-range'] = `0-0/${total.rows[0].n}`;
    }
    if (method === 'HEAD') return reply(200, undefined, extra);
    const { rows } = await db.query(sql, args);
    return shape(rows, headers, 200, extra);
  }

  async function handle(method, url, headers, body) {
    await loadRelations();
    const path = url.pathname.replace(/^\/rest\/v1\//, '');
    const jwt = claimsOf((headers.get('authorization') ?? '').replace(/^Bearer /i, '')) ?? {};
    const role = ['service_role', 'authenticated'].includes(jwt.role) ? jwt.role : 'anon';
    const sub = /^[0-9a-f-]{36}$/i.test(jwt.sub ?? '') ? jwt.sub : '';
    return serial(async () => {
      const claims = JSON.stringify({ ...(sub ? { sub } : {}), role });
      await db.exec(
        `begin;
         select set_config('request.jwt.claim.sub', '${sub}', true),
                set_config('request.jwt.claim.role', '${role}', true),
                set_config('request.jwt.claims', '${claims}', true);
         set local role ${role};`,
      );
      try {
        const out = path.startsWith('rpc/')
          ? await callFunction(path.slice(4), url, headers, body)
          : method === 'GET' || method === 'HEAD'
            ? await readRows(path, method, url, headers)
            : await writeRows(path, method, url, headers, body);
        await db.exec('commit');
        return out;
      } catch (e) {
        await db.exec('rollback').catch(() => undefined);
        const status =
          { 42501: 403, 23505: 409, 23503: 409, PGRST202: 404, '42P01': 404 }[e.code] ?? 400;
        return reply(status, {
          code: e.code ?? 'XX000',
          message: String(e.message),
          details: e.detail ?? null,
          hint: e.hint ?? null,
        });
      }
    });
  }

  return { handle, serial };
}
