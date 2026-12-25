import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^4.6.7';

/**
 * The three welcome codes and the campaign they belong to.
 *
 * Shared with `apps/mobile/src/components/welcomeOffersConfig.ts` by value, not
 * by import — an Edge Function cannot import from the app bundle. If a fourth
 * code is ever added to the slider it must be added here too, or it will be
 * priced as an ordinary coupon with none of these rules.
 */
const WELCOME_CAMPAIGN_CODES = new Set(['WELCOME30', 'WELCOME50', 'WELCOMEFREE']);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const cartPreviewRequestSchema = z
  .object({
    store_id: z.string().uuid(),
    address_id: z.string().uuid().optional().nullable(),
    lat: z.number().min(-90).max(90).optional().nullable(),
    lng: z.number().min(-180).max(180).optional().nullable(),
    promo_code: z.string().trim().min(1).max(32).toUpperCase().optional().nullable(),
    coupon_code: z.string().trim().min(1).max(32).toUpperCase().optional().nullable(),
    /* Row 28: the wallet toggle is part of the quote's inputs. The RPC's
       total depends on it (p_use_wallet), so the preview must price the
       same flag the order will carry — not always assume coins applied
       (which made the screen subtract them a second time). */
    use_wallet: z.boolean().optional().default(false),
    items: z
      .array(
        z.object({
          product_id: z.string().uuid(),
          quantity: z.number().int().min(1).max(50),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine(
    (data) =>
      Boolean(data.address_id) || (typeof data.lat === 'number' && typeof data.lng === 'number'),
    {
      message: 'Either address_id or both lat and lng coordinates are required',
      path: ['address_id'],
    },
  );

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function jsonError(
  status: number,
  code: string,
  message: string,
  requestId: string,
  details?: Record<string, unknown>,
): Response {
  return jsonResponse(status, {
    error: {
      code,
      message,
      ...(details ? { details } : {}),
      request_id: requestId,
    },
  });
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isPointInPolygon(lat: number, lng: number, geojson: Record<string, unknown>): boolean {
  const coords = geojson?.coordinates;
  if (!Array.isArray(coords) || !Array.isArray(coords[0])) return false;
  const ring = coords[0] as [number, number][];
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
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

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) {
    return jsonError(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }
  const userId = authData.user.id;

  // CR-W19r2: stream the body through a byte counter — the limit applies
  // BEFORE the full body is buffered; counts BYTES, not UTF-16 units.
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
        if (totalBytes > 200_000) {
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

  const parsed = cartPreviewRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid cart preview payload', requestId, {
      issues: parsed.error.flatten().fieldErrors,
    });
  }

  const payload = parsed.data;
  const promoCode = payload.promo_code ?? payload.coupon_code ?? null;
  const adminClient = createClient(supabaseUrl, serviceKey);
  /* S-5/H-6: per-user DB rate limit before any heavy work. check_rate_limit
     is authoritative; a transient error fails open (mirrors zaffy-ai-assistant). */
  const { data: rlAllowed, error: rlError } = await adminClient.rpc('check_rate_limit', {
    p_key: `cart-preview:${userId}`,
    p_max: 60,
    p_window_sec: 60,
  });
  if (!rlError && rlAllowed === false) {
    return jsonError(429, 'RATE_LIMITED', 'Too many price checks. Try again shortly.', requestId, {
      'Retry-After': '60',
    });
  }

  // 1. Resolve coordinates from address_id or explicit lat/lng
  let deliveryLat = payload.lat ?? null;
  let deliveryLng = payload.lng ?? null;

  if (payload.address_id) {
    const { data: addr, error: addrErr } = await adminClient
      .from('addresses')
      .select('id, user_id, lat, lng')
      .eq('id', payload.address_id)
      .eq('user_id', userId)
      .maybeSingle();

    if (addrErr || !addr) {
      return jsonError(404, 'NOT_FOUND', 'Delivery address not found', requestId);
    }
    deliveryLat = addr.lat;
    deliveryLng = addr.lng;
  }

  if (deliveryLat === null || deliveryLng === null) {
    return jsonError(
      400,
      'VALIDATION_ERROR',
      'Delivery coordinates could not be resolved',
      requestId,
    );
  }

  // 2. Fetch store and its service_zone
  const { data: store, error: storeErr } = await adminClient
    .from('stores')
    .select('id, name, service_zone_id, is_active, is_open, min_order_paise, fulfillment_type')
    .eq('id', payload.store_id)
    .maybeSingle();

  if (storeErr || !store) {
    return jsonError(404, 'NOT_FOUND', 'Store not found', requestId);
  }
  if (!store.is_active || !store.is_open) {
    return jsonError(
      422,
      'OUT_OF_SERVICE_ZONE',
      'Store is currently closed or inactive',
      requestId,
    );
  }

  const { data: zone, error: zoneErr } = await adminClient
    .from('service_zones')
    /* `*` rather than a column list: 209 added mid_delivery_fee_paise and
       free_delivery_threshold2_paise, and this function deploys on its own
       clock — before the migration lands, naming the columns would 400 the
       whole preview. After it lands they arrive with everything else. */
    .select('*')
    .eq('id', store.service_zone_id)
    .maybeSingle();

  if (zoneErr || !zone || !zone.is_active) {
    return jsonError(422, 'OUT_OF_SERVICE_ZONE', 'Service zone is inactive', requestId);
  }

  // Service hours (doc): 06:00-21:00 IST; Zone-B night extension till night_close_time
  // applies only to dark_store (kwick) fulfillment. Mirror of orders_service_hours_guard.
  const toMinutes = (t: string | null): number | null => {
    if (!t) return null;
    const [h, m] = t.split(':');
    return Number(h) * 60 + Number(m);
  };
  const istNow = new Date(Date.now() + 330 * 60 * 1000); // UTC+5:30
  const nowMin = istNow.getUTCHours() * 60 + istNow.getUTCMinutes();
  const openMin = toMinutes(zone.service_open_time) ?? 6 * 60;
  const closeMin = toMinutes(zone.service_close_time) ?? 21 * 60;
  const nightMin = toMinutes(zone.night_close_time ?? null);
  const withinHours =
    (nowMin >= openMin && nowMin < closeMin) ||
    (nightMin !== null &&
      store.fulfillment_type === 'dark_store' &&
      (nowMin >= openMin || nowMin < nightMin));
  if (!withinHours) {
    return jsonError(
      422,
      'STORE_CLOSED',
      'Store is currently outside service hours (IST ' +
        zone.service_open_time +
        ' to ' +
        zone.service_close_time +
        ')',
      requestId,
    );
  }

  const inPolygon =
    zone.geojson_polygon && typeof zone.geojson_polygon === 'object'
      ? isPointInPolygon(deliveryLat, deliveryLng, zone.geojson_polygon as Record<string, unknown>)
      : false;
  const distanceMeters = haversineMeters(
    deliveryLat,
    deliveryLng,
    zone.center_lat,
    zone.center_lng,
  );
  const serviceable = zone.geojson_polygon ? inPolygon : distanceMeters <= zone.radius_meters;

  if (!serviceable) {
    return jsonError(
      422,
      'OUT_OF_SERVICE_ZONE',
      'Delivery location is outside the store service zone',
      requestId,
      {
        zone_id: zone.id,
        zone_name: zone.name,
        distance_meters: Math.round(distanceMeters),
      },
    );
  }

  // 3. Fetch live store_products, products, and inventory.available_to_sell
  const productIds = [...new Set(payload.items.map((item) => item.product_id))];
  const { data: storeProducts, error: spErr } = await adminClient
    .from('store_products')
    .select(
      `
      id,
      product_id,
      mrp_paise,
      selling_price_paise,
      max_qty_per_order,
      is_available,
      products!inner (
        id,
        name,
        unit_label,
        gst_bps,
        is_active
      ),
      inventory!inner (
        available_to_sell
      )
    `,
    )
    .eq('store_id', payload.store_id)
    .in('product_id', productIds);

  if (spErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Failed to load store inventory', requestId);
  }

  type StoreProductRow = {
    id: string;
    product_id: string;
    mrp_paise: number;
    selling_price_paise: number;
    max_qty_per_order: number;
    is_available: boolean;
    products: {
      id: string;
      name: string;
      unit_label: string;
      gst_bps: number;
      is_active: boolean;
    };
    inventory: { available_to_sell: number } | { available_to_sell: number }[];
  };

  const spMap = new Map<string, StoreProductRow>();
  for (const row of (storeProducts ?? []) as unknown as StoreProductRow[]) {
    spMap.set(row.product_id, row);
  }

  if (spMap.size !== productIds.length) {
    return jsonError(
      404,
      'NOT_FOUND',
      'One or more products were not found in this store',
      requestId,
    );
  }

  let subtotalPaise = 0;
  let taxPaise = 0;
  let allItemsAvailable = true;

  const previewItems = payload.items.map((item) => {
    const sp = spMap.get(item.product_id)!;
    const inv = Array.isArray(sp.inventory) ? sp.inventory[0] : sp.inventory;
    const availableToSell = inv?.available_to_sell ?? 0;
    const inStock =
      sp.is_available &&
      sp.products.is_active &&
      availableToSell >= item.quantity &&
      item.quantity <= sp.max_qty_per_order;

    if (!inStock) allItemsAvailable = false;

    const lineTotalPaise = sp.selling_price_paise * item.quantity;
    const lineTaxPaise = Math.round(
      (lineTotalPaise * sp.products.gst_bps) / (10000 + sp.products.gst_bps),
    );

    subtotalPaise += lineTotalPaise;
    taxPaise += lineTaxPaise;

    return {
      product_id: sp.product_id,
      store_product_id: sp.id,
      name: sp.products.name,
      unit_label: sp.products.unit_label,
      quantity: item.quantity,
      mrp_paise: sp.mrp_paise,
      unit_price_paise: sp.selling_price_paise,
      line_total_paise: lineTotalPaise,
      line_tax_paise: lineTaxPaise,
      available_to_sell: availableToSell,
      max_qty_per_order: sp.max_qty_per_order,
      in_stock: inStock,
    };
  });

  /*
   * Delivery fee and handling fee are computed AFTER the promo, not before.
   *
   * ── THE BUG THIS FIXES ───────────────────────────────────────────────────────
   * This function used to compare the RAW subtotal against
   * `free_delivery_threshold_paise`. `create_checkout_order` compares
   * `v_payable_products` — subtotal MINUS the coupon minus wallet spend. The two
   * disagreed the moment a coupon applied:
   *
   *   ₹199 cart, ₹50 coupon
   *     preview : 199 >= 199  → free delivery shown
   *     checkout: 149 >= 199  → ₹30 charged
   *
   * The customer confirms one number and is charged another. Free delivery is a
   * benefit measured on what the customer actually pays for products, so the
   * preview now uses the same basis. Fees are still never paid with wallet coins —
   * `payableProductsPaise` excludes only the product-side discount, exactly as the
   * RPC's `v_payable_products` does.
   */

  // 5. Validate optional promo_code against promotions table
  let discountPaise = 0;
  let couponApplied = false;
  let promoFreeDelivery = false;
  let promoError: string | null = null;
  /* Row 28: WELCOMEFREE waives the delivery fee (154, inside
     compute_checkout_pricing). The preview used to price the fee as if
     the code only discounted products, so the shown total stayed higher
     than the charged one. */
  let freeDeliveryWaived = false;

  if (promoCode) {
    const nowIso = new Date().toISOString();

    /*
     * Welcome campaign gate.
     *
     * The three welcome codes are not ordinary coupons — they are one campaign
     * with three faces, and the founder's rules cannot be expressed by the
     * `promotions` row:
     *
     *   • first order only      → has this customer ordered at all?
     *   • brand new customers   → same question, same answer
     *   • one offer for life    → has this customer redeemed ANY welcome code?
     *
     * That last one is why the redemption ledger is keyed on the *campaign*
     * rather than the code. Without it a customer could take ₹30 off, then ₹50,
     * then free delivery — the campaign would pay three times to one person.
     *
     * The client's copy of these rules is marketing text. A modified app can
     * claim an offer is available; this cannot. Fail closed: an error reading
     * either table refuses the discount rather than granting it.
     */
    if (WELCOME_CAMPAIGN_CODES.has(promoCode.toUpperCase())) {
      // One call, so the rule is not restated here and in the order write. The
      // function returns `{eligible, reason}`; `reason` is one of
      // campaign_inactive / not_first_order / already_redeemed / no_customer.
      const { data: gate, error: gateError } = await adminClient.rpc('welcome_offer_eligible', {
        p_customer: userId,
      });

      if (gateError) {
        // Cannot verify → do not grant.
        promoError = 'Could not verify your offer eligibility. Please try again.';
      } else if (!gate?.eligible) {
        promoError =
          gate?.reason === 'already_redeemed'
            ? 'You have already used a welcome offer — only one can be used per customer, ever.'
            : 'Welcome offers are only for your first Zaff-It order.';
      }
    }

    // A refusal above still lets the rest of the preview run: the customer keeps
    // their store, fees, wallet and totals; only the discount is held at zero.
    const { data: promo } = promoError
      ? { data: null }
      : await adminClient
          .from('promotions')
          .select(
            'id, code, discount_type, discount_value, max_discount_paise, min_order_paise, service_zone_id, store_id, usage_limit, used_count, starts_at, ends_at, is_active',
          )
          .ilike('code', promoCode)
          .eq('is_active', true)
          .lte('starts_at', nowIso)
          .gte('ends_at', nowIso)
          .maybeSingle();

    if (promoError) {
      // Already refused — nothing more to price.
    } else if (!promo) {
      promoError = 'Invalid or expired promo code';
    } else if (promo.usage_limit !== null && promo.used_count >= promo.usage_limit) {
      promoError = 'Promo code usage limit reached';
    } else if (promo.service_zone_id && promo.service_zone_id !== zone.id) {
      promoError = 'Promo code is not valid in this service zone';
    } else if (promo.store_id && promo.store_id !== store.id) {
      promoError = 'Promo code is not valid for this store';
    } else if (subtotalPaise < promo.min_order_paise) {
      promoError = `Minimum order of ${promo.min_order_paise} paise required`;
    } else {
      if (promo.discount_type === 'flat_paise') {
        discountPaise = promo.discount_value;
      } else if (promo.discount_type === 'free_delivery') {
        /* 209: the benefit is the fee, waived below — never a discount on
           goods, so `discount_paise` stays 0 exactly as the RPC prices it. */
        discountPaise = 0;
        promoFreeDelivery = true;
      } else {
        discountPaise = Math.floor((subtotalPaise * promo.discount_value) / 10000);
        if (promo.max_discount_paise !== null) {
          discountPaise = Math.min(discountPaise, promo.max_discount_paise);
        }
      }
      discountPaise = Math.min(discountPaise, subtotalPaise);
      couponApplied = true;
      if (WELCOME_CAMPAIGN_CODES.has(promoCode.toUpperCase())) {
        const { data: codeRow } = await adminClient
          .from('promo_campaign_codes')
          .select('benefit_kind')
          .ilike('code', promoCode)
          .maybeSingle();
        if (codeRow?.benefit_kind === 'free_delivery') freeDeliveryWaived = true;
      }
    }
  }

  /*
   * W6 wallet preview (10 coins = Rs1): usable <= 10% of product value, fees never
   * wallet-paid. Moved ABOVE the fee calculation: `create_checkout_order` subtracts
   * wallet spend before comparing against the free-delivery threshold, so the preview
   * has to know the wallet amount before it can price delivery.
   */
  /*
   * Funded-aware, as of 090.
   *
   * The preview used to compute `min(balance, 10% of subtotal)` itself and
   * `create_checkout_order` computed the same expression independently. Two
   * implementations of one money rule diverge eventually, and the failure is a
   * customer seeing a discount at checkout that the server then refuses.
   *
   * `zaffcoin_redemption_quote` is now the single implementation of
   * `R = min(C x 0.10, W, F, S)`. The preview calls it and renders the answer;
   * the quote also carries the four terms, so the screen can say which one bound.
   */
  let walletBalanceCoins = 0;
  let walletUsableCoins = 0;
  let walletQuote: Record<string, unknown> | null = null;
  try {
    const { data: bal } = await adminClient.rpc('wallet_spendable', { p_user_id: userId });
    walletBalanceCoins = Math.trunc(Number(bal ?? 0));

    const { data: quote } = await adminClient.rpc('zaffcoin_redemption_quote', {
      p_user_id: userId,
      p_cart_paise: subtotalPaise,
      p_coupon_paise: discountPaise,
    });
    if (quote && typeof quote === 'object') {
      walletQuote = quote as Record<string, unknown>;
      walletUsableCoins = Math.trunc(Number(walletQuote.coins ?? 0));
    }
  } catch {
    /*
     * Fall back to zero, not to the old formula. A preview that shows a discount
     * the ledger cannot honour is worse than a preview that shows none: the
     * checkout re-quotes anyway, and the customer sees the correct number one
     * screen later rather than a number that disappears.
     */
    walletBalanceCoins = walletBalanceCoins || 0;
    walletUsableCoins = 0;
  }
  const useWallet = payload.use_wallet === true;
  const walletDiscountPreviewPaise = useWallet ? walletUsableCoins * 10 : 0;

  /* Row 28: Pro = free delivery + free handling (154's v_is_pro). The preview
     used to charge both fees to Pro customers the RPC would never charge. */
  const { data: proRows } = await adminClient
    .from('pro_memberships')
    .select('id')
    .eq('user_id', userId)
    .eq('plan', 'customer')
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
    .limit(1);
  const isPro = Array.isArray(proRows) && proRows.length > 0;

  /*
   * Fee basis. `create_checkout_order` computes `v_payable_products :=
   * subtotal - discount - wallet_discount` and compares THAT against the free-delivery
   * threshold. Wallet coins are capped at 10% of product value, so they can flip the
   * threshold too — including them here keeps the preview on the same basis.
   */
  const payableProductsPaise = Math.max(
    0,
    subtotalPaise - discountPaise - walletDiscountPreviewPaise,
  );

  // 4. Delivery fee — 243's flat three-tier rule on PAYABLE products (free at >= ₹299,
  //    ₹15 at >= ₹199, ₹30 below), waived for Pro or a free_delivery promo, mirroring
  //    compute_checkout_pricing's branch order. Distance no longer prices the fee; the
  //    10 km range check in the RPC still does serviceability. A zone row without the
  //    tier columns keeps the old two-step rule, so the preview never breaks carts
  //    before 243 lands.
  const hasTiers = typeof zone.free_delivery_threshold2_paise === 'number';
  let deliveryFeePaise =
    isPro || freeDeliveryWaived || zone.launch_free_delivery
      ? 0
      : hasTiers
        ? payableProductsPaise >= zone.free_delivery_threshold2_paise
          ? 0
          : payableProductsPaise >= zone.free_delivery_threshold_paise
            ? zone.mid_delivery_fee_paise
            : zone.base_delivery_fee_paise
        : payableProductsPaise >= zone.free_delivery_threshold_paise
          ? 0
          : zone.base_delivery_fee_paise;

  if (couponApplied && promoFreeDelivery) {
    deliveryFeePaise = 0;
  }

  // Handling fee — doc §6: ₹5 (cart < ₹199) · ₹10 (cart >= ₹199). The RPC measures
  // this on the raw subtotal, so the preview does too.
  const handlingFeePaise = isPro ? 0 : subtotalPaise < 19900 ? 500 : 1000;

  /*
   * The RPC adds tax AFTER the discount, so the preview must not add it before.
   * `total = subtotal - discount - wallet + delivery + handling + tax`.
   * (Tax is already inside the selling price — it is extracted, not added on top —
   *  so it is reported for the invoice, not summed into the payable here. The RPC's
   *  total is subtotal + delivery + handling - discount; this mirrors it exactly.)
   */
  const totalPaise = Math.max(
    0,
    subtotalPaise +
      deliveryFeePaise +
      handlingFeePaise -
      discountPaise -
      walletDiscountPreviewPaise,
  );

  /*
   * 209: the launch offer, surfaced while its window is open. The app prints
   * the code near the promo input; when `ends_at` passes, the row stops
   * matching and the hint disappears on its own — the same clock that closes
   * the coupon. Only generic free_delivery promos live in `promotions` with
   * this type (WELCOMEFREE's row is the `coins`/0 placeholder), so this can
   * never offer a first-order-only welcome code here.
   */
  const { data: launchPromo } = await adminClient
    .from('promotions')
    .select('code')
    .eq('discount_type', 'free_delivery')
    .eq('is_active', true)
    .lte('starts_at', new Date().toISOString())
    .gt('ends_at', new Date().toISOString())
    .limit(1)
    .maybeSingle();

  return jsonResponse(200, {
    launch_coupon: launchPromo?.code ?? null,
    store_id: store.id,
    serviceable: true,
    zone: {
      id: zone.id,
      code: zone.code,
      name: zone.name,
      free_delivery_threshold_paise: zone.free_delivery_threshold_paise,
      free_delivery_threshold2_paise: zone.free_delivery_threshold2_paise ?? null,
      mid_delivery_fee_paise: zone.mid_delivery_fee_paise ?? null,
      launch_free_delivery: zone.launch_free_delivery,
      service_open_time: zone.service_open_time,
      service_close_time: zone.service_close_time,
      night_close_time: zone.night_close_time,
    },
    items: previewItems,
    all_items_available: allItemsAvailable,
    meets_min_order: subtotalPaise >= store.min_order_paise,
    min_order_paise: store.min_order_paise,
    subtotal_paise: subtotalPaise,
    delivery_fee_paise: deliveryFeePaise,
    handling_fee_paise: handlingFeePaise,
    discount_paise: discountPaise,
    tax_paise: taxPaise,
    total_paise: totalPaise,
    grand_total_paise: totalPaise,
    delivery_distance_meters: Math.round(distanceMeters),
    wallet: {
      balance_coins: walletBalanceCoins,
      usable_coins: walletUsableCoins,
      usable_paise: walletUsableCoins * 10,
      /*
       * Why `usable_coins` is what it is. Null when the quote failed — the screen
       * then says nothing rather than inventing a reason.
       */
      limits: walletQuote?.limits ?? null,
      reason: walletQuote?.reason ?? null,
    },
    promo_code: promoCode,
    coupon_applied: couponApplied,
    ...(promoError ? { promo_error: promoError } : {}),
  });
});
