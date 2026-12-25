/**
 * Pure decomposition of `verification_requests` rows into the 4 Rider KYC
 * checklist entries (`dl`, `rc`, `aadhaar`, `upi`).
 *
 * Kept dependency-free so node --test can exercise real inputs without a
 * React Native runtime.
 */
import type { DocVerifyStatus, RiderDocKey, RiderKycDocument } from './kyc-types.ts';

export type RiderVerificationRow = {
  id: string;
  kind: string;
  status: string;
  display_name: string | null;
  payload: Record<string, unknown> | null;
  review_note: string | null;
  created_at: string;
};

export function toDocStatus(status: string): DocVerifyStatus {
  switch (status) {
    case 'approved':
    case 'verified':
      return 'verified';
    case 'rejected':
      return 'rejected';
    default:
      return 'pending';
  }
}

export function strField(payload: Record<string, unknown> | null, key: string): string {
  const val = payload?.[key];
  return typeof val === 'string' ? val.trim() : '';
}

const LEGACY_DOC_KEY_MAP: Record<string, RiderDocKey> = {
  driving_license: 'dl',
  vehicle_rc: 'rc',
  aadhaar: 'aadhaar',
  upi: 'upi',
};

export function buildRiderKycDocuments(rows: RiderVerificationRow[]): RiderKycDocument[] {
  const latestRider = rows.find((r) => r.kind === 'rider');
  if (!latestRider) {
    const latestByKind = new Map<string, RiderVerificationRow>();
    for (const r of rows) {
      if (!latestByKind.has(r.kind)) latestByKind.set(r.kind, r);
    }
    return [...latestByKind.values()].map((r) => {
      const docKey = LEGACY_DOC_KEY_MAP[r.kind];
      return {
        id: r.id,
        docKey,
        label: docKey ?? r.kind.replace(/_/g, ' '),
        detail: r.review_note ?? toDocStatus(r.status),
        status: toDocStatus(r.status),
      };
    });
  }

  const baseStatus = toDocStatus(latestRider.status);
  const payload = latestRider.payload;
  const dl4 = strField(payload, 'dl_last4');
  const veh = strField(payload, 'vehicle_number') || strField(payload, 'vehicle');
  const aadhaar4 = strField(payload, 'aadhaar_last4') || strField(payload, 'govt_id_last4');
  const upi = strField(payload, 'upi_id');

  const statusOrPending = (hasValue: boolean): DocVerifyStatus =>
    !hasValue ? (baseStatus === 'rejected' ? 'rejected' : 'pending') : baseStatus;

  const rejectionSuffix =
    latestRider.status === 'rejected' && latestRider.review_note
      ? ` — ${latestRider.review_note}`
      : '';

  return [
    {
      id: `${latestRider.id}-dl`,
      docKey: 'dl',
      label: 'dl',
      detail: dl4 ? `•••• ${dl4}${rejectionSuffix}` : `__MISSING__${rejectionSuffix}`,
      status: statusOrPending(dl4.length > 0),
    },
    {
      id: `${latestRider.id}-rc`,
      docKey: 'rc',
      label: 'rc',
      detail: veh ? `${veh}${rejectionSuffix}` : `__MISSING__${rejectionSuffix}`,
      status: statusOrPending(veh.length > 0),
    },
    {
      id: `${latestRider.id}-aadhaar`,
      docKey: 'aadhaar',
      label: 'aadhaar',
      detail: aadhaar4 ? `•••• ${aadhaar4}${rejectionSuffix}` : `__MISSING__${rejectionSuffix}`,
      status: statusOrPending(aadhaar4.length > 0),
    },
    {
      id: `${latestRider.id}-upi`,
      docKey: 'upi',
      label: 'upi',
      detail: upi ? `${upi}${rejectionSuffix}` : `__MISSING__${rejectionSuffix}`,
      status: statusOrPending(upi.length > 0),
    },
  ];
}
