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

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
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

  // --- Event-level idempotency gate (066): retries / concurrent deliveries
  //     of the same Razorpay event must not re-run side effects. Claim the
  //     event row up front; a unique-constraint conflict means it was already
  //     handled (or is being handled) by another delivery.
  const eventType = eventBody.event;
  const entityForId =
    eventBody.payload?.payment?.entity ?? eventBody.payload?.refund?.entity;
  const entityId =
    (entityForId as { id?: string } | undefined)?.id ?? (await sha256Hex(rawBody));
  const payloadHash = await sha256Hex(rawBody);
  let webhookEventId: string | null = null;
  {
    const { data: inserted, error: insErr } = await adminClient
      .from('webhook_events')
      .insert({
        provider: 'razorpay',
        event_type: eventType,
        entity_id: entityId,
        payload_hash: payloadHash,
        status: 'processing',
      })
      .select('id')
      .maybeSingle();
    if (insErr) {
      const { data: existing } = await adminClient
        .from('webhook_events')
        .select('id, status')
        .eq('provider', 'razorpay')
        .eq('event_type', eventType)
        .eq('entity_id', entityId)
        .maybeSingle();
      if (existing?.status === 'processed') {
        return jsonResponse(200, { received: true, deduplicated: true });
      }
      webhookEventId = (existing as { id?: string } | null)?.id ?? null;
      if (webhookEventId) {
        await adminClient
          .from('webhook_events')
          .update({ status: 'processing', payload_hash: payloadHash })
          .eq('id', webhookEventId);
      }
    } else if (inserted) {
      webhookEventId = (inserted as { id: string }).id;
    }
  }
  let processingSucceeded = false;
  try {

  if (eventBody.event === 'payment.captured' && eventBody.payload?.payment?.entity) {
    const entity = eventBody.payload.payment.entity;
    const { data: payment, error: paymentLookupErr } = await adminClient
      .from('payments')
      .select('id, order_id, status, amount_paise, currency')
      .eq('razorpay_order_id', entity.order_id)
      .maybeSingle();
    if (paymentLookupErr) {
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `payment lookup failed: ${paymentLookupErr.message}`, request_id: requestId } });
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
      // The order's current state decides what a capture means. Fetch it up
      // front: a retry after a partial failure, a late capture on a cancelled
      // order, and a capture racing a refund all need different handling.
      const { data: curOrder, error: curOrderLookupErr } = await adminClient
        .from('orders')
        .select('status')
        .eq('id', payment.order_id)
        .maybeSingle();
      if (curOrderLookupErr) {
        return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Order lookup failed: ${curOrderLookupErr.message}`, request_id: requestId } });
      }
      const orderStatusAtCapture = (curOrder as { status?: string } | null)?.status ?? 'unknown';

      // A refund already in flight wins over a late/duplicated capture event:
      // never move the payment back to captured or replace its Razorpay id.
      // If the order is refund_pending (a cancellation refund), make sure the
      // refund claim exists — this is also the retry repair if claiming failed
      // on the first delivery.
      if (['refunded', 'partially_refunded', 'refund_pending'].includes(payment.status)) {
        deduplicated = true;
        if (payment.status === 'refund_pending' && orderStatusAtCapture === 'cancelled') {
          const { error: lateOrderErr } = await adminClient
            .from('orders')
            .update({ status: 'refund_pending', updated_at: nowIso })
            .eq('id', payment.order_id)
            .eq('status', 'cancelled');
          if (lateOrderErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture order update failed: ${lateOrderErr.message}`, request_id: requestId } });
          }
        }
        if (
          payment.status === 'refund_pending' &&
          (orderStatusAtCapture === 'refund_pending' || orderStatusAtCapture === 'cancelled')
        ) {
          const { error: claimErr } = await adminClient.rpc('claim_order_refund', {
            p_order_id: payment.order_id,
          });
          if (claimErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Refund claim failed: ${claimErr.message}`, request_id: requestId } });
          }
        }
      } else if (payment.status === 'captured') {
        // Retry repair: an earlier delivery may have captured the payment and
        // then failed the order update. Razorpay's retry must still place the
        // order, not be waved away as a duplicate.
        deduplicated = true;
        if (orderStatusAtCapture === 'cancelled') {
          // Late capture on a cancelled order: the money arrived after the
          // order died, so it is a refund claim, not revenue.
          const { error: latePayErr } = await adminClient
            .from('payments')
            .update({
              razorpay_payment_id: entity.id,
              razorpay_signature: signature,
              status: 'refund_pending',
              webhook_verified: true,
              webhook_payload: eventBody as unknown as Record<string, unknown>,
              verified_at: nowIso,
            })
            .eq('id', payment.id)
            .eq('status', 'captured');
          if (latePayErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture payment update failed: ${latePayErr.message}`, request_id: requestId } });
          }
          const { error: lateOrderErr } = await adminClient
            .from('orders')
            .update({ status: 'refund_pending', updated_at: nowIso })
            .eq('id', payment.order_id)
            .eq('status', 'cancelled');
          if (lateOrderErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture order update failed: ${lateOrderErr.message}`, request_id: requestId } });
          }
          const { error: claimErr } = await adminClient.rpc('claim_order_refund', {
            p_order_id: payment.order_id,
          });
          if (claimErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture refund claim failed: ${claimErr.message}`, request_id: requestId } });
          }
        } else if (orderStatusAtCapture === 'refund_pending') {
          const { error: latePayErr } = await adminClient
            .from('payments')
            .update({ status: 'refund_pending', updated_at: nowIso })
            .eq('id', payment.id)
            .eq('status', 'captured');
          if (latePayErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture payment update failed: ${latePayErr.message}`, request_id: requestId } });
          }
          const { error: claimErr } = await adminClient.rpc('claim_order_refund', {
            p_order_id: payment.order_id,
          });
          if (claimErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture refund claim failed: ${claimErr.message}`, request_id: requestId } });
          }
        } else if (['created', 'payment_pending'].includes(orderStatusAtCapture)) {
          const { error: orderErr } = await adminClient
            .from('orders')
            .update({ status: 'placed', placed_at: nowIso })
            .eq('id', payment.order_id)
            .in('status', ['created', 'payment_pending']);
          if (orderErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Order update failed: ${orderErr.message}`, request_id: requestId } });
          }
        }
      } else if (orderStatusAtCapture === 'cancelled') {
        // First sight of this capture, but the order has already expired or
        // been cancelled. Record the money as refund_pending and claim the
        // refund instead of leaving a captured payment admin cannot refund.
        const { error: latePayErr } = await adminClient
          .from('payments')
          .update({
            razorpay_payment_id: entity.id,
            razorpay_signature: signature,
            status: 'refund_pending',
            webhook_verified: true,
            webhook_payload: eventBody as unknown as Record<string, unknown>,
            verified_at: nowIso,
          })
          .eq('id', payment.id)
          .not('status', 'in', '("captured","refunded","partially_refunded","refund_pending")');
        if (latePayErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture payment update failed: ${latePayErr.message}`, request_id: requestId } });
        }
        const { error: lateOrderErr } = await adminClient
          .from('orders')
          .update({ status: 'refund_pending', updated_at: nowIso })
          .eq('id', payment.order_id)
          .eq('status', 'cancelled');
        if (lateOrderErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture order update failed: ${lateOrderErr.message}`, request_id: requestId } });
        }
        const { error: claimErr } = await adminClient.rpc('claim_order_refund', {
          p_order_id: payment.order_id,
        });
        if (claimErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture refund claim failed: ${claimErr.message}`, request_id: requestId } });
        }
      } else {
        // AUDIT H9 fix: monotonic capture — never overwrite refunded/captured,
        // and never overwrite a refund already in progress (row 13).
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
          .not('status', 'in', '("captured","refunded","partially_refunded","refund_pending")');
        if (payErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Payment update failed: ${payErr.message}`, request_id: requestId } });
        }

        // AUDIT H7 fix: propagate update errors so Razorpay retries. The
        // captured-payment branch above repairs this on the retry.
        const { data: placedRows, error: orderErr } = await adminClient
          .from('orders')
          .update({ status: 'placed', placed_at: nowIso })
          .eq('id', payment.order_id)
          .in('status', ['created', 'payment_pending'])
          .select('id');
        if (orderErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Order update failed: ${orderErr.message}`, request_id: requestId } });
        }

        // Any other non-placeable state (delivered, refunded, ...) is flagged
        // for ops, but the payment row is left monotonic.
        if (!placedRows || placedRows.length === 0) {
          const { error: flagErr } = await adminClient
            .from('payments')
            .update({
              webhook_payload: {
                ...(eventBody as unknown as Record<string, unknown>),
                late_capture_reconciliation: true,
                order_status_at_capture: orderStatusAtCapture,
              } as unknown as Record<string, unknown>,
            })
            .eq('id', payment.id);
          if (flagErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Late-capture flag failed: ${flagErr.message}`, request_id: requestId } });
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
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `proRow lookup failed: ${proRowLookupErr.message}`, request_id: requestId } });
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
                message: `Pro activation failed: ${actErr.message}`,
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
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `adTx lookup failed: ${adTxLookupErr.message}`, request_id: requestId } });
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
                  message: `Ad campaign payment activation failed: ${adActErr.message}`,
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
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `payment lookup failed: ${paymentLookupErr.message}`, request_id: requestId } });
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
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Payment failure update error: ${failErr.message}`, request_id: requestId } });
        }
      }
    }
  } else if ((eventBody.event === 'refund.processed' || eventBody.event === 'refund.failed') && eventBody.payload?.refund?.entity) {
    const entity = eventBody.payload.refund.entity;
    const nextStatus = eventBody.event === 'refund.processed' ? 'processed' : 'failed';
    const { data: refund, error: refundLookupErr } = await adminClient
      .from('refunds')
      .select('id, payment_id, order_id, status')
      .eq('razorpay_refund_id', entity.id)
      .maybeSingle();
    if (refundLookupErr) {
      return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `refund lookup failed: ${refundLookupErr.message}`, request_id: requestId } });
    }

    if (refund) {
      /*
       * 093: one RPC carries the whole completion — refunds → processed,
       * payments → refunded, orders → refunded, a 'ret_<uuid>' claim closes its
       * return_request, and the seller gets one `refund_debit`. Four separate
       * PostgREST writes could stop half way and leave a paid customer next to
       * an unpaid reversal; this cannot.
       *
       * It runs on EVERY processed delivery, including replays. That is on
       * purpose: if an earlier delivery failed after the refund row was marked,
       * the replay is the repair path. The function is idempotent, so a replay
       * returns deduplicated and writes no second debit.
       */
      if (nextStatus === 'processed') {
        const { data: completed, error: completeErr } = await adminClient.rpc('complete_refund', {
          p_refund_id: refund.id,
          p_razorpay_refund_id: entity.id,
        });
        if (completeErr) {
          return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Refund completion failed: ${completeErr.message}`, request_id: requestId } });
        }
        if ((completed as { deduplicated?: boolean } | null)?.deduplicated || refund.status === 'processed') {
          deduplicated = true;
        }
      } else {
        // AUDIT H9 fix: 'processed' is terminal — a replayed refund.failed can
        // no longer reverse it; every write propagates errors for retry.
        if (refund.status === 'processed') {
          deduplicated = true;
        } else {
          const { error: refundErr } = await adminClient
            .from('refunds')
            .update({ status: 'failed' })
            .eq('id', refund.id)
            .neq('status', 'processed');
          if (refundErr) {
            return jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: `Refund update failed: ${refundErr.message}`, request_id: requestId } });
          }
        }
      }
    }
  }

    processingSucceeded = true;
    return jsonResponse(200, { received: true, deduplicated });
  } finally {
    if (webhookEventId) {
      if (processingSucceeded) {
        await adminClient
          .from('webhook_events')
          .update({ status: 'processed', processed_at: nowIso })
          .eq('id', webhookEventId);
      } else {
        await adminClient
          .from('webhook_events')
          .update({ status: 'failed' })
          .eq('id', webhookEventId);
      }
    }
  }
});
