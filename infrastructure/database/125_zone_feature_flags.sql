-- ============================================================================
-- 125. ZONE FEATURE FLAGS (KILL SWITCH)
-- ============================================================================
--
-- A launch needs one lever that turns a feature off without a deploy. Every
-- alternative costs an app-store build: a store that cannot fulfil 25-minute
-- delivery, a payment path that breaks, a substitute sheet that misbehaves — all
-- of those need the feature gone in the next sixty seconds, not the next release.
--
-- DESIGN
--
-- * **Absence means on.** A flag with no row is enabled. A launch that silently
--   disables everything because a row is missing is a worse failure than the one
--   the switch exists to prevent. The switch is only ever used to *stop* things.
--
-- * **Scoped to a zone, with an optional global row.** `zone_id` null is the
--   platform-wide switch; a zone row overrides it. Makrana first, then Borawar —
--   the same rollout the rest of the platform follows.
--
-- * **Read by everyone, written by nobody but the service role.** The app must be
--   able to read the flags before deciding what to render, and only the founder
--   (through the admin console, which runs as service_role) changes them.
--
-- * **Every change is audited.** A kill switch flipped at 9pm during a festival
--   rush has to be explainable the next morning.
--
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.zone_feature_flags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    /* NULL = platform-wide default for this flag. */
    zone_id UUID REFERENCES public.service_zones(id) ON DELETE CASCADE,
    flag TEXT NOT NULL CHECK (char_length(trim(flag)) BETWEEN 1 AND 64),
    enabled BOOLEAN NOT NULL,
    /* Why it was flipped. A switch with no reason is a switch nobody dares flip back. */
    note TEXT,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

/*
 * One row per flag per scope. A partial unique index rather than a constraint
 * because NULLs are not equal in Postgres: without `COALESCE`, any number of
 * platform-wide rows for the same flag would be accepted.
 */
CREATE UNIQUE INDEX IF NOT EXISTS idx_zone_feature_flags_scope
    ON public.zone_feature_flags (COALESCE(zone_id, '00000000-0000-0000-0000-000000000000'::uuid), flag);

ALTER TABLE public.zone_feature_flags ENABLE ROW LEVEL SECURITY;

/* Deny-all: reads go through the function below, writes through service_role. */
DROP POLICY IF EXISTS zone_feature_flags_no_client_access ON public.zone_feature_flags;

/*
 * The question the app actually asks: may I show this here?
 *
 * Zone row first, then the platform row, then `true`. Never `false`: see the
 * absence-means-on note above.
 */
CREATE OR REPLACE FUNCTION public.is_feature_enabled(
    p_flag TEXT,
    p_zone_id UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT COALESCE(
        (
            SELECT f.enabled
            FROM public.zone_feature_flags f
            WHERE f.flag = p_flag
              AND f.zone_id = p_zone_id
            LIMIT 1
        ),
        (
            SELECT f.enabled
            FROM public.zone_feature_flags f
            WHERE f.flag = p_flag
              AND f.zone_id IS NULL
            LIMIT 1
        ),
        true
    );
$$;

/*
 * The whole picture for one zone, so a screen can ask once instead of ten times.
 * Flags that are off are included — the app needs to know what to hide.
 */
CREATE OR REPLACE FUNCTION public.zone_feature_flags_for(p_zone_id UUID DEFAULT NULL)
RETURNS TABLE (flag TEXT, enabled BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT f.flag, f.enabled
    FROM public.zone_feature_flags f
    WHERE f.zone_id = p_zone_id OR f.zone_id IS NULL
    ORDER BY f.flag;
$$;

/* Upsert helper: the admin console sets a flag and the reason in one call. */
CREATE OR REPLACE FUNCTION public.set_zone_feature_flag(
    p_flag TEXT,
    p_enabled BOOLEAN,
    p_zone_id UUID DEFAULT NULL,
    p_note TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    INSERT INTO public.zone_feature_flags (zone_id, flag, enabled, note, updated_by)
    VALUES (p_zone_id, p_flag, p_enabled, p_note, auth.uid())
    ON CONFLICT (COALESCE(zone_id, '00000000-0000-0000-0000-000000000000'::uuid), flag)
    DO UPDATE SET enabled = EXCLUDED.enabled,
                  note = EXCLUDED.note,
                  updated_by = EXCLUDED.updated_by,
                  updated_at = now();
END;
$$;

REVOKE ALL ON TABLE public.zone_feature_flags FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.is_feature_enabled(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_feature_enabled(TEXT, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.zone_feature_flags_for(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zone_feature_flags_for(UUID) TO authenticated, service_role;

/* Only the service role (admin console) may change a switch. */
REVOKE ALL ON FUNCTION public.set_zone_feature_flag(TEXT, BOOLEAN, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_zone_feature_flag(TEXT, BOOLEAN, UUID, TEXT) TO service_role;
