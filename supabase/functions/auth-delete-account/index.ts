import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
};

const TERMINAL_ORDER_STATUSES = ['delivered', 'cancelled', 'refunded'];
const TERMINAL_DELIVERY_STATUSES = ['delivered', 'failed', 'cancelled'];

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

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
  if (req.method !== 'POST' && req.method !== 'DELETE') {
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

  const adminClient = createClient(supabaseUrl, serviceKey);

  /* Per-user sliding window, the same fail-CLOSED shape every money path uses:
   * the request proceeds only on an explicit `true`, and a limiter that cannot
   * answer is a 503 rather than an unpaid-for open door. */
  const { data: rlAllowed, error: rlErr } = await adminClient.rpc('check_rate_limit', {
    p_key: `account-delete:${userId}`,
    p_max: 5,
    p_window_sec: 3600,
  });
  if (rlErr) {
    return jsonError(
      503,
      'RATE_LIMIT_UNAVAILABLE',
      'Rate limiter unreachable — thodi der baad try karein',
      requestId,
    );
  }
  if (rlAllowed !== true) {
    return jsonError(
      429,
      'RATE_LIMITED',
      'Too many requests — thodi der baad try karein',
      requestId,
    );
  }

  // 1. Block deletion if user has active non-terminal customer orders
  const { data: activeOrders, error: ordersErr } = await adminClient
    .from('orders')
    .select('id, order_number, status')
    .eq('customer_id', userId)
    .not('status', 'in', `(${TERMINAL_ORDER_STATUSES.join(',')})`);

  if (ordersErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Failed to verify active orders', requestId);
  }

  if (activeOrders && activeOrders.length > 0) {
    return jsonError(
      409,
      'VALIDATION_ERROR',
      'Cannot delete account while you have active non-terminal orders',
      requestId,
      {
        active_order_count: activeOrders.length,
        active_order_numbers: activeOrders.map((o: { order_number: string }) => o.order_number),
      },
    );
  }

  // Also block if user is a rider with active delivery tasks
  const { data: activeTasks, error: tasksErr } = await adminClient
    .from('delivery_tasks')
    .select('id, order_id, status')
    .eq('rider_id', userId)
    .not('status', 'in', `(${TERMINAL_DELIVERY_STATUSES.join(',')})`);

  if (tasksErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Failed to verify active delivery tasks', requestId);
  }

  if (activeTasks && activeTasks.length > 0) {
    return jsonError(
      409,
      'VALIDATION_ERROR',
      'Cannot delete account while you have active delivery tasks',
      requestId,
      { active_delivery_count: activeTasks.length },
    );
  }

  // EXTAUDIT-4 fix: preflight restrictive references BEFORE mutating anything.
  // orders/payments reference profiles with ON DELETE RESTRICT — a hard
  // auth-user delete fails for anyone with financial history, leaving a
  // partially anonymized account. With history: retention path (anonymize +
  // scramble credentials + ban). Without: hard delete.
  //
  // Row 22 (2026-12-22 scan): the preflight only knew orders/payments. A
  // customer with a ReUse deal (179: buyer/seller RESTRICT auth.users) or a
  // home-service request (033 service_requests/laundry_orders RESTRICT) took
  // the hard-delete path, failed at deleteUser AFTER addresses/profile were
  // wiped, and every retry failed the same way. Preflight must cover every
  // table whose FK to the user is RESTRICT (or NO ACTION), so those accounts
  // take the retention path instead.
  const anonymizedAt = new Date().toISOString();
  const RETENTION_REFS: Array<[string, string]> = [
    ['orders', 'customer_id'],
    ['payments', 'customer_id'],
    ['reuse_deals', 'buyer_id'],
    ['reuse_deals', 'seller_id'],
    ['service_requests', 'customer_id'],
    ['service_quotes', 'provider_id'],
    ['laundry_orders', 'customer_id'],
    ['rider_cod_deposits', 'rider_id'],
  ];
  const refChecks = await Promise.all(
    RETENTION_REFS.map(([table, column]) =>
      adminClient.from(table).select('id').eq(column, userId).limit(1),
    ),
  );
  if (refChecks.some((c) => c.error)) {
    return jsonError(500, 'INTERNAL_ERROR', 'Retention preflight failed', requestId);
  }
  const hasFinancialHistory = refChecks.some((c) => (c.data?.length ?? 0) > 0);

  // 1b. A shop owner deleting their account must not leave the shop open and
  // active with nobody owning it (merchants.owner_user_id is SET NULL on
  // profile delete, 001:91). Close owned stores first — idempotent on retry,
  // and done on BOTH paths: a banned retained owner must not keep trading.
  const { data: ownedMerchants, error: merchErr } = await adminClient
    .from('merchants')
    .select('id')
    .eq('owner_user_id', userId);
  if (merchErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Failed to verify owned shops', requestId);
  }
  let storesClosed = 0;
  const ownedMerchantIds = (ownedMerchants ?? []).map((m: { id: string }) => m.id);
  if (ownedMerchantIds.length > 0) {
    const { data: closedStores, error: closeErr } = await adminClient
      .from('stores')
      .update({ is_active: false, is_open: false })
      .in('merchant_id', ownedMerchantIds)
      .select('id');
    if (closeErr) {
      return jsonError(500, 'INTERNAL_ERROR', 'Failed to close owned shops', requestId);
    }
    storesClosed = closedStores?.length ?? 0;
  }

  // 2. Remove saved addresses FIRST (error-checked; nothing anonymized yet)
  const { error: addrErr } = await adminClient.from('addresses').delete().eq('user_id', userId);
  if (addrErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Failed to remove saved addresses', requestId);
  }

  // 3. Anonymize profile PII (error-checked)
  const { error: profileErr } = await adminClient
    .from('profiles')
    .update({
      full_name: 'Deleted User',
      phone: null,
      email: null,
      avatar_url: null,
      is_active: false,
    })
    .eq('id', userId);

  if (profileErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Failed to anonymize profile PII', requestId);
  }

  // 4. Record audit log prior to auth-user deletion / retention (checked)
  const { error: auditErr } = await adminClient.from('audit_logs').insert({
    actor_id: userId,
    actor_role: 'customer',
    action: 'account.delete',
    entity_type: 'profiles',
    entity_id: userId,
    old_data: null,
    new_data: {
      anonymized: true,
      is_active: false,
      retained: hasFinancialHistory,
      stores_closed: storesClosed,
    },
    metadata: { request_id: requestId, deleted_at: anonymizedAt },
  });
  if (auditErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Failed to record deletion audit', requestId);
  }

  if (hasFinancialHistory) {
    // Retention path: financial records survive (compliance) while the
    // identity dies — scramble login identity + ban. Live sessions expire at
    // most jwt_exp (1h) later; refresh is blocked by the ban.
    const { error: banErr } = await adminClient.auth.admin.updateUserById(userId, {
      email: `deleted+${userId}@zaff-deleted.invalid`,
      email_confirm: true,
      phone: `+9100${Math.floor(Math.random() * 1e9)}`,
      ban_duration: '876000h',
    });
    if (banErr) {
      return jsonError(
        500,
        'INTERNAL_ERROR',
        banErr.message ?? 'Failed to disable auth user',
        requestId,
      );
    }
    return jsonResponse(200, {
      status: 'anonymized_retained',
      user_id: userId,
      deleted_at: anonymizedAt,
    });
  }

  // 4. Delete auth user via service_role admin client
  const { error: deleteErr } = await adminClient.auth.admin.deleteUser(userId);
  if (deleteErr) {
    return jsonError(
      500,
      'INTERNAL_ERROR',
      deleteErr.message ?? 'Failed to delete auth user',
      requestId,
    );
  }

  return jsonResponse(200, {
    status: 'deleted',
    user_id: userId,
    deleted_at: anonymizedAt,
  });
});
