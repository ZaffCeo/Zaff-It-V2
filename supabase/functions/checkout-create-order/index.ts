import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^4.6.7';

import { withRequestLog } from '../_shared/log.ts';
import { CircuitBreaker, fetchWithTimeout } from '../_shared/resilience.ts';

/**
 * The three welcome codes.
 *
 * Shared by value with `apps/mobile/src/components/welcomeOffersConfig.ts` and
 * `supabase/functions/cart-preview/index.ts` — an Edge Function cannot import
 * from either. A new welcome code must be added in all three places, or it is
 * priced without the campaign's rules.
 */
const WELCOME_CAMPAIGN_CODES = new Set(['WELCOME30', 'WELCOME50', 'WELCOMEFREE']);

/**
 * Razorpay answers an order create in well under a second; eight is already
 * generous. Without a deadline the request waits on the socket, and the order
 * and its payment row sit `created` with stock reserved until someone notices.
 */
const RAZORPAY_TIMEOUT_MS = 8_000;
const RAZORPAY_ORDERS_URL = 'https://api.razorpay.com/v1/orders';

/* Per-isolate, like `providerCooldown.ts`: four failures in a row and the next
 * requests fail fast for 20 s instead of each paying the same 8 s deadline. */
const razorpayBreaker = new CircuitBreaker('razorpay', {
  failureThreshold: 4,
  cooldownMs: 20_000,
});

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, idempotency-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const checkoutSchema = z.object({
  store_id: z.string().uuid(),
  address_id: z.string().uuid(),
  payment_method: z.enum(['razorpay', 'cod']),
  coupon_code: z.string().trim().min(1).max(32).toUpperCase().optional().nullable(),
  use_wallet: z.boolean().optional().default(false),
  allow_substitutions: z.boolean().optional().default(true),
  /*
   * No `delivery_instructions` here: the note and the handover choice live on the
   * ADDRESS (`addresses.handover_preference` / `delivery_instructions`, migration
   * 200), and `create_checkout_order` freezes both into
   * `orders.delivery_address_snapshot` from the address row. A field accepted here
   * and read by nothing is worse than no field — it reads as working.
   */
  /*
   * The server-priced quote this order is allowed to charge (139).
   *
   * Optional on purpose: an app build that predates the quote still checks out,
   * it simply does not get the "the price moved, ask the customer" guarantee.
   * When a quote IS supplied, `create_checkout_order` verifies that it belongs to
   * this customer, is unexpired and unspent, and promises the same amount — and
   * answers PRICE_CHANGED (below) instead of charging a different one.
   *
   * There is deliberately no amount beside it. A client that could send a total
   * would only be telling the server what it already computes.
   */
  quote_id: z.string().uuid().optional().nullable(),
  /*
   * The customer's out-of-stock instruction (258): 'ask' (default — the shop
   * calls first), 'allow' (pre-approved substitute) or 'never' (skip the
   * line). Validated here, written to the order after creation below.
   */
  substitution_consent: z.enum(['ask', 'allow', 'never']).optional(),
  /*
   * A cart line identifies a LISTING, not a product. `store_product_id` is the
   * precise form (the same product can be listed twice at one shop — two pack
   * sizes, two price bands); `product_id` stays for app builds that predate 140.
   * Whichever is sent, `stage_cart_items_for_checkout` resolves it against the
   * cart's store and refuses a listing that belongs to somebody else.
   */
  items: z
    .array(
      z
        .object({
          product_id: z.string().uuid().optional(),
          store_product_id: z.string().uuid().optional(),
          quantity: z.number().int().min(1).max(50),
        })
        .refine((item) => Boolean(item.product_id ?? item.store_product_id), {
          message: 'each item needs product_id or store_product_id',
        }),
    )
    .min(1)
    .max(100),
});

function jsonError(
  status: number,
  code: string,
  message: string,
  requestId: string,
  details?: Record<string, unknown>,
): Response {
  return new Response(
    JSON.stringify({
      error: { code, message, ...(details ? { details } : {}), request_id: requestId },
    }),
    { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(
  withRequestLog('checkout-create-order', async (req: Request, log): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

    /* The same id the error body carries, so a customer's `request_id` finds both
     * the response they saw and every line this request wrote. */
    const requestId = log.requestId;
    if (req.method !== 'POST') {
      return jsonError(405, 'VALIDATION_ERROR', 'Method not allowed', requestId);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return jsonError(500, 'INTERNAL_ERROR', 'Server configuration missing', requestId);
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return jsonError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header', requestId);
    }

    const idempotencyKey = req.headers.get('Idempotency-Key')?.trim() ?? '';
    if (!z.string().uuid().safeParse(idempotencyKey).success) {
      return jsonError(
        400,
        'VALIDATION_ERROR',
        'Valid UUID Idempotency-Key header is required',
        requestId,
      );
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData.user) {
      return jsonError(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
    }
    const customerId = authData.user.id;

    // AUD-HIGH-3: hard input-size gates BEFORE schema parsing. Zod <4.6.6 can
    // exhaust memory validating oversized collections (GHSA-mrhx-c7xc-m3w5), so
    // cap request size and array cardinality before any schema work.
    // CR-W19r2: stream the body through a byte counter — the limit applies
    // BEFORE the full body is buffered; counts BYTES (content-length is
    // spoofable, .length counts UTF-16 units, not bytes).
    let rawBodyText = '';
    {
      const reader = req.body?.getReader();
      if (!reader) {
        return jsonError(400, 'VALIDATION_ERROR', 'Request body required', requestId);
      }
      const decoder = new TextDecoder();
      let totalBytes = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > 65_536) {
            try {
              await reader.cancel('payload too large');
            } catch {
              /* ignore */
            }
            return jsonError(413, 'VALIDATION_ERROR', 'Request body too large', requestId);
          }
          rawBodyText += decoder.decode(value, { stream: true });
        }
        rawBodyText += decoder.decode();
      } catch {
        // CR-W19r3: a rejected read must still answer with the controlled
        // JSON envelope + CORS headers, not an unwrapped handler rejection.
        try {
          await reader.cancel('read failed');
        } catch {
          /* ignore */
        }
        return jsonError(400, 'VALIDATION_ERROR', 'Invalid request body', requestId);
      }
    }
    let rawBody: unknown;
    try {
      rawBody = JSON.parse(rawBodyText);
    } catch {
      return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
    }
    if (
      rawBody !== null &&
      typeof rawBody === 'object' &&
      Array.isArray((rawBody as { items?: unknown }).items)
    ) {
      if ((rawBody as { items: unknown[] }).items.length > 100) {
        return jsonError(400, 'VALIDATION_ERROR', 'Too many items (max 100)', requestId);
      }
    }

    const parsed = checkoutSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonError(400, 'VALIDATION_ERROR', 'Invalid checkout payload', requestId, {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const payload = parsed.data;
    /*
     * The hash covers the ORDER, not the quote. `quote_id` is a proof of price, not
     * a part of what the customer is buying — hashing it would turn "re-quote and
     * retry" into a spurious idempotency conflict on the same basket.
     */
    /* substitution_consent is excluded for the same reason: it is a preference
     * recorded after creation (first-write wins on an idempotent replay), not
     * part of what was ordered — flipping it must not read as a new payload. */
    const payloadHash = await sha256Hex(
      JSON.stringify({ ...payload, quote_id: undefined, substitution_consent: undefined }),
    );
    const adminClient = createClient(supabaseUrl, serviceKey);
    /* S-5/H-6: per-user DB rate limit before any heavy work. check_rate_limit
     is authoritative; a transient error fails open (mirrors zaffy-ai-assistant). */
    const { data: rlAllowed, error: rlError } = await adminClient.rpc('check_rate_limit', {
      p_key: `checkout:${customerId}`,
      p_max: 12,
      p_window_sec: 60,
    });
    if (!rlError && rlAllowed === false) {
      return jsonError(
        429,
        'RATE_LIMITED',
        'Too many checkout attempts. Try again shortly.',
        requestId,
        { 'Retry-After': '60' },
      );
    }

    // Check idempotency key for existing order
    const { data: existingOrder } = await adminClient
      .from('orders')
      .select(
        'id, order_number, customer_id, store_id, status, fulfillment_type, total_paise, payment_method, created_at, payload_hash, delivery_address_id, coupon_code, wallet_coins_used',
      )
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingOrder) {
      // EXTAUDIT-7 fix: canonical request hash compare — same key with ANY
      // changed input (quantities, address, coupon, wallet) is a hard conflict.
      const storedHash = (existingOrder as { payload_hash?: string | null }).payload_hash ?? null;
      if (storedHash && storedHash !== payloadHash) {
        return jsonError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key already used with different payload',
          requestId,
        );
      }
      if (
        existingOrder.customer_id !== customerId ||
        existingOrder.store_id !== payload.store_id ||
        existingOrder.payment_method !== payload.payment_method
      ) {
        return jsonError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key already used with different payload',
          requestId,
        );
      }
      if (!storedHash) {
        // CR-W19r2: legacy rows (pre-060) have NO authoritative hash. Establish
        // identity by comparing the replay against the PERSISTED order intent —
        // items multiset, address, coupon, wallet usage. Never make the
        // replay's hash authoritative (a changed-quantity replay must not
        // poison the original retry), so no backfill write happens here.
        // order_items.qty is the column (there is no `quantity`): selecting it
        // 400'd, so every legacy (pre-payload-hash) retry answered 500.
        const { data: itemRows, error: oiErr } = await adminClient
          .from('order_items')
          .select('product_id, qty')
          .eq('order_id', existingOrder.id);
        if (oiErr) {
          return jsonError(500, 'INTERNAL_ERROR', 'Replay identity check failed', requestId);
        }
        const persistedItems = [...(itemRows ?? [])]
          .map((r) => `${r.product_id}:${r.qty}`)
          .sort()
          .join('|');
        const incomingItems = payload.items
          .map((i) => `${i.product_id}:${i.quantity}`)
          .sort()
          .join('|');
        const legacyRow = existingOrder as {
          delivery_address_id?: string | null;
          coupon_code?: string | null;
          wallet_coins_used?: number | null;
        };
        const identityMatches =
          persistedItems === incomingItems &&
          (legacyRow.delivery_address_id ?? null) === payload.address_id &&
          (legacyRow.coupon_code ?? null) === (payload.coupon_code ?? null) &&
          (legacyRow.wallet_coins_used ?? 0) > 0 === payload.use_wallet;
        if (!identityMatches) {
          return jsonError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Idempotency-Key already used with different payload',
            requestId,
          );
        }
      }
      let existingPayment = (
        await adminClient
          .from('payments')
          .select('provider, razorpay_order_id, amount_paise, currency')
          .eq('order_id', existingOrder.id)
          .maybeSingle()
      ).data;

      // AUD-MED-4: if the first attempt created the order but died before/while
      // creating the Razorpay order, re-create it here so the retry can pay.
      if (
        existingOrder.payment_method === 'razorpay' &&
        (!existingPayment || !existingPayment.razorpay_order_id)
      ) {
        const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
        const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
        if (rzpKeyId && rzpKeySecret) {
          let rzpRetry: Response | null = null;
          let rzpRetryError = '';
          try {
            rzpRetry = await razorpayBreaker.run(() =>
              fetchWithTimeout(
                RAZORPAY_ORDERS_URL,
                {
                  method: 'POST',
                  headers: {
                    Authorization: `Basic ${btoa(`${rzpKeyId}:${rzpKeySecret}`)}`,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({
                    amount: existingOrder.total_paise,
                    currency: 'INR',
                    receipt: existingOrder.order_number,
                    notes: { order_id: existingOrder.id, customer_id: customerId, retry: 'true' },
                  }),
                },
                RAZORPAY_TIMEOUT_MS,
              ),
            );
          } catch (err) {
            rzpRetryError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
          }
          if (!rzpRetry || !rzpRetry.ok) {
            /* The stored order has no Razorpay order id and Razorpay will not give
             * us one. The previous release swallowed this and answered 200 with
             * `razorpay_order_id: null`, which the app then handed to the popup —
             * a dead end that reads as "checkout is broken". Say it instead, with
             * a code the app knows how to explain. The order is left alone: it is
             * the customer's, and a later retry with a working rail can pay it. */
            const detail = rzpRetry ? await rzpRetry.text().catch(() => '') : rzpRetryError;
            log.error('razorpay order retry failed', {
              orderId: existingOrder.id,
              status: rzpRetry?.status ?? 0,
              detail: detail.slice(0, 300),
            });
            return jsonError(
              502,
              'PAYMENT_RAIL_UNAVAILABLE',
              'Online payment could not be started. Nothing was charged.',
              requestId,
            );
          }
          if (rzpRetry.ok) {
            const rzpJson = (await rzpRetry.json()) as { id: string };
            if (existingPayment) {
              await adminClient
                .from('payments')
                .update({ razorpay_order_id: rzpJson.id })
                .eq('order_id', existingOrder.id);
              existingPayment = { ...existingPayment, razorpay_order_id: rzpJson.id };
            } else {
              const { data: insertedPayment } = await adminClient
                .from('payments')
                .insert({
                  order_id: existingOrder.id,
                  provider: 'razorpay',
                  amount_paise: existingOrder.total_paise,
                  currency: 'INR',
                  status: 'created',
                  razorpay_order_id: rzpJson.id,
                })
                .select('provider, razorpay_order_id, amount_paise, currency')
                .maybeSingle();
              existingPayment = insertedPayment ?? existingPayment;
            }
          }
        }
      }

      return new Response(
        JSON.stringify({
          order_id: existingOrder.id,
          order_number: existingOrder.order_number,
          status: existingOrder.status,
          fulfillment_type: existingOrder.fulfillment_type,
          grand_total_paise: existingOrder.total_paise,
          payment: existingPayment ?? {
            provider: existingOrder.payment_method,
            razorpay_order_id: null,
            amount_paise: existingOrder.total_paise,
            currency: 'INR',
          },
          created_at: existingOrder.created_at,
          deduplicated: true,
        }),
        { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
      );
    }

    // Resolve every requested line against THIS store before anything is written:
    // a listing id must be this shop's listing, and a product id must be listed here.
    const listingIds = payload.items
      .map((i) => i.store_product_id)
      .filter((v): v is string => typeof v === 'string');
    const productIds = payload.items
      .map((i) => i.product_id)
      .filter((v): v is string => typeof v === 'string');

    const resolveFilter = [
      listingIds.length > 0 ? `id.in.(${listingIds.join(',')})` : null,
      productIds.length > 0 ? `product_id.in.(${productIds.join(',')})` : null,
    ]
      .filter((part): part is string => part !== null)
      .join(',');

    const { data: storeProducts, error: spErr } = await adminClient
      .from('store_products')
      .select('id, product_id')
      .eq('store_id', payload.store_id)
      .or(resolveFilter);

    const resolvedProducts = storeProducts ?? [];
    const unresolved = payload.items.some(
      (item) =>
        !resolvedProducts.some((sp) =>
          item.store_product_id
            ? sp.id === item.store_product_id
            : sp.product_id === item.product_id,
        ),
    );

    if (spErr || resolvedProducts.length === 0 || unresolved) {
      return jsonError(
        404,
        'NOT_FOUND',
        'One or more products not found for this store',
        requestId,
      );
    }

    const { data: cartRow, error: cartErr } = await userClient
      .from('carts')
      .upsert(
        { user_id: customerId, store_id: payload.store_id, status: 'active' },
        { onConflict: 'user_id,store_id' },
      )
      .select('id')
      .single();

    if (cartErr || !cartRow) {
      return jsonError(
        400,
        'VALIDATION_ERROR',
        cartErr?.message ?? 'Failed to prepare cart',
        requestId,
      );
    }

    // AUDIT B1 fix: cart items are rebuilt INSIDE the create_checkout_order
    // transaction from the p_items snapshot (044) so pricing and reservation can
    // never observe different contents. The old client-side delete/insert raced
    // with the RPC between its pricing pass and its reservation pass.
    const { data: rpcOrder, error: rpcErr } = await userClient.rpc('create_checkout_order', {
      p_cart_id: cartRow.id,
      p_delivery_address_id: payload.address_id,
      p_payment_method: payload.payment_method,
      p_idempotency_key: idempotencyKey,
      p_coupon_code: payload.coupon_code ?? null,
      p_use_wallet: payload.use_wallet,
      p_items: payload.items.map((item) =>
        item.store_product_id !== undefined
          ? { store_product_id: item.store_product_id, quantity: item.quantity }
          : { product_id: item.product_id, quantity: item.quantity },
      ),
      p_quote_id: payload.quote_id ?? null,
      p_payload_hash: payloadHash,
    });

    if (rpcErr || !rpcOrder) {
      const msg = rpcErr?.message ?? 'Order creation failed';

      /*
       * The quote gate answered. The RPC has already rolled the whole transaction
       * back — no order, no reservation, no promo count, no coins — and attached
       * the new number, so the app can show the customer what it would cost now
       * and ask, instead of charging it.
       */
      const priceChangedAt = msg.indexOf('PRICE_CHANGED:');
      if (priceChangedAt >= 0) {
        let details: Record<string, unknown> = {};
        try {
          details = JSON.parse(msg.slice(priceChangedAt + 'PRICE_CHANGED:'.length));
        } catch {
          /* An unparseable payload still refuses the order; the customer just
           * sees a generic "price changed" message. Never fall through to charge. */
        }
        return jsonError(
          409,
          'PRICE_CHANGED',
          'The price changed since you were quoted',
          requestId,
          details,
        );
      }

      if (msg.includes('COD_NOT_ALLOWED'))
        return jsonError(
          403,
          'COD_NOT_ALLOWED',
          'Cash on delivery is unavailable for this account right now. Please pay online.',
          requestId,
        );
      if (msg.toLowerCase().includes('insufficient stock'))
        return jsonError(409, 'INSUFFICIENT_STOCK', msg, requestId);
      if (msg.toLowerCase().includes('service zone'))
        return jsonError(422, 'OUT_OF_SERVICE_ZONE', msg, requestId);
      if (msg.includes('Checkout quote expired'))
        return jsonError(409, 'QUOTE_EXPIRED', msg, requestId);
      if (msg.includes('Checkout quote already used'))
        return jsonError(409, 'QUOTE_CONSUMED', msg, requestId);
      if (msg.includes('Checkout quote does not match'))
        return jsonError(409, 'QUOTE_MISMATCH', msg, requestId);
      if (msg.includes('Checkout quote not found'))
        return jsonError(409, 'QUOTE_INVALID', msg, requestId);
      if (msg.toLowerCase().includes('not found'))
        return jsonError(404, 'NOT_FOUND', msg, requestId);
      if (msg.toLowerCase().includes('idempotency'))
        return jsonError(409, 'IDEMPOTENCY_CONFLICT', msg, requestId);
      return jsonError(400, 'VALIDATION_ERROR', msg, requestId);
    }

    const orderId = rpcOrder.order_id as string;

    if (payload.allow_substitutions === false) {
      const { error: subErr } = await adminClient
        .from('orders')
        .update({ allow_substitutions: false })
        .eq('id', orderId);
      if (subErr && subErr.code !== '42703') {
        log.warn('allow_substitutions update skipped', { orderId, message: subErr.message });
      }
    }

    /*
     * Burn the welcome offer, if this order used one.
     *
     * `create_checkout_order` has already priced and applied the code, so the
     * discount is real by this point; recording the redemption is what makes the
     * next attempt refuse. `redeem_welcome_offer` inserts into a table whose
     * partial unique index is `(campaign_id, customer_id)` — so it fails closed on
     * a customer who has already taken any welcome code, including two concurrent
     * checkouts racing here.
     *
     * Deliberately after the order exists: the redemption row references the
     * order, and an order cannot be created without the discount it was priced
     * with. If the insert is refused, the order stands but the campaign is not
     * extended — and `welcome_offer_eligible` already refused the code in
     * `cart-preview`, so a refusal here means a race, not a first use.
     */
    const appliedCoupon = (payload.coupon_code ?? '').toUpperCase();
    if (WELCOME_CAMPAIGN_CODES.has(appliedCoupon)) {
      const { data: redemption, error: redemptionError } = await adminClient.rpc(
        'redeem_welcome_offer',
        {
          p_customer: customerId,
          p_code: appliedCoupon,
          p_order_id: orderId,
          p_discount_paise: 0,
        },
      );
      if (redemptionError || redemption?.ok !== true) {
        // Logged, not thrown: the customer's order is already placed and paid for.
        // Failing the request here would strand an order whose discount was
        // applied, which is strictly worse than a campaign ledger that missed one
        // row. Support can reconcile from the code on the order.
        log.error('welcome redemption not recorded', {
          orderId,
          code: appliedCoupon,
          reason: redemption?.reason ?? redemptionError?.message,
        });
      }
    }

    // EXTAUDIT-7: the canonical hash is written by `create_checkout_order` in the
    // same transaction as the order (139), so it exists even if this function dies
    // before it answers — and a direct RPC caller gets the same replay protection.
    const { data: createdOrder } = await adminClient
      .from('orders')
      .select('fulfillment_type, created_at')
      .eq('id', orderId)
      .maybeSingle();

    /* substitution_consent (258) rides as a service-role update rather than an
     * RPC parameter: create_checkout_order's signature is frozen by its replay
     * guarantees, and the column default ('ask') is the safe direction — if
     * this write fails, the shop still has to call before substituting. Log
     * it, never fail the order over a preference. */
    if (payload.substitution_consent && payload.substitution_consent !== 'ask') {
      const { error: consentErr } = await adminClient
        .from('orders')
        .update({ substitution_consent: payload.substitution_consent })
        .eq('id', orderId);
      if (consentErr) {
        log.error('substitution consent write failed (order keeps ask-first default)', {
          orderId,
          error: consentErr.message,
        });
      }
    }

    let razorpayOrderId: string | null = null;
    if (payload.payment_method === 'razorpay') {
      const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
      const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
      if (!rzpKeyId || !rzpKeySecret) {
        /* A deployment problem must not become the customer's problem: cancel the
         * reservation we just created and let the app offer cash. */
        log.error('razorpay credentials missing', { orderId });
        const { error: cancelErr } = await userClient.rpc('cancel_order_and_release_stock', {
          p_order_id: orderId,
          p_reason: 'payment_rail_unavailable',
        });
        if (cancelErr) {
          log.error('compensating cancel failed', { orderId, message: cancelErr.message });
        }
        await adminClient
          .from('payments')
          .update({ status: 'failed' })
          .eq('order_id', orderId)
          .eq('status', 'created');
        return jsonError(
          502,
          'PAYMENT_RAIL_UNAVAILABLE',
          'Online payment could not be started. Nothing was charged.',
          requestId,
        );
      }

      let rzpRes: Response | null = null;
      let rzpError = '';
      try {
        rzpRes = await razorpayBreaker.run(() =>
          fetchWithTimeout(
            RAZORPAY_ORDERS_URL,
            {
              method: 'POST',
              headers: {
                Authorization: `Basic ${btoa(`${rzpKeyId}:${rzpKeySecret}`)}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                amount: rpcOrder.total_paise,
                currency: 'INR',
                receipt: rpcOrder.order_number,
                notes: { order_id: orderId, customer_id: customerId, payload_hash: payloadHash },
              }),
            },
            RAZORPAY_TIMEOUT_MS,
          ),
        );
      } catch (err) {
        /* A deadline or an open breaker lands here, not in `!rzpRes.ok`. It used
         * to be an unhandled throw, which skipped the compensation below and left
         * the order and its payment row `created` with the stock still reserved. */
        rzpError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      }

      if (!rzpRes || !rzpRes.ok) {
        /* The order and its payment row were committed before Razorpay was called.
         * Leaving them behind is exactly how production collected four `created`
         * razorpay payments whose orders were cancelled days later: the customer
         * saw an error, the order looked real, and the reservation held stock.
         * Undo it through the order-cancel RPC so inventory comes back, then say
         * what happened in a code the app can translate. */
        const detail = rzpRes ? await rzpRes.text().catch(() => '') : rzpError;
        log.error('razorpay order create failed', {
          orderId,
          status: rzpRes?.status ?? 0,
          detail: detail.slice(0, 300),
        });
        const { error: cancelErr } = await userClient.rpc('cancel_order_and_release_stock', {
          p_order_id: orderId,
          p_reason: 'payment_rail_unavailable',
        });
        if (cancelErr) {
          log.error('compensating cancel failed', { orderId, message: cancelErr.message });
        }
        await adminClient
          .from('payments')
          .update({ status: 'failed' })
          .eq('order_id', orderId)
          .eq('status', 'created');
        return jsonError(
          502,
          'PAYMENT_RAIL_UNAVAILABLE',
          'Online payment could not be started. Nothing was charged.',
          requestId,
        );
      }
      const rzpJson = (await rzpRes.json()) as { id: string };
      razorpayOrderId = rzpJson.id;

      const { error: payRefErr } = await adminClient
        .from('payments')
        .update({ razorpay_order_id: razorpayOrderId })
        .eq('order_id', orderId);
      if (payRefErr) {
        // AUDIT H7 fix: an unsaved Razorpay reference leaves captured webhooks
        // unmatched — fail loudly. Caller should retry with the SAME
        // Idempotency-Key: the idempotent-replay path re-attempts saving the
        // Razorpay reference without reserving stock again.
        return jsonError(
          500,
          'INTERNAL_ERROR',
          `Payment reference save failed: ${payRefErr.message}`,
          requestId,
        );
      }
    }

    return new Response(
      JSON.stringify({
        order_id: orderId,
        order_number: rpcOrder.order_number,
        status: rpcOrder.status,
        fulfillment_type: createdOrder?.fulfillment_type ?? 'merchant',
        grand_total_paise: rpcOrder.total_paise,
        wallet_coins_used: rpcOrder.wallet_coins_used ?? 0,
        wallet_discount_paise: rpcOrder.wallet_discount_paise ?? 0,
        payment: {
          provider: payload.payment_method,
          razorpay_order_id: razorpayOrderId,
          amount_paise: rpcOrder.total_paise,
          currency: 'INR',
        },
        created_at: createdOrder?.created_at ?? new Date().toISOString(),
      }),
      { status: 201, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
    );
  }),
);
