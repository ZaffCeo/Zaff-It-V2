/**
 * Live onboarding, KYC verification, catalog readiness & payout status for
 * the signed-in seller.
 *
 * Keeps all Supabase reads/writes out of UI screens so `MerchantStoreScreen`
 * and `MerchantDashboardScreen` share one source of truth.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

export type SellerKycState = 'verified' | 'pending' | 'rejected' | 'unsubmitted';

export interface SellerOnboardingStatus {
  loading: boolean;
  error: string | null;
  merchantId: string | null;
  storeId: string | null;
  businessName: string;
  storeName: string;
  phone: string;
  gstin: string;
  fssaiLicense: string;
  merchantKycStatus: SellerKycState;
  latestRequestStatus: 'none' | 'pending' | 'approved' | 'rejected';
  reviewNote: string | null;
  submittedAt: string | null;
  submittedUpiId: string | null;
  submittedPanLast4: string | null;
  payoutAccountStatus: 'verified' | 'pending' | 'rejected' | 'none';
  payoutUpiOrAccount: string | null;
  hasProfileAndHours: boolean;
  productCount: number;
  isStoreOpen: boolean;
  completedSteps: number;
  totalSteps: number;
  reload: () => Promise<void>;
  submitKyc: (draft: {
    ownerName: string;
    gstin: string;
    fssai: string;
    panLast4: string;
    upiId: string;
    docAssetId?: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
}

function normalizeMerchantKyc(
  merchantKyc: string | null | undefined,
  reqStatus: 'none' | 'pending' | 'approved' | 'rejected',
): SellerKycState {
  if (merchantKyc === 'verified' || reqStatus === 'approved') return 'verified';
  if (merchantKyc === 'rejected' || reqStatus === 'rejected') return 'rejected';
  if (reqStatus === 'pending' || merchantKyc === 'pending') return 'pending';
  return 'unsubmitted';
}

export function useSellerOnboardingStatus(): SellerOnboardingStatus {
  const mountedRef = useRef(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState({
    merchantId: null as string | null,
    storeId: null as string | null,
    businessName: '',
    storeName: '',
    phone: '',
    gstin: '',
    fssaiLicense: '',
    merchantKycStatus: 'unsubmitted' as SellerKycState,
    latestRequestStatus: 'none' as 'none' | 'pending' | 'approved' | 'rejected',
    reviewNote: null as string | null,
    submittedAt: null as string | null,
    submittedUpiId: null as string | null,
    submittedPanLast4: null as string | null,
    payoutAccountStatus: 'none' as 'verified' | 'pending' | 'rejected' | 'none',
    payoutUpiOrAccount: null as string | null,
    hasProfileAndHours: false,
    productCount: 0,
    isStoreOpen: false,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      if (mountedRef.current) {
        setError(OFFLINE_MESSAGE);
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data: sess } = await withTimeout(supabase.auth.getSession());
      const uid = sess.session?.user?.id ?? null;
      if (!uid) {
        if (mountedRef.current) setLoading(false);
        return;
      }

      const [{ data: merchant }, { data: verifs }] = await Promise.all([
        withTimeout(
          supabase
            .from('merchants')
            .select('id, business_name, phone, gstin, fssai_license, kyc_status')
            .eq('owner_user_id', uid)
            .maybeSingle(),
        ),
        withTimeout(
          supabase
            .from('verification_requests')
            .select('id, status, payload, review_note, created_at')
            .eq('user_id', uid)
            .eq('kind', 'seller')
            .order('created_at', { ascending: false })
            .limit(3),
        ),
      ]);

      const mRow = merchant as {
        id: string;
        business_name?: string | null;
        phone?: string | null;
        gstin?: string | null;
        fssai_license?: string | null;
        kyc_status?: string | null;
      } | null;

      const vRows = (verifs ?? []) as Array<{
        id: string;
        status: 'pending' | 'approved' | 'rejected';
        payload?: Record<string, unknown> | null;
        review_note?: string | null;
        created_at?: string | null;
      }>;
      const latestReq = vRows[0] ?? null;

      let storeId: string | null = null;
      let storeName = '';
      let isStoreOpen = false;
      let hasProfileAndHours = false;
      let productCount = 0;
      let payoutAccountStatus: 'verified' | 'pending' | 'rejected' | 'none' = 'none';
      let payoutUpiOrAccount: string | null = null;

      if (mRow?.id) {
        const { data: storeRow } = await withTimeout(
          supabase
            .from('stores')
            .select('id, name, address_line1, is_open, opens_at, closes_at')
            .eq('merchant_id', mRow.id)
            .limit(1)
            .maybeSingle(),
        );
        const sRow = storeRow as {
          id?: string;
          name?: string | null;
          address_line1?: string | null;
          is_open?: boolean | null;
          opens_at?: string | null;
          closes_at?: string | null;
        } | null;

        if (sRow?.id) {
          storeId = sRow.id;
          storeName = sRow.name ?? '';
          isStoreOpen = Boolean(sRow.is_open);
          hasProfileAndHours = Boolean(
            (sRow.name ?? '').trim().length >= 2 &&
            (sRow.address_line1 ?? '').trim().length >= 4 &&
            sRow.opens_at &&
            sRow.closes_at,
          );

          const { count } = await withTimeout(
            supabase
              .from('store_products')
              .select('id', { count: 'exact', head: true })
              .eq('store_id', sRow.id),
          );
          productCount = count ?? 0;

          try {
            const { data: payoutRow } = await withTimeout(
              supabase
                .from('seller_payout_accounts')
                .select('status, account_last4, ifsc, upi_vpa')
                .eq('store_id', sRow.id)
                .maybeSingle(),
            );
            const p = payoutRow as {
              status?: string;
              account_last4?: string | null;
              upi_vpa?: string | null;
            } | null;
            if (p) {
              if (p.status === 'verified') payoutAccountStatus = 'verified';
              else if (p.status === 'rejected') payoutAccountStatus = 'rejected';
              else payoutAccountStatus = 'pending';
              payoutUpiOrAccount =
                p.upi_vpa ?? (p.account_last4 ? `•••• ${p.account_last4}` : null);
            }
          } catch {
            // seller_payout_accounts may be unavailable if migration 145 is held
          }
        }
      }

      const payload = latestReq?.payload ?? {};
      const submittedUpiId = typeof payload['upi_id'] === 'string' ? payload['upi_id'] : null;
      const submittedPanLast4 =
        typeof payload['pan_last4'] === 'string' ? payload['pan_last4'] : null;

      if (payoutAccountStatus === 'none' && submittedUpiId) {
        payoutAccountStatus = 'pending';
        payoutUpiOrAccount = submittedUpiId;
      }

      const reqStatus = latestReq?.status ?? 'none';
      const merchantKycStatus = normalizeMerchantKyc(mRow?.kyc_status, reqStatus);

      if (mountedRef.current) {
        setState({
          merchantId: mRow?.id ?? null,
          storeId,
          businessName: mRow?.business_name ?? '',
          storeName,
          phone: mRow?.phone ?? sess.session?.user?.phone ?? '',
          gstin: mRow?.gstin ?? '',
          fssaiLicense: mRow?.fssai_license ?? '',
          merchantKycStatus,
          latestRequestStatus: reqStatus,
          reviewNote: latestReq?.review_note ?? null,
          submittedAt: latestReq?.created_at ?? null,
          submittedUpiId,
          submittedPanLast4,
          payoutAccountStatus,
          payoutUpiOrAccount,
          hasProfileAndHours,
          productCount,
          isStoreOpen,
        });
      }
    } catch (e) {
      if (mountedRef.current) {
        setError(e instanceof Error ? e.message : OFFLINE_MESSAGE);
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitKyc = useCallback(
    async (draft: {
      ownerName: string;
      gstin: string;
      fssai: string;
      panLast4: string;
      upiId: string;
      docAssetId?: string | null;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!isSupabaseConfigured()) return { ok: false, error: OFFLINE_MESSAGE };
      const owner = draft.ownerName.trim() || state.businessName || state.storeName || 'Merchant';
      const cleanGstin = draft.gstin.trim().toUpperCase();
      const cleanFssai = draft.fssai.replace(/\D/g, '').slice(0, 14);
      const cleanPan4 = draft.panLast4
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 4)
        .toUpperCase();
      const cleanUpi = draft.upiId.trim();

      try {
        if (state.merchantId && (cleanGstin || cleanFssai)) {
          await withTimeout(
            supabase
              .from('merchants')
              .update({
                ...(cleanGstin ? { gstin: cleanGstin } : {}),
                ...(cleanFssai ? { fssai_license: cleanFssai } : {}),
              })
              .eq('id', state.merchantId),
          );
        }

        const payload: Record<string, string> = {
          business_name: state.businessName || owner,
          store_name: state.storeName || owner,
        };
        if (cleanGstin) payload.gstin = cleanGstin;
        if (cleanFssai) payload.fssai = cleanFssai;
        if (cleanPan4.length === 4) payload.pan_last4 = cleanPan4;
        if (cleanUpi.includes('@')) payload.upi_id = cleanUpi;
        if (draft.docAssetId) payload.kyc_doc_asset_id = draft.docAssetId;

        const { error: rpcError } = await withTimeout(
          supabase.rpc('submit_verification_request', {
            p_kind: 'seller',
            p_display_name: owner,
            p_phone: state.phone || null,
            p_payload: payload,
            p_note: state.storeName || null,
          }),
        );
        if (rpcError) return { ok: false, error: rpcError.message };
        await load();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : OFFLINE_MESSAGE };
      }
    },
    [load, state.businessName, state.merchantId, state.phone, state.storeName],
  );

  const steps = [
    state.hasProfileAndHours,
    state.merchantKycStatus === 'verified',
    state.payoutAccountStatus === 'verified' || state.submittedUpiId !== null,
    state.productCount > 0,
    state.isStoreOpen,
  ];
  const completedSteps = steps.filter(Boolean).length;

  return {
    loading,
    error,
    ...state,
    completedSteps,
    totalSteps: steps.length,
    reload: load,
    submitKyc,
  };
}
