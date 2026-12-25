/**
 * Rider KYC vocabulary — shared by RiderShiftKycScreen and useRiderKyc.
 * Lives here so the hook does not import from screens/ (arch guard: cycle).
 */

export type KycLoadState = 'ready' | 'loading' | 'empty' | 'error';

export type DocVerifyStatus = 'verified' | 'pending' | 'rejected';

export type RiderDocKey = 'dl' | 'rc' | 'aadhaar' | 'upi';

export interface RiderKycDocument {
  id: string;
  docKey?: RiderDocKey;
  label: string;
  detail: string;
  status: DocVerifyStatus;
}

export interface RiderKycProfile {
  riderId: string;
  riderName: string;
  vehicleNumber: string;
  vehicleType?: string;
  zoneName: string;
  dlLast4?: string;
  aadhaarLast4?: string;
  upiId?: string;
  latestRequestStatus?: 'none' | 'pending' | 'approved' | 'rejected';
  reviewNote?: string | null;
  documents: RiderKycDocument[];
  shiftSelfieVerified: boolean;
  shiftSelfieTimestamp: string | null;
  isOnline: boolean;
}
