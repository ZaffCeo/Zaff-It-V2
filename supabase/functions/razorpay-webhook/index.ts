import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

// Razorpay calls this server-to-server; no browser origin needs CORS here.
const CORS_HEADERS = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

/**
 * Security lock 12: internal/DB detail is logged here with the request id; the
 * caller only ever receives the stable label.
 */
function dbFailure(
  label: string,
  err: { message?: string } | null | undefined,
  requestId: string,
): string {
  console.error(JSON.stringify({ requestId, label, error: err?.message ?? 'unknown' }));
  return label;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function verifyRazorpaySignature(rawBody: string, signatureHex: string, secret: string): Promise<boolean> {
  const sigBytes = hexToBytes(signatureHex.trim());
  if (!sigBytes) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(rawBody)));
  return timingSafeEqual(mac, sigBytes);
}

interface RazorpayWebhookPayload {
  event: string;
  payload?: {
    payment?: {
      entity?: {
        id: string;
        order_id: string;
        amount: number;
        currency: string;
        status: string;
      };
    };
    refund?: {
      entity?: {
        id: string;
        payment_id: string;
        amount: number;
        status: string;
      };
    };
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: { code: 'VALIDATION_ERROR', message: 'Method not allowed', request_id: requestId } });
  }

  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!webhookSecret || !supabaseUrl || !serviceKey) {
    return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: 'Server configuration missing', request_id: requestId } });
  }

  const signature = req.headers.get('x-razorpay-signature');
  if (!signature) {
    return jsonResponse(401, { error: { code: 'PAYMENT_SIGNATURE_INVALID', message: 'Missing signature header', request_id: requestId } });
  }

  const rawBody = await req.text();
  const valid = await verifyRazorpaySignature(rawBody, signature, webhookSecret);
  if (!valid) {
    return jsonResponse(401, { error: { code: 'PAYMENT_SIGNATURE_INVALID', message: 'Invalid webhook signature', request_id: requestId } });
  }

  let eventBody: RazorpayWebhookPayload;
  try {
    eventBody = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return jsonResponse(400, { error: { code: 'VALIDATION_ERROR', message: 'Malformed JSON payload', request_id: requestId } });
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const nowIso = new Date().toISOString();
  let deduplicated = false;

  if (eventBody.event === 'payment.captured' && eventBody.payload?.payment?.entity) {
    const entity = eventBody.payload.payment.entity;
    const { data: payment, error: paymentLookupErr } = await adminClient
      .from('payments')
      .select('id, order_id, status, amount_paise, currency')
      .eq('razorpay_order_id', entity.order_id)
      .maybeSingle();
    if (paymentLookupErr) {
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('payment lookup failed', paymentLookupErr, requestId), request_id: requestId } });
    }

    if (payment) {
      if (entity.amount !== payment.amount_paise || entity.currency !== payment.currency) {
        return jsonResponse(400, {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Captured payment amount or currency mismatch',
            request_id: requestId,
          },
        });
      }
      if (payment.status === 'captured') {
        deduplicated = true;
      } else {
        // AUDIT H9 fix: monotonic capture — never overwrite refunded/captured.
        const { error: payErr } = await adminClient
          .from('payments')
          .update({
            razorpay_payment_id: entity.id,
            razorpay_signature: signature,
            status: 'captured',
            webhook_verified: true,
            webhook_payload: eventBody as unknown as Record<string, unknown>,
            verified_at: nowIso,
          })
          .eq('id', payment.id)
          .not('status', 'in', '("captured","refunded","partially_refunded")');
        if (payErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('Payment update failed', payErr, requestId), request_id: requestId } });
        }

        // AUDIT H7 fix: propagate update errors so Razorpay retries.
        const { data: placedRows, error: orderErr } = await adminClient
          .from('orders')
          .update({ status: 'placed', placed_at: nowIso })
          .eq('id', payment.order_id)
          .in('status', ['created', 'payment_pending'])
          .select('id');
        if (orderErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('Order update failed', orderErr, requestId), request_id: requestId } });
        }

        // AUDIT H8 fix: late capture (order already cancelled/expired) must not
        // silently 200 — flag the payment row for ops reconciliation.
        if (!placedRows || placedRows.length === 0) {
          const { data: curOrder, error: curOrderLookupErr } = await adminClient
            .from('orders')
            .select('status')
            .eq('id', payment.order_id)
            .maybeSingle();
    if (curOrderLookupErr) {
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('curOrder lookup failed', curOrderLookupErr, requestId), request_id: requestId } });
    }
          const { error: flagErr } = await adminClient
            .from('payments')
            .update({
              webhook_payload: {
                ...(eventBody as unknown as Record<string, unknown>),
                late_capture_reconciliation: true,
                order_status_at_capture: curOrder?.status ?? 'unknown',
              } as unknown as Record<string, unknown>,
            })
            .eq('id', payment.id);
          if (flagErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('Late-capture flag failed', flagErr, requestId), request_id: requestId } });
          }
        }
      }
    } else {
      // W4b: Pro membership purchase — activate on verified captured payment.
      const { data: proRow, error: proRowLookupErr } = await adminClient
        .from('pro_memberships')
        .select('id, user_id, plan, status, amount_paise')
        .eq('payment_ref', entity.order_id)
        .maybeSingle();
    if (proRowLookupErr) {
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('proRow lookup failed', proRowLookupErr, requestId), request_id: requestId } });
    }

      if (proRow) {
        if (entity.amount !== proRow.amount_paise || entity.currency !== 'INR') {
          return jsonResponse(400, {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Captured payment amount or currency mismatch for Pro membership',
              request_id: requestId,
            },
          });
        }
        if (proRow.status === 'pending') {
          const { error: actErr } = await adminClient.rpc('activate_pro_membership', {
            p_membership_id: proRow.id,
            p_rzp_order_id: entity.order_id,
            p_rzp_payment_id: entity.id,
            p_paid_paise: entity.amount,
          });
          if (actErr) {
            return jsonResponse(500, {
              error: {
                code: 'INTERNAL_ERROR',
                message: dbFailure('Pro activation failed', actErr, requestId),
                request_id: requestId,
              },
            });
          }
        }
      } else {
        // Zaff Ads Phase 1: prepaid campaign payment — activate via service-role-only RPC.
        const { data: adTx, error: adTxLookupErr } = await adminClient
          .from('ad_transactions')
          .select('id, campaign_id, status, amount_paise')
          .eq('rzp_order_id', entity.order_id)
          .maybeSingle();
    if (adTxLookupErr) {
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('adTx lookup failed', adTxLookupErr, requestId), request_id: requestId } });
    }

        if (adTx) {
          if (entity.amount !== adTx.amount_paise || entity.currency !== 'INR') {
            return jsonResponse(400, {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Captured payment amount or currency mismatch for ad campaign',
                request_id: requestId,
              },
            });
          }
          if (adTx.status === 'created') {
            const { error: adActErr } = await adminClient.rpc('activate_ad_campaign_payment', {
              p_transaction_id: adTx.id,
              p_rzp_order_id: entity.order_id,
              p_rzp_payment_id: entity.id,
              p_amount_paise: entity.amount,
              p_paid: true,
            });
            if (adActErr) {
              return jsonResponse(500, {
                error: {
                  code: 'INTERNAL_ERROR',
                  message: dbFailure('Ad campaign payment activation failed', adActErr, requestId),
                  request_id: requestId,
                },
              });
            }
          } else {
            deduplicated = true;
          }
        } else {
          // EXTAUDIT-3 fix: captured event matching NO supported destination
          // (payments / pro_memberships / ad_transactions) — ops breadcrumb,
          // recorded only AFTER all three lookups so pro/ad purchases don't
          // create false unmatched records. Still 200 so Razorpay stops.
          await adminClient.from('audit_logs').insert({
            actor_id: null,
            actor_role: 'system',
            action: 'webhook_unmatched_payment',
            entity_type: 'payments',
            entity_id: null,
            old_data: null,
            new_data: {
              razorpay_order_id: entity.order_id,
              razorpay_payment_id: entity.id,
              amount_paise: entity.amount,
              event: eventBody.event,
            },
            metadata: { request_id: requestId },
          });
        }
      }
    }
  } else if (eventBody.event === 'payment.failed' && eventBody.payload?.payment?.entity) {
    const entity = eventBody.payload.payment.entity;
    const { data: payment, error: paymentLookupErr } = await adminClient
      .from('payments')
      .select('id, status')
      .eq('razorpay_order_id', entity.order_id)
      .maybeSingle();
    if (paymentLookupErr) {
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('payment lookup failed', paymentLookupErr, requestId), request_id: requestId } });
    }

    if (payment) {
      if (payment.status === 'failed' || payment.status === 'captured') {
        deduplicated = true;
      } else {
        const { error: failErr } = await adminClient
          .from('payments')
          .update({
            razorpay_payment_id: entity.id,
            status: 'failed',
            webhook_verified: true,
            webhook_payload: eventBody as unknown as Record<string, unknown>,
            verified_at: nowIso,
          })
          .eq('id', payment.id)
          .not('status', 'in', '("captured","failed","refunded","partially_refunded")');
        if (failErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('Payment failure update error', failErr, requestId), request_id: requestId } });
        }
      }
    }
  } else if ((eventBody.event === 'refund.processed' || eventBody.event === 'refund.failed') && eventBody.payload?.refund?.entity) {
    const entity = eventBody.payload.refund.entity;
    const nextStatus = eventBody.event === 'refund.processed' ? 'processed' : 'failed';
    const { data: refund, error: refundLookupErr } = await adminClient
      .from('refunds')
      .select('id, payment_id, order_id, status, idempotency_key')
      .eq('razorpay_refund_id', entity.id)
      .maybeSingle();
    if (refundLookupErr) {
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('refund lookup failed', refundLookupErr, requestId), request_id: requestId } });
    }

    if (refund) {
      // Wave 050: this refund was executed by razorpay-create-refund for a
      // return_request (claim idempotency_key 'ret_<uuid>'). Runs for EVERY
      // processed delivery — including replays that hit the dedup branch —
      // because an earlier non-dedup delivery may have failed at this step.
      // The status='refund_initiated' guard keeps the completion idempotent.
      const idem = (refund as { idempotency_key?: string | null }).idempotency_key;
      if (nextStatus === 'processed' && typeof idem === 'string' && idem.startsWith('ret_')) {
        const linkedReturnId = idem.slice(4);
        const { error: retErr } = await adminClient
          .from('return_requests')
          .update({ status: 'completed', updated_at: nowIso })
          .eq('id', linkedReturnId)
          .eq('status', 'refund_initiated');
        if (retErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('Return completion failed', retErr, requestId), request_id: requestId } });
        }
      }

      if (refund.status === nextStatus) {
        deduplicated = true;
      } else {
        // AUDIT H9 fix: 'processed' is terminal — a replayed refund.failed can
        // no longer reverse it; every write propagates errors for retry.
        const { error: refundErr } = await adminClient
          .from('refunds')
          .update({ status: nextStatus, ...(nextStatus === 'processed' ? { processed_at: nowIso } : {}) })
          .eq('id', refund.id)
          .neq('status', 'processed');
        if (refundErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('Refund update failed', refundErr, requestId), request_id: requestId } });
        }

        if (nextStatus === 'processed') {
          const { error: payRefErr } = await adminClient
            .from('payments')
            .update({ status: 'refunded' })
            .eq('id', refund.payment_id)
            .eq('status', 'captured');
          if (payRefErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('Refund payment update failed', payRefErr, requestId), request_id: requestId } });
          }
          const { error: ordRefErr } = await adminClient
            .from('orders')
            .update({ status: 'refunded' })
            .eq('id', refund.order_id)
            .neq('status', 'refunded');
          if (ordRefErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: dbFailure('Refund order update failed', ordRefErr, requestId), request_id: requestId } });
          }
        }
      }
    }
  }

  return jsonResponse(200, { received: true, deduplicated });
});
