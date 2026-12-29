-- 258_substitution_consent.sql
-- The customer's out-of-stock instruction, recorded on the order.
--
-- Nothing in the app may substitute a packed item without this answer:
--   'ask'    the shop calls the customer before replacing anything (default;
--            also what every order placed before this migration means)
--   'allow'  the customer pre-approved a substitute of similar kind/price
--   'never'  deliver the rest of the basket; skip the unavailable line
--
-- The value is chosen at checkout and written by checkout-create-order right
-- after create_checkout_order commits (service-role update; the column
-- default is 'ask', so a crash between the two writes fails safe — towards
-- asking, never towards substituting silently). The merchant sees it on
-- every order card at packing time.
--
-- Guard: scripts/test-sql-substitution-consent.mjs.

alter table public.orders
  add column substitution_consent text not null default 'ask'
    check (substitution_consent in ('ask', 'allow', 'never'));

comment on column public.orders.substitution_consent is
  'Customer out-of-stock instruction: ask (call first, default) | allow (pre-approved substitute) | never (skip the line). Written at checkout by checkout-create-order.';
