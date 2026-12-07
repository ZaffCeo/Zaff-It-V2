-- ============================================================
-- ZAFF-IT 078 — RATE-LIMIT KEY CHARSET: ALLOW EVERY CHARACTER
--               THE CALLER ACTUALLY PRODUCES
-- Companion to 006_rate_limits.sql. Run AFTER 077.
-- ============================================================
--
-- WHY: `check_rate_limit` rejected any key containing a character outside
-- `[a-zA-Z0-9:_-]`. The assistant builds its key from the caller's identity,
-- and for anonymous traffic that identity is the client IP — `1.2.3.4` — so
-- EVERY anonymous request produced a key the RPC refused. The function reads
-- `FALSE` as "over the limit", so strangers got
--
--     429 RATE_LIMITED  Too many Zaffy requests. Try again shortly.
--
-- on their first ever request, forever, on every deploy. No rate-limit row was
-- ever written (the guard returns before the INSERT), which is why
-- `rate_limit_events` looked empty while the limit fired: the limiter was
-- refusing the shape of the key, not the volume of traffic.
--
-- The charset guard exists to stop key-space abuse — unbounded-length or
-- arbitrary keys filling the table. Length plus the advisory lock already do
-- that. Dots, IPv6 colons, UUIDs and base64url tokens are all legitimate
-- identities, so the guard is widened to accept them and to reject only
-- control characters, whitespace and the two wildcard characters that would
-- make a key ambiguous when read back by hand.
--
-- A bad key now REJECTS NOTHING: it is sanitised on the way in. Refusing was
-- the wrong verb for a *limit* check.

BEGIN;

-- ------------------------------------------------------------
-- 1. check_rate_limit — sanitise instead of refuse
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_rate_limit(
    p_key         TEXT,
    p_max         INTEGER,
    p_window_sec  INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cnt   INTEGER;
    v_now   TIMESTAMPTZ;
    v_key   TEXT;
BEGIN
    IF p_max IS NULL OR p_max < 1 OR p_max > 10000
       OR p_window_sec IS NULL OR p_window_sec < 1 OR p_window_sec > 86400 THEN
        RETURN FALSE;
    END IF;

    -- Key hygiene: keep the character set and the length cap, but never reject
    -- the caller for it. Anything outside the allowed set becomes '_' so the
    -- key stays readable, then the key is cut to 120 characters. A NULL or
    -- empty key falls back to a shared bucket rather than disabling the limit.
    v_key := regexp_replace(coalesce(p_key, ''), '[^a-zA-Z0-9:_.@-]', '_', 'g');
    v_key := left(NULLIF(v_key, ''), 120);
    IF v_key IS NULL THEN
        v_key := 'unkeyed';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(v_key, 901));
    v_now := clock_timestamp();

    DELETE FROM public.rate_limit_events
    WHERE key = v_key
      AND window_start < v_now - make_interval(secs => p_window_sec);

    SELECT count(*) INTO v_cnt
    FROM public.rate_limit_events
    WHERE key = v_key;

    IF v_cnt >= p_max THEN
        RETURN FALSE;
    END IF;

    INSERT INTO public.rate_limit_events (key, window_start)
    VALUES (v_key, v_now);

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

COMMENT ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) IS
  'SECURITY_078: persistent sliding-window check. Returns TRUE = allowed (event recorded), FALSE = over limit or invalid p_max/p_window_sec. The key is sanitised (not rejected) so IP- and UUID-shaped identities work.';

-- ------------------------------------------------------------
-- 2. Existing rows carry the old keys; drop stale ones so a redeploy is
--    not preceded by a minute of refusals from history.
-- ------------------------------------------------------------
DELETE FROM public.rate_limit_events
WHERE window_start < NOW() - INTERVAL '1 hour';

COMMIT;
