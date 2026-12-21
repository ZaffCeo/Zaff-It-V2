-- ============================================================================
-- 207_food_vertical_config.sql — the food row the fee resolver reads
-- ============================================================================
-- WHAT THIS FILE IS FOR
--   Ask 5 §8's DB side. `resolve_vertical_delivery_fee(p_vertical_key)` (033)
--   looks the key up in `ops_vertical_config`, and there is no 'food' row: the
--   day a food checkout starts asking, the query returns NULL and the fee
--   resolves to nothing. Grocery rides at 0 with its own row, medicine and
--   laundry have theirs — food needs one too, so its fee lives in the config
--   table instead of a code branch.
--
--   The fee is seeded at 0 ON PURPOSE. No delivery price for food has been
--   decided yet, and inventing one here would put an unapproved number on a
--   customer screen. Ops sets the real figure with `set_vertical_config` (033)
--   — the same path medicine and laundry already use.
--
-- WHAT THIS FILE DELIBERATELY DOES NOT DO
--   It does not touch `orders.vertical_key`. The column still defaults to
--   'grocery' (033) because nothing places a food order yet: flipping a
--   default before the flow exists would mislabel every grocery order. The
--   food checkout sets 'food' on its own orders when it arrives.
--
-- ROLLBACK:
--   DELETE FROM public.ops_vertical_config WHERE vertical_key = 'food';
-- ============================================================================

INSERT INTO public.ops_vertical_config (vertical_key, display_name, delivery_fee_paise, per_unit_paise, unit_label, is_enabled)
VALUES ('food', 'Food', 0, 0, '', true)
ON CONFLICT (vertical_key) DO NOTHING;
