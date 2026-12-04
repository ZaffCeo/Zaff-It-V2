/**
 * Rider KYC vocabulary — shared by RiderShiftKycScreen and useRiderKyc.
 * Lives here so the hook does not import from screens/ (arch guard: cycle).
 */

export type KycLoadState = 'ready' | 'loading' | 'empty' | 'error';

export type DocVerifyStatus = 'verified' | 'pending' | 'rejected';

export interface RiderKycProfile {
  riderId: string;
  riderName: string;
  vehicleNumber: string;
  zoneName: string;
  documents: {
    id: string;
    label: string;
    detail: string;
    status: DocVerifyStatus;
  }[];
  shiftSelfieVerified: boolean;
  shiftSelfieTimestamp: string | null;
  isOnline: boolean;
}
