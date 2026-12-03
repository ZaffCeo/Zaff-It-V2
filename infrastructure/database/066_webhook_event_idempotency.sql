-- 066: event-level idempotency for inbound webhooks (Razorpay).
--
-- The payments/orders tables already carry per-row idempotency keys for
-- checkout, but a single Razorpay event can be delivered more than once
-- (retries, or two near-simultaneous deliveries). Without an event-level
-- ledger both deliveries pass the status checks and re-run side effects.
-- webhook_events is the single source of truth for "has this exact event
-- been handled?" — service-role only, RLS deny-all.

CREATE TABLE IF NOT EXISTS public.webhook_events (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider      text NOT NULL,
    event_type    text NOT NULL,
    entity_id     text NOT NULL,
    payload_hash  text,
    status        text NOT NULL DEFAULT 'processing'
                  CHECK (status IN ('processing', 'processed', 'failed')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    processed_at  timestamptz,
    CONSTRAINT uq_webhook_event UNIQUE (provider, event_type, entity_id)
);

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS webhook_events_deny_all ON public.webhook_events;
CREATE POLICY webhook_events_deny_all
    ON public.webhook_events
    FOR ALL
    TO anon, authenticated
    USING (false)
    WITH CHECK (false);

REVOKE ALL ON public.webhook_events FROM anon, authenticated;
GRANT ALL ON public.webhook_events TO service_role;

CREATE INDEX IF NOT EXISTS idx_webhook_events_created_at
    ON public.webhook_events (created_at);