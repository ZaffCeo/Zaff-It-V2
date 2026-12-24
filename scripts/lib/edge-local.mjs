/**
 * The whole backend, in-process: every migration, the real edge functions, and
 * PostgREST semantics between them.
 *
 *   const B = await startBackend({ env, external });
 *   await B.fn('order-lifecycle', { user: SHOP, body: { action: 'accept', order_id } });
 *   await B.rpc('merchant_set_order_status', { user: SHOP, body: { … } });
 *
 * The functions run unmodified. Three things are supplied, because they are the
 * platform and not our code: `Deno.serve`/`Deno.env`, `npm:` specifiers (resolved to
 * this repository's installed packages) and the network. A request to Supabase is
 * answered by `pgrest-local.mjs`; a request to anyone else goes to `external`, and
 * fails if the test did not provide it — a test must never reach a real provider.
 */
import { registerHooks, createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createLocalDb, applyMigrations } from './pg-local.mjs';
import { claimsOf, makePgrest, token } from './pgrest-local.mjs';

export { token };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FUNCTIONS = join(ROOT, 'supabase', 'functions');
const require = createRequire(join(ROOT, 'package.json'));
const ts = require('typescript');
/** Cache-bust counter for edge-function imports (module-level: must never reset). */
let importSeq = 0;

/** Packages only a deployed function needs; a test that reaches them must stub them. */
const NOT_INSTALLED = `export default {}; export class Webhook { verify() { throw new Error('stub'); } }
export class AwsClient { async sign(input) { return new Request(input); } }`;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('npm:')) {
      const name = specifier.slice(4).replace(/(?!^)@[^/@]*$/, '');
      try {
        return { url: pathToFileURL(require.resolve(name)).href, shortCircuit: true };
      } catch {
        return {
          url: `data:text/javascript,${encodeURIComponent(NOT_INSTALLED)}`,
          shortCircuit: true,
        };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith('file:')) {
      const base = url.split('?')[0];
      if (base.includes('/supabase/functions/') && base.endsWith('.ts')) {
        const source = readFileSync(fileURLToPath(base), 'utf8');
        const { outputText } = ts.transpileModule(source, {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
        });
        return { format: 'module', shortCircuit: true, source: outputText };
      }
    }
    return next(url, context);
  },
});

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

export async function startBackend({ env = {}, external, db: given } = {}) {
  const db = given ?? (await createLocalDb());
  const migrations = given ? null : await applyMigrations(db);
  const pgrest = makePgrest(db);
  const BASE = 'http://supabase.local';
  const ENV = {
    SUPABASE_URL: BASE,
    SUPABASE_ANON_KEY: token(undefined, 'anon'),
    SUPABASE_SERVICE_ROLE_KEY: token(undefined, 'service_role'),
    ...env,
  };

  const handlers = new Map();
  let registering = null;
  globalThis.Deno = {
    env: { get: (key) => ENV[key], toObject: () => ({ ...ENV }) },
    serve: (a, b) => {
      registering = typeof a === 'function' ? a : b;
      return { finished: Promise.resolve() };
    },
  };
  globalThis.EdgeRuntime = { waitUntil: (p) => void Promise.resolve(p).catch(() => undefined) };

  async function handler(name) {
    if (!handlers.has(name)) {
      const file = join(FUNCTIONS, name, 'index.ts');
      if (!existsSync(file)) throw new Error(`no such edge function: ${name}`);
      registering = null;
      // Cache-bust with a query so each backend re-runs the function's top-level
      // `Deno.serve(...)` (the module is otherwise cached after the first import,
      // and a second backend would find `registering` stale and throw).
      await import(`${pathToFileURL(file).href}?run=${++importSeq}`);
      if (!registering) throw new Error(`${name} did not call Deno.serve`);
      handlers.set(name, registering);
    }
    return handlers.get(name);
  }

  /** GoTrue: only the calls the functions make. */
  async function auth(request, url, body) {
    const caller = claimsOf((request.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
    if (url.pathname === '/auth/v1/user') {
      if (!caller?.sub) return json({ msg: 'invalid JWT' }, 401);
      const found = await db.query('select id, phone, email from auth.users where id = $1', [
        caller.sub,
      ]);
      if (found.rows.length === 0) return json({ msg: 'User from sub claim does not exist' }, 403);
      return json({ ...found.rows[0], aud: 'authenticated', role: 'authenticated' });
    }
    const admin = url.pathname.match(/^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/);
    if (admin && caller?.role === 'service_role') {
      try {
        if (request.method === 'DELETE') {
          await db.query('delete from auth.users where id = $1', [admin[1]]);
        } else if (request.method === 'PUT') {
          const patch = JSON.parse(body || '{}');
          await db.query('update auth.users set phone = $2, email = $3 where id = $1', [
            admin[1],
            patch.phone ?? null,
            patch.email ?? null,
          ]);
        }
        return json({ id: admin[1] });
      } catch (e) {
        return json({ code: 500, msg: 'Database error deleting user', detail: e.message }, 500);
      }
    }
    return json({ msg: 'not implemented in the harness' }, 404);
  }

  async function route(request) {
    const url = new URL(request.url);
    const body = ['GET', 'HEAD'].includes(request.method) ? '' : await request.text();
    if (url.pathname.startsWith('/rest/v1/')) {
      return pgrest.handle(request.method, url, request.headers, body);
    }
    if (url.pathname.startsWith('/auth/v1/')) return auth(request, url, body);
    if (url.pathname.startsWith('/functions/v1/')) {
      const serve = await handler(url.pathname.split('/')[3]);
      return serve(
        new Request(request.url, {
          method: request.method,
          headers: request.headers,
          body: body || undefined,
        }),
      );
    }
    return json({ message: 'not found' }, 404);
  }

  const outside = [];
  const networkFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (new URL(request.url).origin === BASE) return route(request);
    outside.push(`${request.method} ${request.url}`);
    if (external) return external(request);
    throw new Error(`the test reached the network: ${request.url}`);
  };

  const send = async (
    path,
    { user, role, body, headers = {}, method = 'POST', raw, prefer } = {},
  ) => {
    const h = { 'content-type': 'application/json', ...headers };
    if (user || role) h.authorization = `Bearer ${token(user, role ?? 'authenticated')}`;
    if (prefer) h.prefer = prefer;
    const response = await globalThis.fetch(`${BASE}${path}`, {
      method,
      headers: h,
      body: ['GET', 'HEAD'].includes(method) ? undefined : (raw ?? JSON.stringify(body ?? {})),
    });
    const text = await response.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return { status: response.status, body: parsed };
  };

  return {
    db,
    BASE,
    ENV,
    migrations,
    outside,
    /** Call an edge function over HTTP. */
    fn: (name, options = {}) => send(`/functions/v1/${name}${options.path ?? ''}`, options),
    /** Call a database function as a user, or as the service role. */
    rpc: (name, options) => send(`/rest/v1/rpc/${name}`, options),
    /** Any other PostgREST request: `B.rest('GET', 'orders?select=id', { user })`. */
    rest: (method, path, options) => send(`/rest/v1/${path}`, { ...options, method }),
    rows: async (sql, params) => (await db.query(sql, params)).rows,
    one: async (sql, params) => (await db.query(sql, params)).rows[0],
    /** Run SQL as the service role, the way a cron job or a trigger sees it. */
    async service(sql, params) {
      await db.query(
        `select set_config('request.jwt.claims', '{"role":"service_role"}', false),
                set_config('request.jwt.claim.role', 'service_role', false),
                set_config('request.jwt.claim.sub', '', false)`,
      );
      return (await db.query(sql, params)).rows;
    },
    async stop() {
      globalThis.fetch = networkFetch;
      await db.close();
    },
  };
}

/**
 * People, two shops and a round-the-clock zone. Everything a flow needs before the
 * first order, written straight into the tables the way an onboarded shop looks.
 */
export async function seedMarket(B) {
  const { randomUUID } = await import('node:crypto');
  const people = {};
  for (const name of [
    'customer',
    'customer2',
    'shopkeeper',
    'shopkeeper2',
    'rider',
    'rider2',
    'admin',
  ]) {
    const id = randomUUID();
    people[name] = id;
    await B.db.query(`insert into auth.users (id, phone) values ($1, $2)`, [
      id,
      `+9198${Math.floor(1e7 + Math.random() * 8.9e7)}`,
    ]);
    await B.db.query(
      `insert into public.profiles (id, full_name) values ($1, $2)
       on conflict (id) do update set full_name = excluded.full_name`,
      [id, name],
    );
  }
  const role = (id, r) =>
    B.db.query(
      `insert into public.user_roles (user_id, role) values ($1, $2) on conflict do nothing`,
      [id, r],
    );
  await role(people.shopkeeper, 'merchant');
  await role(people.shopkeeper2, 'merchant');
  await role(people.rider, 'rider');
  await role(people.rider2, 'rider');
  await role(people.admin, 'admin');

  const zone = await B.one(
    `select id, center_lat, center_lng from public.service_zones where is_active order by created_at limit 1`,
  );
  await B.db.query(
    `update public.service_zones
        set service_open_time = '00:00', service_close_time = '23:59:59', launch_free_delivery = false
      where id = $1`,
    [zone.id],
  );
  const lat = Number(zone.center_lat);
  const lng = Number(zone.center_lng);

  const shop = async (owner, name) => {
    const m = await B.one(
      `insert into public.merchants (owner_user_id, business_name, kyc_status)
       values ($1, $2, 'verified') returning id`,
      [owner, name],
    );
    const s = await B.one(
      `insert into public.stores (merchant_id, service_zone_id, name, slug, address_line1, city,
                                  pincode, lat, lng, is_active, is_open, min_order_paise, fulfillment_type)
       values ($1, $2, $3, $4, 'Station Road', 'Makrana', '341505', $5, $6, true, true, 0, 'merchant')
       returning id`,
      [
        m.id,
        zone.id,
        name,
        `${name.toLowerCase().replace(/\W+/g, '-')}-${randomUUID().slice(0, 6)}`,
        lat,
        lng,
      ],
    );
    return { merchant: m.id, id: s.id };
  };
  const shopA = await shop(people.shopkeeper, 'Shop A');
  const shopB = await shop(people.shopkeeper2, 'Shop B');
  const category = await B.one(`select id from public.categories limit 1`);

  return {
    ...people,
    zone: { id: zone.id, lat, lng },
    shopA,
    shopB,
    async product(
      shopId,
      { price = 20000, mrp = price, stock = 50, name = 'Atta', max = 50 } = {},
    ) {
      const p = await B.one(
        `insert into public.products (category_id, name, slug, unit_label, sku, gst_bps, is_active, verification_status)
         values ($1, $2, $3, '1 pc', $4, 500, true, 'admin_verified') returning id`,
        [
          category.id,
          name,
          `${name.toLowerCase()}-${randomUUID().slice(0, 6)}`,
          `SKU-${randomUUID().slice(0, 8)}`,
        ],
      );
      const sp = await B.one(
        `insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, max_qty_per_order, is_available)
         values ($1, $2, $3, $4, $5, true) returning id`,
        [shopId, p.id, mrp, price, max],
      );
      await B.db.query(
        `insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty)
         values ($1, $2, $3, 0)
         on conflict (store_product_id) do update set on_hand_qty = excluded.on_hand_qty, reserved_qty = 0`,
        [sp.id, shopId, stock],
      );
      return { product: p.id, storeProduct: sp.id };
    },
    async address(user, { at = [lat, lng] } = {}) {
      const row = await B.one(
        `insert into public.addresses (user_id, label, recipient_name, phone, line1, city, state, pincode, lat, lng)
         values ($1, 'home', 'Receiver', '+919900000000', 'Near the mandi', 'Makrana', 'Rajasthan', '341505', $2, $3)
         returning id`,
        [user, at[0], at[1]],
      );
      return row.id;
    },
    /** Coins need a pot behind them (129): open one, fully collected. */
    async fundCoins(paise = 1000000) {
      const c = await B.one(
        `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
         values ('zaff_campaign', 'Test pot', $1, 10, 'active') returning id`,
        [paise],
      );
      await B.db.query(
        `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise, reference)
         values ($1, $2, $2, 'test')`,
        [c.id, paise],
      );
      return c.id;
    },
  };
}
