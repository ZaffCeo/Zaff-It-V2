-- 210: re-stamp the OTP hash whenever the OTP text changes.
--
-- 085 added `delivery_otp_hash`/`pickup_otp_hash` and a trigger that computes them
-- only `if new.delivery_otp_hash is null`. That is wrong for a reissued code:
-- the rider `assign` action reissues a fresh OTP on every assignment, and by then
-- the hash column is already non-null, so the trigger leaves it pointing at the
-- *previous* code. `verify_delivery_otp` then compares the supplied (new) code's
-- hash against the stored (old) hash and always returns OTP_INVALID — a delivered
-- order could never be confirmed after a single reassign. We now recompute the
-- hash whenever the OTP text changes (or the hash is missing), and backfill every
-- existing row whose hash no longer matches its plaintext.

create or replace function public.trg_shield_otp_stamp()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  /* Any write that changes the OTP text re-stamps the window and clears the
   * attempt counter — a reissued code deserves a clean slate, otherwise a rider
   * who fat-fingered five times can never complete the delivery. */
  if tg_op = 'UPDATE'
     and (new.delivery_otp is distinct from old.delivery_otp
          or new.pickup_otp is distinct from old.pickup_otp) then
    new.generated_at := now();
    new.failed_attempts := 0;
    new.locked := false;
    new.consumed_at := null;
  end if;

  /* Recompute the hash from the current plaintext whenever the text changed (a
   * reissued code) or the hash is missing. The plaintext is the source of truth,
   * so the stored hash must always describe the code actually handed to the rider. */
  if new.delivery_otp is distinct from old.delivery_otp or new.delivery_otp_hash is null then
    new.delivery_otp_hash := public.shield_otp_hash(new.task_id, new.delivery_otp);
  end if;
  if new.pickup_otp is distinct from old.pickup_otp or new.pickup_otp_hash is null then
    new.pickup_otp_hash := public.shield_otp_hash(new.task_id, new.pickup_otp);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_shield_otp_stamp on public.delivery_handover_otps;
create trigger trg_shield_otp_stamp
  before insert or update on public.delivery_handover_otps
  for each row execute function public.trg_shield_otp_stamp();

-- Backfill: bring every existing hash in line with its plaintext OTP.
update public.delivery_handover_otps
   set delivery_otp_hash = public.shield_otp_hash(task_id, delivery_otp),
       pickup_otp_hash   = public.shield_otp_hash(task_id, pickup_otp)
 where delivery_otp is not null;
