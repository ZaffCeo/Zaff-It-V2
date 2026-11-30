-- 062d: rider_sos_events.handover_outcome — widen with 'custody_with_rider'
-- (062b introduced the custody outcome in rider_trigger_sos but the 062 table
-- CHECK still only allowed none_active/released_to_pool). Table is empty at
-- apply time (probe rows rolled back), so validation scans nothing.
alter table public.rider_sos_events drop constraint if exists rider_sos_events_handover_outcome_check;
alter table public.rider_sos_events add constraint rider_sos_events_handover_outcome_check
    check (handover_outcome in ('none_active', 'released_to_pool', 'custody_with_rider'));
