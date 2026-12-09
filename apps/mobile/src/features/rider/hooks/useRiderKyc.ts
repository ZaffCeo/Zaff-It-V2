/**
 * Rider KYC — the live half of RiderShiftKycScreen.
 *
 * The screen gated "go online" behind verified documents and a shift selfie,
 * and showed `DEFAULT_PROFILE`: Imran Ansari, RJ-21-SB-4821, four documents all
 * green (DL valid till Oct 2031, RC, Aadhaar e-KYC, UPI penny-drop). None of it
 * was any rider's. Worse for the gate itself: since the profile was a constant,
 * `allDocsVerified` was always true and `canGoOnline` depended only on the
 * selfie checkbox — the verification gate the screen exists to enforce.
 *
 * ## Where the truth lives
 *
 *   verification_requests  one row per submitted document/kind, with status
 *                          pending / approved / rejected and an admin review
 *                          note. `my_verification_requests` returns the
 *                          caller's own rows.
 *   rider_duty_state       is_on_duty, the same column the allocator reads.
 *   profiles               full_name, for the header.
 *
 * Vehicle number and zone are not stored per rider anywhere in this schema, so
 * they are shown only when a verification payload carries them; otherwise the
 * screen says they are on file rather than inventing RJ-21-SB-4821.
 *
 * ## The selfie
 *
 * A real selfie capture needs a camera permission flow plus an upload to R2.
 * Until R2 keys exist (docs/LAUNCH_KEYS.md §B10) there is nothing to upload to
 * — so `captureSelfie` reports honestly that it could not verify, and the gate
 * stays closed. It does NOT flip the flag to make the screen look finished: an
 * unverified rider carrying cash is the one thing this gate exists to stop.
 */
import { useCallback } from 'react';

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import type { DocVerifyStatus, RiderKycProfile } from '@/features/rider/kyc-types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

type VerificationRow = {
  id: string;
  kind: string;
  status: string;
  display_name: string | null;
  payload: Record<string, unknown> | null;
  review_note: string | null;
  created_at: string;
};

/** Admin vocabulary → the three states the screen renders. */
function toDocStatus(status: string): DocVerifyStatus {
  switch (status) {
    case 'approved':
    case 'verified':
      return 'verified';
    case 'rejected':
      return 'rejected';
    default:
      // pending / submitted / in_review all mean the same thing to a rider:
      // wait. Collapsing them keeps the screen from inventing stages nobody
      // told the rider about.
      return 'pending';
  }
}

const KIND_LABELS: Record<string, string> = {
  rider_kyc: 'Rider KYC',
  driving_license: 'Driving License (DL)',
  vehicle_rc: 'Vehicle RC',
  aadhaar: 'Aadhaar e-KYC',
  upi: 'UPI / Bank Penny-Drop',
  selfie: 'Shift selfie',
};

function labelFor(kind: string): string {
  return KIND_LABELS[kind] ?? kind.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function detailFor(row: VerificationRow): string {
  if (row.status === 'rejected') {
    return row.review_note !== null ? `Rejected — ${row.review_note}` : 'Rejected — resubmit';
  }
  const vehicle = row.payload?.['vehicle_number'];
  if (typeof vehicle === 'string' && vehicle.length > 0) return vehicle;
  const upi = row.payload?.['upi_id'];
  if (typeof upi === 'string' && upi.length > 0) return upi;
  return toDocStatus(row.status) === 'verified' ? 'Verified by Zaff-It ops' : 'Under review';
}

const EMPTY_PROFILE: RiderKycProfile = {
  riderId: '',
  riderName: '',
  vehicleNumber: '',
  zoneName: 'Makrana Zone',
  documents: [],
  shiftSelfieVerified: false,
  shiftSelfieTimestamp: null,
  isOnline: false,
};

export type RiderKycFeed = {
  profile: RiderKycProfile;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  captureSelfie: () => Promise<{ verified: boolean; timestamp: string } | null>;
  goOnline: () => Promise<boolean>;
};

export function useRiderKyc(): RiderKycFeed {
  const feed = useScreenLoad<RiderKycProfile>({
    initial: EMPTY_PROFILE,
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user.id ?? null;
      if (uid === null) return EMPTY_PROFILE;

      const [{ data: profileRow }, { data: verifications }, { data: duty }] = await Promise.all([
        supabase.from('profiles').select('full_name').eq('id', uid).maybeSingle(),
        supabase
          .from('verification_requests')
          .select('id, kind, status, display_name, payload, review_note, created_at')
          .order('created_at', { ascending: false }),
        supabase.from('rider_duty_state').select('is_on_duty').eq('rider_id', uid).maybeSingle(),
      ]);

      const rows = (verifications ?? []) as unknown as VerificationRow[];

      // Latest row per kind: a rider who was rejected and resubmitted should
      // see the resubmission, not the old rejection.
      const latest = new Map<string, VerificationRow>();
      for (const r of rows) {
        if (!latest.has(r.kind)) latest.set(r.kind, r);
      }

      const vehicleRow = rows.find((r) => typeof r.payload?.['vehicle_number'] === 'string');
      const vehicleNumber =
        typeof vehicleRow?.payload?.['vehicle_number'] === 'string'
          ? (vehicleRow.payload['vehicle_number'] as string)
          : '';

      return {
        riderId: uid,
        riderName: (profileRow as { full_name?: string } | null)?.full_name ?? 'Rider',
        vehicleNumber,
        zoneName: 'Makrana Zone',
        documents: [...latest.values()].map((r) => ({
          id: r.id,
          label: labelFor(r.kind),
          detail: detailFor(r),
          status: toDocStatus(r.status),
        })),
        // Both stay false/null until a camera + R2 pipeline exists — see header.
        shiftSelfieVerified: false,
        shiftSelfieTimestamp: null,
        isOnline: Boolean((duty as { is_on_duty?: boolean } | null)?.is_on_duty),
      };
    }, []),
  });

  const captureSelfie = useCallback(async (): Promise<{
    verified: boolean;
    timestamp: string;
  } | null> => {
    // No camera pipeline and no R2 bucket yet — see the header. Reporting a
    // false verification would open the cash-carrying gate the screen enforces.
    return { verified: false, timestamp: new Date().toISOString() };
  }, []);

  const goOnline = useCallback(async (): Promise<boolean> => {
    const result = await feed.run(async () => {
      const { error } = await supabase.rpc('rider_set_duty', { p_on_duty: true });
      if (error) throw new Error(error.message);
    });
    if (result.ok) await feed.reload();
    return result.ok;
  }, [feed]);

  return {
    profile: feed.data,
    loading: feed.loading,
    error: feed.error,
    reload: feed.reload,
    captureSelfie,
    goOnline,
  };
}
