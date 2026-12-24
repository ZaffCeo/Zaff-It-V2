-- 218: allow the 'request_it' support-ticket category (row 20, 2026-12-22 scan).
--
-- RequestItScreen inserts support_tickets with category 'request_it', but the
-- CHECK constraint (001, widened with 'sos' in 062) never learned that word,
-- so every Request-It submission was refused. Add it to the list.

alter table public.support_tickets drop constraint if exists support_tickets_category_check;
alter table public.support_tickets add constraint support_tickets_category_check
    check (category in (
        'order_issue', 'payment_refund', 'missing_item',
        'delivery_delay', 'account_privacy', 'other', 'sos', 'request_it'
    ));
