/**
 * Rider KYC — the live half of RiderShiftKycScreen.
 *
 * Reads `verification_requests` (where `kind = 'rider'` as enforced by 043's
 * CHECK constraint, plus any granular doc rows if present), `rider_duty_state`,
 * and `profiles.full_name`.
 *
 * Decomposes the structured rider verification payload (`dl_last4`,
 * `vehicle_number`, `aadhaar_last4`, `upi_id`) into the 4 checklist rows shown
 * in the KYC tab, supports submitting KYC/payout updates via
 * `submit_verification_request('rider', ...)`, and wires the live shift selfie
 * honestly to ZISE (`rider_shift_selfie` private upload) without ever faking
 * `verified: true` when storage or camera permission is absent.
 */
import { useCallback, useState } from 'react';

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import { useProductPhoto } from '@/features/zise/useProductPhoto';
import type { RiderKycProfile } from '@/features/rider/kyc-types';
import { buildRiderKycDocuments, strField, type RiderVerificationRow } from '../kyc-documents.ts';
import { loadTodayShiftSelfie, saveTodayShiftSelfie } from '@/features/rider/shiftSelfieStore';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

const EMPTY_PROFILE: RiderKycProfile = {
  riderId: '',
  riderName: '',
  vehicleNumber: '',
  vehicleType: 'Bike / Scooter',
  zoneName: 'Makrana Zone',
  dlLast4: '',
  aadhaarLast4: '',
  upiId: '',
  latestRequestStatus: 'none',
  reviewNote: null,
  documents: [],
  shiftSelfieVerified: false,
  shiftSelfieTimestamp: null,
  isOnline: false,
};

export type RiderKycUpdateDraft = {
  fullName: string;
  vehicleType: string;
  vehicleNumber: string;
  dlLast4: string;
  aadhaarLast4: string;
  upiId: string;
  zoneName: string;
};

export type RiderKycFeed = {
  profile: RiderKycProfile;
  loading: boolean;
  error: string | null;
  actionError: string | null;
  selfieError: string | null;
  reload: () => Promise<void>;
  captureSelfie: () => Promise<{
    verified: boolean;
    timestamp: string | null;
    error?: string;
  } | null>;
  goOnline: () => Promise<boolean>;
  submitKycUpdate: (draft: RiderKycUpdateDraft) => Promise<{ ok: boolean; error?: string }>;
};

export function useRiderKyc(): RiderKycFeed {
  const selfiePhoto = useProductPhoto();
  const [selfieVerifiedAt, setSelfieVerifiedAt] = useState<string | null>(null);
  const [selfieError, setSelfieError] = useState<string | null>(null);

  const feed = useScreenLoad<RiderKycProfile>({
    initial: EMPTY_PROFILE,
    load: useCallback(async (): Promise<RiderKycProfile> => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user.id ?? null;
      if (uid === null) return EMPTY_PROFILE;

      const [storedSelfie, { data: profileRow }, { data: verifications }, { data: duty }] =
        await Promise.all([
          selfieVerifiedAt ? Promise.resolve(selfieVerifiedAt) : loadTodayShiftSelfie(uid),
          supabase.from('profiles').select('full_name').eq('id', uid).maybeSingle(),
          supabase
            .from('verification_requests')
            .select('id, kind, status, display_name, payload, review_note, created_at')
            .eq('user_id', uid)
            .order('created_at', { ascending: false }),
          supabase.from('rider_duty_state').select('is_on_duty').eq('rider_id', uid).maybeSingle(),
        ]);

      const effectiveSelfieStamp = selfieVerifiedAt ?? storedSelfie;
      if (effectiveSelfieStamp && !selfieVerifiedAt) {
        setSelfieVerifiedAt(effectiveSelfieStamp);
      }

      const rows = (verifications ?? []) as unknown as RiderVerificationRow[];
      const latestRider = rows.find((r) => r.kind === 'rider') ?? rows[0];
      const payload = latestRider?.payload ?? null;

      const vehicleNumber = strField(payload, 'vehicle_number') || strField(payload, 'vehicle');
      const vehicleType = strField(payload, 'vehicle_type') || 'Bike / Scooter';
      const zoneName = strField(payload, 'zone') || 'Makrana Zone';
      const dlLast4 = strField(payload, 'dl_last4');
      const aadhaarLast4 = strField(payload, 'aadhaar_last4') || strField(payload, 'govt_id_last4');
      const upiId = strField(payload, 'upi_id');

      const rawReqStatus = latestRider?.status;
      const latestRequestStatus: NonNullable<RiderKycProfile['latestRequestStatus']> =
        rawReqStatus === 'pending' || rawReqStatus === 'approved' || rawReqStatus === 'rejected'
          ? rawReqStatus
          : 'none';

      return {
        riderId: uid,
        riderName:
          (profileRow as { full_name?: string } | null)?.full_name ??
          latestRider?.display_name ??
          'Rider',
        vehicleNumber,
        vehicleType,
        zoneName,
        dlLast4,
        aadhaarLast4,
        upiId,
        latestRequestStatus,
        reviewNote: latestRider?.review_note ?? null,
        documents: buildRiderKycDocuments(rows),
        shiftSelfieVerified: effectiveSelfieStamp !== null,
        shiftSelfieTimestamp: effectiveSelfieStamp,
        isOnline: Boolean((duty as { is_on_duty?: boolean } | null)?.is_on_duty),
      };
    }, [selfieVerifiedAt]),
  });

  const captureSelfie = useCallback(async (): Promise<{
    verified: boolean;
    timestamp: string | null;
    error?: string;
  } | null> => {
    setSelfieError(null);
    const uploaded = await selfiePhoto.pickAndUpload({
      purpose: 'rider_shift_selfie',
      capture: 'camera',
    });
    if (!uploaded) {
      if (selfiePhoto.failure) {
        setSelfieError(selfiePhoto.failure);
        return { verified: false, timestamp: null, error: selfiePhoto.failure };
      }
      return null;
    }
    const stamp = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });
    setSelfieVerifiedAt(stamp);
    if (feed.data.riderId) {
      await saveTodayShiftSelfie(feed.data.riderId, stamp);
    }
    await feed.reload();
    return { verified: true, timestamp: stamp };
  }, [feed, selfiePhoto]);

  const submitKycUpdate = useCallback(
    async (draft: RiderKycUpdateDraft): Promise<{ ok: boolean; error?: string }> => {
      if (!isSupabaseConfigured()) return { ok: false, error: OFFLINE_MESSAGE };
      const { data: sess } = await supabase.auth.getSession();
      const user = sess.session?.user;
      if (!user) return { ok: false, error: 'Authentication required' };

      const payload: Record<string, string> = {
        vehicle_type: draft.vehicleType.trim() || 'Bike / Scooter',
        zone: draft.zoneName.trim() || 'Makrana Central',
      };
      const veh = draft.vehicleNumber.trim().toUpperCase();
      const dl = draft.dlLast4
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(-4);
      const aadhaar4 = draft.aadhaarLast4.replace(/\D/g, '').slice(-4);
      const upi = draft.upiId.trim();

      if (veh) payload.vehicle_number = veh;
      if (dl.length === 4) payload.dl_last4 = dl;
      if (aadhaar4.length === 4) payload.aadhaar_last4 = aadhaar4;
      if (upi.includes('@')) payload.upi_id = upi;

      const { error } = await supabase.rpc('submit_verification_request', {
        p_kind: 'rider',
        p_display_name: draft.fullName.trim() || feed.data.riderName || 'Rider',
        p_phone: user.phone ?? null,
        p_payload: payload,
        p_note: veh ? `KYC update · ${veh}` : 'Rider KYC & payout update',
      });
      if (error) return { ok: false, error: error.message };
      await feed.reload();
      return { ok: true };
    },
    [feed],
  );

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
    actionError: feed.actionError,
    selfieError: selfieError ?? selfiePhoto.failure,
    reload: feed.reload,
    captureSelfie,
    goOnline,
    submitKycUpdate,
  };
}
