/**
 * Rider application — how somebody becomes a rider, from inside the rider app.
 *
 * ── THE LOOP THIS REPLACES ───────────────────────────────────────────────────
 * A rider account is ordinary auth (phone OTP) plus the `rider` role row in
 * `user_roles`. When someone signed in who did not hold that row, `RiderApp`
 * sent them back to `LoginOtpScreen`, which verified the phone again and had no
 * `rider` role again — an infinite sign-in loop with no explanation.
 *
 * The door belongs in front of `RiderTabs`, not behind a second OTP prompt:
 * show the application status (`none`, `pending`, `rejected`), submit a request
 * through `submit_verification_request('rider')`, and re-read both the request
 * and `my_roles()` once the admin has decided.
 *
 * ── PRIVACY (DPDP) ───────────────────────────────────────────────────────────
 * No raw Aadhaar, no PAN, no full licence number. `submit_verification_request`
 * strips full document keys defensively on the server, and this hook refuses
 * them before they ever reach the wire: masked last-4 chars, vehicle number,
 * vehicle type, zone, and payout UPI VPA only.
 */
import { useCallback, useEffect, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';

export type RiderApplicationStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type RiderApplicationLoad = 'loading' | 'ready' | 'error' | 'offline';

export interface RiderApplication {
  status: RiderApplicationStatus;
  reviewNote: string | null;
  submittedAt: string | null;
}

export type SubmitError = 'name' | 'phone' | 'pending' | 'auth' | 'offline' | 'aadhaar' | 'generic';

export interface SubmitInput {
  fullName: string;
  vehicleType?: string;
  vehicleNumber: string;
  dlLast4: string;
  aadhaarLast4?: string;
  upiId?: string;
  zone?: string;
}

export interface RiderApplicationState extends RiderApplication {
  load: RiderApplicationLoad;
  refresh: () => Promise<void>;
  submit: (input: SubmitInput) => Promise<{ ok: true } | { ok: false; reason: SubmitError }>;
}

const EMPTY: RiderApplication = { status: 'none', reviewNote: null, submittedAt: null };

interface VerificationRow {
  kind: string;
  status: string;
  review_note: string | null;
  submitted_at: string | null;
}

function toStatus(row: VerificationRow | undefined): RiderApplicationStatus {
  if (!row) return 'none';
  if (row.status === 'approved') return 'approved';
  if (row.status === 'rejected') return 'rejected';
  return 'pending';
}

function readLatestRiderRequest(data: unknown): RiderApplication {
  if (!Array.isArray(data)) return EMPTY;
  const rows = data as VerificationRow[];
  const riderRow = rows.find((r) => r.kind === 'rider');
  if (!riderRow) return EMPTY;
  return {
    status: toStatus(riderRow),
    reviewNote: riderRow.review_note ?? null,
    submittedAt: riderRow.submitted_at ?? null,
  };
}

export function useRiderApplication(enabled = true): RiderApplicationState {
  const [application, setApplication] = useState<RiderApplication>(EMPTY);
  const [load, setLoad] = useState<RiderApplicationLoad>('loading');

  const refresh = useCallback(async () => {
    if (!enabled) return;
    if (!isSupabaseConfigured()) {
      setLoad('offline');
      return;
    }
    setLoad((prev) => (prev === 'ready' ? prev : 'loading'));
    try {
      const { data, error } = await withTimeout(supabase.rpc('my_verification_requests'));
      if (error) {
        setLoad('error');
        return;
      }
      setApplication(readLatestRiderRequest(data));
      setLoad('ready');
    } catch {
      setLoad('error');
    }
  }, [enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const submit = useCallback<RiderApplicationState['submit']>(
    async ({ fullName, vehicleType, vehicleNumber, dlLast4, aadhaarLast4, upiId, zone }) => {
      const name = fullName.trim();
      if (name.length < 2 || name.length > 80) {
        return { ok: false, reason: 'name' };
      }
      const cleanAadhaar4 = (aadhaarLast4 ?? '').trim();
      if (cleanAadhaar4.length > 0 && !/^\d{4}$/.test(cleanAadhaar4)) {
        return { ok: false, reason: 'aadhaar' };
      }

      if (!isSupabaseConfigured()) {
        return { ok: false, reason: 'offline' };
      }

      try {
        const { data: sessionData } = await withTimeout(supabase.auth.getSession());
        const user = sessionData.session?.user ?? null;
        if (!user) return { ok: false, reason: 'auth' };

        const phone = phoneFromSession(user.phone);
        if (!phone) return { ok: false, reason: 'phone' };

        const payload: Record<string, string> = {};
        const vType = (vehicleType ?? '').trim();
        const veh = vehicleNumber.trim().toUpperCase();
        const dl = dlLast4.trim().toUpperCase().slice(-4);
        const cleanUpi = (upiId ?? '').trim();
        const cleanZone = (zone ?? '').trim();

        if (vType) payload.vehicle_type = vType;
        if (veh) payload.vehicle_number = veh;
        if (dl) payload.dl_last4 = dl;
        if (cleanAadhaar4.length === 4) payload.aadhaar_last4 = cleanAadhaar4;
        if (cleanUpi.includes('@')) payload.upi_id = cleanUpi;
        if (cleanZone) payload.zone = cleanZone;

        const { error } = await withTimeout(
          supabase.rpc('submit_verification_request', {
            p_kind: 'rider',
            p_display_name: name,
            p_phone: phone,
            p_payload: payload,
            p_note: veh ? `${vType || 'Rider'} · ${veh}` : null,
          }),
        );
        if (error) {
          return { ok: false, reason: mapSubmitError(error.message) };
        }
        await refresh();
        return { ok: true };
      } catch {
        return { ok: false, reason: 'generic' };
      }
    },
    [refresh],
  );

  return {
    ...application,
    load,
    refresh,
    submit,
  };
}

function phoneFromSession(raw: string | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10) return null;
  return raw;
}

function mapSubmitError(message: string): SubmitError {
  if (/Authentication required/i.test(message)) return 'auth';
  if (/already pending/i.test(message)) return 'pending';
  if (/Naam 2-80/i.test(message)) return 'name';
  return 'generic';
}
