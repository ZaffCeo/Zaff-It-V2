import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { createLogger } from '../_shared/log.ts';
import { z } from 'npm:zod@^4.6.7';

/* Module-level: these lines are about a background job or a helper, not one
 * request, so they share the isolate's id instead of inventing one per line. */
const log = createLogger({ fn: 'order-lifecycle' });

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, idempotency-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type OrderStatus =
  | 'created'
  | 'payment_pending'
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'rider_assigned'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'refund_pending'
  | 'refunded';

const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  created: ['payment_pending', 'placed', 'cancelled'],
  payment_pending: ['placed', 'cancelled'],
  placed: ['accepted', 'cancelled', 'refund_pending'],
  accepted: ['preparing', 'cancelled', 'refund_pending'],
  preparing: ['ready_for_pickup', 'cancelled', 'refund_pending'],
  ready_for_pickup: ['rider_assigned', 'picked_up', 'cancelled', 'refund_pending'],
  rider_assigned: ['picked_up', 'cancelled', 'refund_pending'],
  picked_up: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
  delivered: ['refund_pending'],
  cancelled: ['refund_pending'],
  refund_pending: ['refunded'],
  refunded: [],
};

function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

const lifecycleSchema = z.discriminatedUnion('action', [
  // Merchant actions
  z.object({ action: z.literal('accept'), order_id: z.string().uuid() }),
  z.object({
    action: z.literal('reject'),
    order_id: z.string().uuid(),
    reason: z.string().trim().min(3).max(250),
  }),
  z.object({ action: z.literal('preparing'), order_id: z.string().uuid() }),
  z.object({ action: z.literal('ready_for_pickup'), order_id: z.string().uuid() }),
  // Rider actions
  z.object({ action: z.literal('assign'), order_id: z.string().uuid() }),
  z.object({ action: z.literal('admin_reassign'), order_id: z.string().uuid() }),
  z.object({ action: z.literal('picked_up'), order_id: z.string().uuid() }),
  z.object({ action: z.literal('out_for_delivery'), order_id: z.string().uuid() }),
  /*
   * A rider reporting a failed attempt. This action did not exist: `delivery_tasks`
   * has allowed status 'failed' since migration 001 and nothing ever wrote it, so an
   * order could be picked up and then never resolve. The reason set is validated
   * here for a clear error, and again in the database (which also decides who is
   * responsible — never the client).
   */
  z.object({
    action: z.literal('record_failure'),
    order_id: z.string().uuid(),
    reason: z.enum([
      'customer_refused',
      'customer_unreachable',
      'wrong_address',
      'customer_requested_reschedule',
      'merchant_stock_unavailable',
      'merchant_preparation_failure',
      'rider_failed_to_attempt',
      'vehicle_breakdown',
      'technical_failure',
      'other_verified_operational',
    ]),
    detail: z.string().trim().max(500).optional(),
    evidence: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    action: z.literal('delivered'),
    order_id: z.string().uuid(),
    otp: z
      .string()
      .trim()
      .regex(/^[0-9]{4}$/, '4-digit handover OTP is required'),
    /* Legacy assertion kept for old app builds; the amount below is authoritative. */
    cod_cash_collected: z.boolean().optional(),
    cash_collected_paise: z.number().int().nonnegative().optional(),
    shortfall_reason: z
      .enum(['customer_short_cash', 'customer_refused_balance', 'rider_accepted_partial', 'other'])
      .optional(),
  }),
  // Customer actions
  z.object({
    action: z.literal('cancel'),
    order_id: z.string().uuid(),
    reason: z.string().trim().min(3).max(250).optional(),
  }),
  z.object({
    action: z.literal('create_support_ticket'),
    order_id: z.string().uuid().optional().nullable(),
    category: z.enum([
      'order_issue',
      'payment_refund',
      'missing_item',
      'delivery_delay',
      'account_privacy',
      'other',
    ]),
    subject: z.string().trim().min(3).max(160),
    description: z.string().trim().min(10).max(2000),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).optional().default('normal'),
  }),
]);

/** Permissive service-role client type. `ReturnType<typeof createClient>` resolves the
 * schema generics to `never` (which also makes `.insert([...])` infer `never[]`), and the
 * concrete instance is `SupabaseClient<any, "public", "public", any, any>` — neither is
 * assignable to the other. This keeps `deno check` honest without the old CI exemption. */
type AdminClient = SupabaseClient<any, any, any>;

// ---------------------------------------------------------------------------
// Event-driven in-app notifications (migration 009.notifications).
// Fire-and-forget: a failed insert must never block an order transition.
// ---------------------------------------------------------------------------
const STATUS_NOTIFY: Partial<Record<OrderStatus, { title: string; body: string }>> = {
  accepted: { title: 'Order accept ho gaya', body: 'Dukaan aapka order taiyar kar rahi hai.' },
  preparing: { title: 'Order ban raha hai', body: 'Fresh taiyari chal rahi hai.' },
  ready_for_pickup: { title: 'Order ready ho gaya', body: 'Rider assign kiya ja raha hai.' },
  rider_assigned: {
    title: 'Rider assign ho gaya',
    body: 'Rider store pahunch kar order lekar niklega.',
  },
  picked_up: { title: 'Order pick ho gaya', body: 'Aapka order raaste me hai.' },
  out_for_delivery: { title: 'Aapke paas aa raha hai', body: 'Rider jaldi hi pahunchega.' },
  delivered: {
    title: 'Order deliver ho gaya',
    body: 'Z-Coins wallet me mil gaye. Rate karna na bhulein!',
  },
};

async function notifyCustomer(
  adminClient: AdminClient,
  customerId: string,
  status: OrderStatus,
  orderNumber: string,
  orderId: string,
): Promise<void> {
  const copy = STATUS_NOTIFY[status];
  if (!copy) return;
  try {
    await adminClient.from('notifications').insert({
      user_id: customerId,
      kind: 'order',
      title: copy.title,
      body: copy.body,
      data: {
        order_id: orderId,
        order_number: orderNumber,
        status,
        event: status,
        screen: 'OrderTracking',
      },
    });
  } catch {
    // notification failures are non-fatal (includes unique idx collisions on cancelled)
  }
}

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

function generateFourDigitOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(1000 + (arr[0] % 9000));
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
  const actorId = authData.user.id;

  let rawBody: unknown;
  try {
    const text = await req.text();
    /* S-5: cap the body before parsing. Lifecycle payloads are a few hundred
       bytes; anything past 64 KB is not a lifecycle action. */
    if (new TextEncoder().encode(text).length > 65536) {
      return jsonError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large', requestId);
    }
    rawBody = JSON.parse(text);
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  const parsed = lifecycleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid order lifecycle payload', requestId, {
      issues: parsed.error.flatten().fieldErrors,
    });
  }

  const payload = parsed.data;
  const adminClient = createClient(supabaseUrl, serviceKey);
  /* S-5/H-6: per-user DB rate limit before any heavy work. check_rate_limit
     is authoritative; a transient error fails open (mirrors zaffy-ai-assistant). */
  const { data: rlAllowed, error: rlError } = await adminClient.rpc('check_rate_limit', {
    p_key: `lifecycle:${actorId}`,
    p_max: 30,
    p_window_sec: 60,
  });
  if (!rlError && rlAllowed === false) {
    return jsonError(429, 'RATE_LIMITED', 'Too many order updates. Try again shortly.', requestId, {
      'Retry-After': '60',
    });
  }

  // Fetch active user roles
  const { data: roleRows, error: rolesErr } = await adminClient
    .from('user_roles')
    .select('role')
    .eq('user_id', actorId)
    .eq('is_active', true);

  if (rolesErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Failed to verify user roles', requestId);
  }

  const roles = new Set((roleRows ?? []).map((r: { role: string }) => r.role));
  const isAdmin = roles.has('admin');

  // Any authenticated role: create_support_ticket (support is universal;
  // riders can fire SOS, merchants can open disputes)
  if (payload.action === 'create_support_ticket') {
    if (!roles.has('customer') && !roles.has('merchant') && !roles.has('rider') && !isAdmin) {
      return jsonError(403, 'FORBIDDEN', 'Sign in to create a support ticket', requestId);
    }

    if (payload.order_id) {
      const { data: ord } = await adminClient
        .from('orders')
        .select('id, customer_id')
        .eq('id', payload.order_id)
        .maybeSingle();
      if (!ord) {
        return jsonError(404, 'NOT_FOUND', 'Referenced order not found', requestId);
      }
      if (!isAdmin && ord.customer_id !== actorId) {
        return jsonError(
          403,
          'FORBIDDEN',
          'You can only create tickets for your own orders',
          requestId,
        );
      }
    }

    const ticketNumber = `TKT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
      .randomUUID()
      .slice(0, 6)
      .toUpperCase()}`;

    const { data: ticket, error: ticketErr } = await adminClient
      .from('support_tickets')
      .insert({
        ticket_number: ticketNumber,
        user_id: actorId,
        order_id: payload.order_id ?? null,
        category: payload.category,
        subject: payload.subject,
        description: payload.description,
        priority: payload.priority,
        status: 'open',
      })
      .select('id, ticket_number, status, priority, created_at')
      .single();

    if (ticketErr || !ticket) {
      return jsonError(
        500,
        'INTERNAL_ERROR',
        ticketErr?.message ?? 'Failed to create ticket',
        requestId,
      );
    }

    await adminClient.from('audit_logs').insert({
      actor_id: actorId,
      actor_role: isAdmin ? 'admin' : 'customer',
      action: 'support_ticket.create',
      entity_type: 'support_tickets',
      entity_id: ticket.id,
      old_data: null,
      new_data: {
        ticket_number: ticket.ticket_number,
        category: payload.category,
        order_id: payload.order_id ?? null,
      },
      metadata: { request_id: requestId },
    });

    return jsonResponse(201, ticket);
  }

  // All remaining actions operate on an order
  const { data: order, error: orderErr } = await adminClient
    .from('orders')
    .select('id, order_number, customer_id, store_id, status, payment_method, total_paise')
    .eq('id', payload.order_id)
    .maybeSingle();

  if (orderErr || !order) {
    return jsonError(404, 'NOT_FOUND', 'Order not found', requestId);
  }

  const currentStatus = order.status as OrderStatus;
  const nowIso = new Date().toISOString();

  // Merchant actions
  if (
    payload.action === 'accept' ||
    payload.action === 'reject' ||
    payload.action === 'preparing' ||
    payload.action === 'ready_for_pickup'
  ) {
    if (!roles.has('merchant') && !isAdmin) {
      return jsonError(403, 'FORBIDDEN', 'Merchant role required', requestId);
    }

    if (!isAdmin) {
      const { data: store } = await adminClient
        .from('stores')
        .select('id, merchants!inner(owner_user_id)')
        .eq('id', order.store_id)
        .maybeSingle();

      const merchantInfo = store?.merchants as unknown as
        { owner_user_id: string | null } | { owner_user_id: string | null }[] | undefined;
      const ownerId = Array.isArray(merchantInfo)
        ? merchantInfo[0]?.owner_user_id
        : merchantInfo?.owner_user_id;

      if (!store || ownerId !== actorId) {
        return jsonError(403, 'FORBIDDEN', 'Not authorized for this store order', requestId);
      }
    }

    if (payload.action === 'reject') {
      if (!canTransitionOrderStatus(currentStatus, 'cancelled')) {
        return jsonError(
          400,
          'VALIDATION_ERROR',
          `Cannot reject order from status '${currentStatus}'`,
          requestId,
        );
      }

      const { data: cancelRes, error: cancelErr } = await userClient.rpc(
        'cancel_order_and_release_stock',
        {
          p_order_id: order.id,
          p_reason: payload.reason,
        },
      );

      if (cancelErr || !cancelRes) {
        return jsonError(
          400,
          'VALIDATION_ERROR',
          cancelErr?.message ?? 'Failed to reject order',
          requestId,
        );
      }

      await notifyCustomer(adminClient, order.customer_id, 'cancelled', order.order_number, order.id);
      return jsonResponse(200, {
        order_id: order.id,
        order_number: order.order_number,
        previous_status: currentStatus,
        status: cancelRes.status,
        updated_at: nowIso,
      });
    }

    const nextStatusMap: Record<'accept' | 'preparing' | 'ready_for_pickup', OrderStatus> = {
      accept: 'accepted',
      preparing: 'preparing',
      ready_for_pickup: 'ready_for_pickup',
    };
    const nextStatus = nextStatusMap[payload.action];

    if (!canTransitionOrderStatus(currentStatus, nextStatus)) {
      return jsonError(
        400,
        'VALIDATION_ERROR',
        `Invalid status transition from '${currentStatus}' to '${nextStatus}'`,
        requestId,
      );
    }

    const { error: updErr } = await adminClient
      .from('orders')
      .update({ status: nextStatus })
      .eq('id', order.id)
      .eq('status', currentStatus);

    if (updErr) {
      return jsonError(500, 'INTERNAL_ERROR', updErr.message, requestId);
    }

    if (nextStatus === 'ready_for_pickup') {
      const { data: existingTask } = await adminClient
        .from('delivery_tasks')
        .select('id')
        .eq('order_id', order.id)
        .maybeSingle();

      if (!existingTask) {
        const pickupOtp = generateFourDigitOtp();
        const deliveryOtp = generateFourDigitOtp();
        const { data: newTask, error: taskInsErr } = await adminClient
          .from('delivery_tasks')
          .insert({
            order_id: order.id,
            store_id: order.store_id,
            status: 'unassigned',
          })
          .select('id')
          .single();
        if (taskInsErr || !newTask) {
          return jsonError(500, 'INTERNAL_ERROR', 'Failed to create delivery task', requestId);
        }
        // OTP vault: deny-all RLS — never exposed to riders via PostgREST (AUD-CRIT-1/HIGH-2)
        const { error: otpInsErr } = await adminClient
          .from('delivery_handover_otps')
          .upsert(
            {
              task_id: newTask.id,
              pickup_otp: pickupOtp,
              delivery_otp: deliveryOtp,
              updated_at: nowIso,
            },
            { onConflict: 'task_id' },
          );
        if (otpInsErr) {
          return jsonError(500, 'INTERNAL_ERROR', 'Failed to store handover OTPs', requestId);
        }
        // P1 auto-assignment: best rider (least active load). Falls back to
        // manual assignment silently when no candidate / RPC unavailable.
        await adminClient.rpc('auto_assign_delivery_task', { p_task_id: newTask.id });
      } else {
        await adminClient.rpc('auto_assign_delivery_task', { p_task_id: existingTask.id });
      }
    }

    await notifyCustomer(adminClient, order.customer_id, nextStatus, order.order_number, order.id);

    await adminClient.from('audit_logs').insert({
      actor_id: actorId,
      actor_role: isAdmin ? 'admin' : 'merchant',
      action: `order.${payload.action}`,
      entity_type: 'orders',
      entity_id: order.id,
      old_data: { status: currentStatus },
      new_data: { status: nextStatus },
      metadata: { request_id: requestId },
    });

    return jsonResponse(200, {
      order_id: order.id,
      order_number: order.order_number,
      previous_status: currentStatus,
      status: nextStatus,
      updated_at: nowIso,
    });
  }

  if (payload.action === 'admin_reassign') {
    if (!isAdmin) {
      return jsonError(403, 'FORBIDDEN', 'Admin role required', requestId);
    }
    if (
      ['picked_up', 'out_for_delivery', 'delivered', 'cancelled', 'rejected', 'refunded'].includes(
        currentStatus,
      )
    ) {
      return jsonError(
        400,
        'VALIDATION_ERROR',
        `Cannot reassign order from status '${currentStatus}'`,
        requestId,
      );
    }

    const { data: existingTask, error: taskReadErr } = await adminClient
      .from('delivery_tasks')
      .select('id, rider_id, status')
      .eq('order_id', order.id)
      .maybeSingle();

    if (taskReadErr) {
      return jsonError(500, 'INTERNAL_ERROR', taskReadErr.message, requestId);
    }

    let targetTaskId: string;
    if (existingTask) {
      const { error: resetErr } = await adminClient
        .from('delivery_tasks')
        .update({ rider_id: null, status: 'unassigned', assigned_at: null })
        .eq('id', existingTask.id);
      if (resetErr) {
        return jsonError(500, 'INTERNAL_ERROR', resetErr.message, requestId);
      }
      targetTaskId = existingTask.id;
    } else {
      const pickupOtp = generateFourDigitOtp();
      const deliveryOtp = generateFourDigitOtp();
      const { data: newTask, error: taskInsErr } = await adminClient
        .from('delivery_tasks')
        .insert({
          order_id: order.id,
          store_id: order.store_id,
          status: 'unassigned',
        })
        .select('id')
        .single();
      if (taskInsErr || !newTask) {
        return jsonError(500, 'INTERNAL_ERROR', 'Failed to create delivery task', requestId);
      }
      const { error: otpInsErr } = await adminClient
        .from('delivery_handover_otps')
        .upsert(
          {
            task_id: newTask.id,
            pickup_otp: pickupOtp,
            delivery_otp: deliveryOtp,
            updated_at: nowIso,
          },
          { onConflict: 'task_id' },
        );
      if (otpInsErr) {
        return jsonError(500, 'INTERNAL_ERROR', 'Failed to store handover OTPs', requestId);
      }
      targetTaskId = newTask.id;
    }

    const { data: autoRes, error: autoErr } = await adminClient.rpc('auto_assign_delivery_task', {
      p_task_id: targetTaskId,
    });

    await adminClient.from('audit_logs').insert({
      actor_id: actorId,
      actor_role: 'admin',
      action: 'order.admin_reassign',
      entity_type: 'orders',
      entity_id: order.id,
      old_data: {
        status: currentStatus,
        rider_id: existingTask?.rider_id ?? null,
        task_status: existingTask?.status ?? null,
      },
      new_data: {
        task_id: targetTaskId,
        auto_assign_result: autoRes ?? null,
        auto_assign_error: autoErr?.message ?? null,
      },
      metadata: { request_id: requestId },
    });

    return jsonResponse(200, {
      ok: !autoErr,
      order_id: order.id,
      task_id: targetTaskId,
      result: autoRes ?? null,
    });
  }

  // Rider actions
  if (
    payload.action === 'assign' ||
    payload.action === 'picked_up' ||
    payload.action === 'out_for_delivery' ||
    payload.action === 'delivered' ||
    payload.action === 'record_failure'
  ) {
    if (!roles.has('rider') && !isAdmin) {
      return jsonError(403, 'FORBIDDEN', 'Rider role required', requestId);
    }

    const { data: task } = await adminClient
      .from('delivery_tasks')
      .select('id, rider_id, status')
      .eq('order_id', order.id)
      .maybeSingle();

    if (payload.action === 'assign') {
      if (!canTransitionOrderStatus(currentStatus, 'rider_assigned')) {
        return jsonError(
          400,
          'VALIDATION_ERROR',
          `Cannot assign rider when order is '${currentStatus}'`,
          requestId,
        );
      }

      if (task?.rider_id && task.rider_id !== actorId && !isAdmin) {
        return jsonError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Order already assigned to another rider',
          requestId,
        );
      }

      const pickupOtp = generateFourDigitOtp();
      const deliveryOtp = generateFourDigitOtp();
      if (task) {
        const { error: assignUpdErr } = await adminClient
          .from('delivery_tasks')
          .update({
            rider_id: actorId,
            status: 'assigned',
            assigned_at: nowIso,
          })
          .eq('id', task.id);
        if (assignUpdErr) {
          return jsonError(500, 'INTERNAL_ERROR', assignUpdErr.message, requestId);
        }
        const { error: otpUpdErr } = await adminClient
          .from('delivery_handover_otps')
          .upsert(
            {
              task_id: task.id,
              pickup_otp: pickupOtp,
              delivery_otp: deliveryOtp,
              failed_attempts: 0,
              locked: false,
              updated_at: nowIso,
            },
            { onConflict: 'task_id' },
          );
        if (otpUpdErr) {
          return jsonError(500, 'INTERNAL_ERROR', 'Failed to store handover OTPs', requestId);
        }
      } else {
        const { data: newTask, error: taskInsErr } = await adminClient
          .from('delivery_tasks')
          .insert({
            order_id: order.id,
            store_id: order.store_id,
            rider_id: actorId,
            status: 'assigned',
            assigned_at: nowIso,
          })
          .select('id')
          .single();
        if (taskInsErr || !newTask) {
          return jsonError(500, 'INTERNAL_ERROR', 'Failed to create delivery task', requestId);
        }
        const { error: otpInsErr } = await adminClient
          .from('delivery_handover_otps')
          .insert({ task_id: newTask.id, pickup_otp: pickupOtp, delivery_otp: deliveryOtp });
        if (otpInsErr) {
          return jsonError(500, 'INTERNAL_ERROR', 'Failed to store handover OTPs', requestId);
        }
      }

      const { error: updErr } = await adminClient
        .from('orders')
        .update({ status: 'rider_assigned' })
        .eq('id', order.id);

      if (updErr) {
        return jsonError(500, 'INTERNAL_ERROR', updErr.message, requestId);
      }

      await notifyCustomer(adminClient, order.customer_id, 'rider_assigned', order.order_number, order.id);

      await adminClient.from('audit_logs').insert({
        actor_id: actorId,
        actor_role: isAdmin ? 'admin' : 'rider',
        action: 'order.assign',
        entity_type: 'orders',
        entity_id: order.id,
        old_data: { status: currentStatus },
        new_data: { status: 'rider_assigned', rider_id: actorId },
        metadata: { request_id: requestId },
      });

      return jsonResponse(200, {
        order_id: order.id,
        status: 'rider_assigned',
        rider_id: actorId,
        updated_at: nowIso,
      });
    }

    // For picked_up, out_for_delivery, delivered: verify rider ownership
    if (!task) {
      return jsonError(404, 'NOT_FOUND', 'Delivery task not found for this order', requestId);
    }
    if (!isAdmin && task.rider_id !== actorId) {
      return jsonError(403, 'FORBIDDEN', 'Order is not assigned to this rider', requestId);
    }

    /*
     * Failure recording short-circuits before the status machine. A failed attempt
     * is not an order STATUS transition in the rider's direction — it either re-arms
     * the task (retry) or cancels the order (final RTO) — so it cannot be expressed
     * as one of the transitions above.
     */
    if (payload.action === 'record_failure') {
      // record_delivery_failure derives the actor from auth.uid() and only allows
      // the assigned rider (or an admin), so call it as the rider, like COD.
      const { data: failureResult, error: failureErr } = await userClient.rpc(
        'record_delivery_failure',
        {
          p_order_id: order.id,
          p_reason: payload.reason,
          p_detail: payload.detail ?? null,
          p_evidence: payload.evidence ?? {},
        },
      );

      if (failureErr) {
        const forbidden =
          failureErr.code === '42501' || /insufficient_privilege/.test(failureErr.message);
        return jsonError(
          forbidden ? 403 : 400,
          forbidden ? 'FORBIDDEN' : 'VALIDATION_ERROR',
          failureErr.message || 'Could not record the delivery failure',
          requestId,
        );
      }

      const result = (failureResult ?? {}) as Record<string, unknown>;

      await adminClient.from('audit_logs').insert({
        actor_id: actorId,
        actor_role: isAdmin ? 'admin' : 'rider',
        action: 'order.record_failure',
        entity_type: 'orders',
        entity_id: order.id,
        old_data: { status: currentStatus },
        new_data: { reason: payload.reason, ...result },
        metadata: { request_id: requestId },
      });

      return jsonResponse(200, {
        order_id: order.id,
        order_number: order.order_number,
        action: 'record_failure',
        ...result,
      });
    }

    const riderNextStatus = payload.action as OrderStatus;
    /*
     * A rider delivers in one tap: the handover screen sends only `delivered`
     * with the OTP. There is no UI step for "picked up" vs "at the door", so the
     * status machine's intermediate states (rider_assigned → picked_up →
     * out_for_delivery → delivered) must be fast-forwarded, not enforced against a
     * single tap. Rejecting `rider_assigned → delivered` as an illegal transition
     * stranded real deliveries; the block below advances the skipped pickup
     * states before the handover is recorded.
     */
    const canDeliverOneTap =
      payload.action === 'delivered' &&
      ['rider_assigned', 'picked_up', 'out_for_delivery'].includes(currentStatus);
    if (!canDeliverOneTap && !canTransitionOrderStatus(currentStatus, riderNextStatus)) {
      return jsonError(
        400,
        'VALIDATION_ERROR',
        `Invalid status transition from '${currentStatus}' to '${riderNextStatus}'`,
        requestId,
      );
    }

    if (payload.action === 'delivered') {
      /*
       * Verification lives in the database (085): the comparison is against a
       * SHA-256 hash, expiry and the attempt cap are enforced by the same
       * transaction that reads the OTP, and a successful verification
       * CONSUMES the code, which is what makes a replay attack impossible
       * rather than merely unlikely. The verdict object never raises, so
       * every rejection reason reaches the rider as a usable message.
       */
      /*
       * H-5: the handover is ONE transaction now (migration 234,
       * complete_delivery). The OTP is verified and CONSUMED inside it,
       * together with the COD collection and the delivered flips — so a
       * failure anywhere below rolls the consumption back and the rider
       * retries with the same code, instead of the old sequence burning the
       * five-digit code before the order update even ran. A wrong code still
       * returns a verdict (and commits only the attempt increment).
       *
       * The amount is validated BEFORE the call (against orders.total_paise,
       * which is immutable and never supplied by this request): a missing
       * amount must not consume the code. A shortfall is RECORDED rather than
       * refused — the customer should not lose their groceries because the
       * rider was ₹50 short; the difference becomes a reconciliation
       * exception against the rider. `payments.status` then marks the ORDER
       * paid (the rider has the cash); it deliberately does NOT mean the cash
       * is reconciled — shield_cod_collections.status owns that.
       */
      const collectedPaise =
        order.payment_method !== 'cod'
          ? null
          : typeof payload.cash_collected_paise === 'number'
            ? payload.cash_collected_paise
            : payload.cod_cash_collected === true
              ? order.total_paise // legacy client: assertion of full collection
              : null;

      if (order.payment_method === 'cod' && collectedPaise === null) {
        return jsonError(
          400,
          'VALIDATION_ERROR',
          'Confirm the cash amount collected before marking delivered',
          requestId,
          { expected_paise: order.total_paise },
        );
      }

      // Called as the rider: complete_delivery derives the actor from
      // auth.uid() (OTP gate + COD record), and the service-role client has
      // no user subject.
      const { data: completion, error: completionErr } = await userClient.rpc('complete_delivery', {
        p_order_id: order.id,
        p_otp: payload.otp,
        p_collected_paise: collectedPaise,
        p_shortfall_reason: payload.shortfall_reason ?? null,
      });

      if (completionErr) {
        // A rider may not silently amend an amount already recorded. The RPC
        // raises unique_violation with this wording; the rollback has already
        // restored the OTP, so the rider can retry against the recorded amount.
        if (/already recorded/i.test(completionErr.message ?? '')) {
          return jsonError(
            409,
            'COD_ALREADY_RECORDED',
            completionErr.message || 'COD collection could not be recorded',
            requestId,
            { expected_paise: order.total_paise },
          );
        }
        return jsonError(500, 'INTERNAL_ERROR', 'Could not complete the delivery', requestId);
      }

      const verdict = (completion ?? {}) as {
        ok?: boolean;
        code?: string;
        message?: string;
        attempts_remaining?: number;
        discrepancy_paise?: number;
      };

      if (verdict.ok !== true) {
        const locked = verdict.code === 'OTP_LOCKED';
        return jsonError(
          locked ? 423 : 400,
          verdict.code ?? 'VALIDATION_ERROR',
          verdict.message ?? 'Invalid OTP',
          requestId,
          verdict.attempts_remaining === undefined
            ? undefined
            : { attempts_remaining: verdict.attempts_remaining },
        );
      }

      if (verdict.discrepancy_paise) {
        // Visible in the rider's ledger and the Control Center, not a silent delta.
        log.warn('cod shortfall', {
          order_id: order.id,
          rider_id: task.rider_id,
          expected_paise: order.total_paise,
          collected_paise: collectedPaise,
          discrepancy_paise: verdict.discrepancy_paise,
        });
      }
    } else if (payload.action === 'picked_up') {
      await adminClient
        .from('delivery_tasks')
        .update({ status: 'picked_up', picked_up_at: nowIso })
        .eq('id', task.id);

      const { error: updErr } = await adminClient
        .from('orders')
        .update({ status: 'picked_up' })
        .eq('id', order.id);

      if (updErr) {
        return jsonError(500, 'INTERNAL_ERROR', updErr.message, requestId);
      }
    } else {
      // out_for_delivery
      await adminClient
        .from('delivery_tasks')
        .update({ status: 'arrived_customer' })
        .eq('id', task.id);

      const { error: updErr } = await adminClient
        .from('orders')
        .update({ status: 'out_for_delivery' })
        .eq('id', order.id);

      if (updErr) {
        return jsonError(500, 'INTERNAL_ERROR', updErr.message, requestId);
      }
    }

    await notifyCustomer(adminClient, order.customer_id, riderNextStatus, order.order_number, order.id);

    if (payload.action === 'delivered') {
      // ZaffCoin earn rule: 1 coin per Rs 10 spent (founder blueprint).
      // award_coins is service-role-only (009); fire-and-forget.
      try {
        const coins = Math.floor(order.total_paise / 1000);
        if (coins > 0) {
          await adminClient.rpc('award_coins', {
            p_user_id: order.customer_id,
            p_coins: coins,
            p_reason: `Order ${order.order_number} delivered`,
            p_reference_type: 'order',
            p_reference_id: order.id,
          });
        }
      } catch {
        // wallet award is non-fatal; settlement job reconciles later
      }
    }

    await adminClient.from('audit_logs').insert({
      actor_id: actorId,
      actor_role: isAdmin ? 'admin' : 'rider',
      action: `order.${payload.action}`,
      entity_type: 'orders',
      entity_id: order.id,
      old_data: { status: currentStatus },
      new_data: { status: riderNextStatus },
      metadata: {
        request_id: requestId,
        ...(payload.action === 'delivered' && order.payment_method === 'cod'
          ? {
              cod_cash_collected: true,
              cash_collected_paise: payload.cash_collected_paise ?? order.total_paise,
            }
          : {}),
      },
    });

    return jsonResponse(200, {
      order_id: order.id,
      order_number: order.order_number,
      previous_status: currentStatus,
      status: riderNextStatus,
      updated_at: nowIso,
    });
  }

  // Customer: cancel (only before pickup)
  if (payload.action === 'cancel') {
    if (!isAdmin && order.customer_id !== actorId) {
      return jsonError(
        403,
        'FORBIDDEN',
        'Only the order customer can cancel this order',
        requestId,
      );
    }

    const prePickupStatuses: OrderStatus[] = [
      'created',
      'payment_pending',
      'placed',
      'accepted',
      'preparing',
      'ready_for_pickup',
      'rider_assigned',
    ];
    if (
      !prePickupStatuses.includes(currentStatus) ||
      !canTransitionOrderStatus(currentStatus, 'cancelled')
    ) {
      return jsonError(
        400,
        'VALIDATION_ERROR',
        `Order cannot be cancelled once status is '${currentStatus}'`,
        requestId,
      );
    }

    const { data: cancelRes, error: cancelErr } = await userClient.rpc(
      'cancel_order_and_release_stock',
      {
        p_order_id: order.id,
        p_reason: payload.reason ?? 'customer_cancelled',
      },
    );

    if (cancelErr || !cancelRes) {
      return jsonError(
        400,
        'VALIDATION_ERROR',
        cancelErr?.message ?? 'Failed to cancel order',
        requestId,
      );
    }

    await notifyCustomer(adminClient, order.customer_id, 'cancelled', order.order_number, order.id);

    return jsonResponse(200, {
      order_id: order.id,
      order_number: order.order_number,
      previous_status: currentStatus,
      status: cancelRes.status,
      cancelled_at: nowIso,
    });
  }

  return jsonError(400, 'VALIDATION_ERROR', 'Unsupported action', requestId);
});
