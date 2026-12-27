/**
 * Admin Approvals — unified verification queue (backlog #3, doc §12).
 * One pipeline for seller / rider / service_provider applications:
 * submit (customer) -> review (Zaff office) -> approve grants the earned role
 * (server-side via admin_decide_verification; seller approval also verifies
 * merchant KYC). Reject requires a reason (enforced server-side).
 *
 * Data truth: admin_list_verification_requests / admin_decide_verification.
 * DPDP note: payloads hold masked doc refs only (last-4, booleans, photo refs).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { getTranslation, type TranslationDictionary } from '@/i18n';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  BRAND_COLORS,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  SURFACE_LIGHT,
} from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { formatPaise } from '@/store/useAppStore';
import { ScreenBackChip } from '@/components/Chrome';
import { styles } from './adminApprovalsStyles';
import { RejectReasonDialog } from '@/features/admin/components/RejectReasonDialog';
import { ReuseReportsQueue } from '@/features/admin/components/ReuseReportsQueue';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

type VKind = 'seller' | 'rider' | 'service_provider';
type VStatus = 'pending' | 'approved' | 'rejected';

type VerificationRequest = {
  id: string;
  kind: VKind;
  display_name: string;
  phone: string | null;
  payload: Record<string, unknown>;
  note: string | null;
  status: VStatus;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

type ReturnItem = {
  id: string;
  status: string;
  reason: string;
  description: string | null;
  refund_mode: string | null;
  refund_amount_paise: number | null;
  decision_note: string | null;
  created_at: string;
  order_id: string;
  order_number: string;
  payment_method: string;
  order_total_paise: number;
  customer_name: string | null;
  customer_phone: string | null;
  store_name: string | null;
};

const RETURN_REASON_LABEL: Record<string, string> = {
  damaged: 'Damaged / broken',
  wrong_item: 'Wrong item',
  missing_item: 'Item missing',
  quality: 'Poor quality',
  not_as_described: 'Not as described',
  late: 'Very late',
  other: 'Other',
};

const KIND_META: Record<VKind, { icon: keyof typeof Ionicons.glyphMap; tint: string }> = {
  seller: { icon: 'storefront-outline', tint: BRAND_COLORS.goldInkDeep },
  rider: { icon: 'bicycle-outline', tint: '#0B6BA8' },
  service_provider: { icon: 'build-outline', tint: '#7A3E00' },
};

/**
 * Group heading for a kind of applicant, in the reviewer's language.
 *
 * The labels used to sit in `KIND_META` as literals, which meant the three headings and
 * the reject dialog's subject line (`name (Seller / Shop)`) were the only English left on
 * a screen whose whole job is reading what people wrote.
 */
function kindLabel(kind: VKind, t: TranslationDictionary): string {
  switch (kind) {
    case 'seller':
      return t.apvKindSeller;
    case 'service_provider':
      return t.apvKindServicePro;
    default:
      return t.apvKindRider;
  }
}

const PAYLOAD_LABELS: Record<string, string> = {
  services: 'Services',
  id_type: 'ID type',
  govt_id_last4: 'ID last-4',
  aadhaar_last4: 'Aadhaar last-4',
  dl_last4: 'DL last-4',
  pan_last4: 'PAN last-4',
  vehicle_type: 'Vehicle type',
  vehicle_number: 'Vehicle no.',
  vehicle: 'Vehicle',
  zone: 'Zone',
  city: 'City',
  pincode: 'Pincode',
  experience: 'Experience',
  business_name: 'Business',
  store_name: 'Store',
  upi_id: 'UPI ID',
  fssai: 'FSSAI',
  gstin: 'GSTIN',
  kyc_doc_asset_id: 'KYC doc uploaded',
};

const STATUS_LABEL: Record<VStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

const timeAgo = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h`;
  return `${Math.floor(mins / 1440)}d`;
};

const payloadChips = (payload: Record<string, unknown>) =>
  Object.entries(payload)
    .filter(([k]) => PAYLOAD_LABELS[k])
    .map(([k, v]) => ({
      label: `${PAYLOAD_LABELS[k]}: ${
        Array.isArray(v) ? (v as unknown[]).map(String).join(', ') : String(v)
      }`,
    }));

export const AdminApprovalsScreen: React.FC = () => {
  /*
   * `language` is also passed straight to `translateTemplate` at a few call sites, so the
   * dictionary is derived from the same read rather than from a second store subscription.
   */
  const language = useAppStore((s) => s.language);
  const t = useMemo(() => getTranslation(language), [language]);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const dark = colorScheme === 'dark';
  const surface = dark ? SURFACE_DARK : SURFACE_LIGHT;

  const [statusFilter, setStatusFilter] = useState<VStatus>('pending');
  const [items, setItems] = useState<VerificationRequest[]>([]);
  /* null = "we could not ask", which is not the same as "nothing waiting".
   * The badge used to fall back to 0 on an RPC error, so a failed load read as
   * an empty queue and an admin walked away from live approval requests. */
  const [counts, setCounts] = useState<Record<VStatus, number | null>>({
    pending: null,
    approved: null,
    rejected: null,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectFor, setRejectFor] = useState<VerificationRequest | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectErr, setRejectErr] = useState<string | null>(null);

  const flash = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2800);
  }, []);

  // ── Returns & Disputes queue (wave 048/050) ──────────────────────────
  const [queueMode, setQueueMode] = useState<'verifications' | 'returns' | 'reports'>(
    'verifications',
  );
  const [reportsRefresh, setReportsRefresh] = useState(0);
  const [returns, setReturns] = useState<ReturnItem[]>([]);
  const [returnsLoading, setReturnsLoading] = useState(false);
  const [returnsErr, setReturnsErr] = useState<string | null>(null);
  const [returnBusyId, setReturnBusyId] = useState<string | null>(null);
  const [returnRejectFor, setReturnRejectFor] = useState<ReturnItem | null>(null);
  const [returnRejectNote, setReturnRejectNote] = useState('');
  const [returnRejectErr, setReturnRejectErr] = useState<string | null>(null);

  const returnsSeq = useRef(0);
  const loadReturns = useCallback(async () => {
    const seq = ++returnsSeq.current;
    if (!isSupabaseConfigured()) {
      setReturnsErr(OFFLINE_MESSAGE);
      setReturnsLoading(false);
      return;
    }
    setReturnsErr(null);
    setReturnsLoading(true);
    try {
      const { data, error } = await withTimeout(supabase.rpc('admin_list_returns'));
      if (error) throw new Error(error.message);
      if (seq === returnsSeq.current) {
        setReturns((Array.isArray(data) ? data : []) as ReturnItem[]);
      }
    } catch (e) {
      if (seq === returnsSeq.current) {
        setReturnsErr(e instanceof Error ? e.message : 'Returns load fail');
      }
    } finally {
      if (seq === returnsSeq.current) setReturnsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (queueMode === 'returns') void loadReturns();
  }, [queueMode, loadReturns]);

  const decideReturn = useCallback(
    async (ret: ReturnItem, decision: 'approve' | 'reject', note?: string) => {
      if (returnBusyId) return;
      setReturnBusyId(ret.id);
      setReturnRejectErr(null);
      try {
        const { data, error } = await supabase.rpc('decide_return_request', {
          p_return_id: ret.id,
          p_decision: decision,
          p_note: note ?? null,
        });
        if (error) throw new Error(error.message);
        const res = (data ?? {}) as { ok?: boolean };
        if (!res.ok) throw new Error('Decision fail');
        flash(
          decision === 'approve'
            ? `${ret.order_number} return approved ✓ (${ret.refund_mode ?? ''})`
            : `${ret.order_number} return rejected`,
        );
        setReturnRejectFor(null);
        setReturnRejectNote('');
        await loadReturns();
      } catch (e) {
        const m = e instanceof Error ? e.message : 'Decision fail';
        if (decision === 'reject') setReturnRejectErr(m);
        else flash(m);
      } finally {
        setReturnBusyId(null);
      }
    },
    [returnBusyId, flash, loadReturns],
  );

  const creditWallet = useCallback(
    async (ret: ReturnItem) => {
      if (returnBusyId) return;
      setReturnBusyId(ret.id);
      try {
        const { data, error } = await supabase.rpc('complete_manual_refund', {
          p_return_id: ret.id,
        });
        if (error) throw new Error(error.message);
        const res = (data ?? {}) as { ok?: boolean; coins_credited?: number };
        if (!res.ok) throw new Error('Credit fail');
        flash(`${ret.order_number}: ${res.coins_credited ?? 0} coins credited to wallet`);
        await loadReturns();
      } catch (e) {
        flash(e instanceof Error ? e.message : 'Credit fail');
      } finally {
        setReturnBusyId(null);
      }
    },
    [returnBusyId, flash, loadReturns],
  );

  const rzpRefund = useCallback(
    async (ret: ReturnItem) => {
      if (returnBusyId) return;
      setReturnBusyId(ret.id);
      try {
        const { data: sessionData } = await withTimeout(supabase.auth.getSession());
        const token = sessionData.session?.access_token ?? '';
        const fnUrl = `${SUPABASE_FUNCTIONS_URL}/razorpay-create-refund`;
        // Bearer token sirf HTTPS par jaata hai (localhost dev stack exception)
        if (!/^https:\/\//i.test(fnUrl) && !/^https:\/\/localhost(:\d+)?\//i.test(fnUrl)) {
          throw new Error('Function URL is not HTTPS — refund request cancelled');
        }
        const res = await fetch(fnUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ return_id: ret.id }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          deduplicated?: boolean;
          razorpay_refund_id?: string | null;
          error?: { message?: string };
        };
        if (!res.ok) throw new Error(json.error?.message ?? 'Refund fail');
        flash(
          json.deduplicated
            ? `${ret.order_number}: refund already in progress`
            : `${ret.order_number}: refund initiated ✓ (${json.razorpay_refund_id ?? ''})`,
        );
        await loadReturns();
      } catch (e) {
        flash(e instanceof Error ? e.message : 'Refund fail');
      } finally {
        setReturnBusyId(null);
      }
    },
    [returnBusyId, flash, loadReturns],
  );

  const loadCounts = useCallback(async () => {
    const next: Record<VStatus, number | null> = { pending: null, approved: null, rejected: null };
    await Promise.all(
      (['pending', 'approved', 'rejected'] as VStatus[]).map(async (st) => {
        if (!isSupabaseConfigured()) return;
        const { data, error } = await withTimeout(
          supabase.rpc('admin_list_verification_requests', { p_status: st }),
        );
        next[st] = error ? null : Array.isArray(data) ? data.length : 0;
      }),
    );
    setCounts(next);
  }, []);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setErr(OFFLINE_MESSAGE);
      setLoading(false);
      return;
    }
    setErr(null);
    try {
      const { data, error } = await supabase.rpc('admin_list_verification_requests', {
        p_status: statusFilter,
      });
      if (error) throw new Error(error.message);
      setItems((Array.isArray(data) ? data : []) as VerificationRequest[]);
      void loadCounts();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Load fail');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, loadCounts]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (queueMode === 'returns') await loadReturns();
    else if (queueMode === 'reports') setReportsRefresh((n) => n + 1);
    else await load();
    setRefreshing(false);
  }, [queueMode, load, loadReturns]);

  const decide = useCallback(
    async (req: VerificationRequest, decision: 'approved' | 'rejected', note?: string) => {
      if (busyId) return;
      setBusyId(req.id);
      try {
        const { data, error } = await supabase.rpc('admin_decide_verification', {
          p_request_id: req.id,
          p_decision: decision,
          p_review_note: note ?? null,
        });
        if (error) throw new Error(error.message);
        const res = (data ?? {}) as { ok?: boolean; role_granted?: string | null };
        if (!res.ok) throw new Error('Decision fail');
        flash(
          decision === 'approved'
            ? `${req.display_name} approved ✓ role: ${res.role_granted ?? ''}`
            : `${req.display_name} rejected — note saved`,
        );
        setRejectFor(null);
        setRejectNote('');
        await load();
      } catch (e) {
        const m = e instanceof Error ? e.message : 'Decision fail';
        if (decision === 'rejected') setRejectErr(m);
        else flash(m);
      } finally {
        setBusyId(null);
      }
    },
    [busyId, flash, load],
  );

  const grouped = useMemo(() => {
    const byKind: Record<VKind, VerificationRequest[]> = {
      seller: [],
      rider: [],
      service_provider: [],
    };
    for (const r of items) if (byKind[r.kind]) byKind[r.kind].push(r);
    return byKind;
  }, [items]);

  const segBtn = (st: VStatus, label: string) => (
    <Pressable
      key={st}
      onPress={() => setStatusFilter(st)}
      accessibilityRole="button"
      accessibilityLabel={translateTemplate('Filter {x0}', useAppStore.getState().language, {
        x0: label,
      })}
      style={[styles.segBtn, statusFilter === st && styles.segBtnActive]}
    >
      <Text style={[styles.segText, statusFilter === st && styles.segTextActive]}>{label}</Text>
      <View
        style={[
          styles.segCount,
          statusFilter === st && { backgroundColor: BRAND_COLORS.charcoalBlack },
        ]}
      >
        <Text
          style={[styles.segCountText, statusFilter === st && { color: SURFACE_DARK.brandOnDark }]}
        >
          {counts[st] ?? '—'}
        </Text>
      </View>
    </Pressable>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]} edges={['top']}>
      {/* Header — gold gradient band */}
      <LinearGradient
        colors={[BRAND_COLORS.goldMid, BRAND_COLORS.goldenYellow, BRAND_COLORS.goldDeep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.heroRow}>
          <View style={styles.heroIcon}>
            <Ionicons name="shield-checkmark" size={22} color={BRAND_COLORS.charcoalBlack} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>{t.apvTitle}</Text>
            <Text style={styles.heroSub}>
              Seller · Rider · Service Pro — verify documents, then grant the role
            </Text>
          </View>
          <Pressable
            hitSlop={2}
            onPress={() => void onRefresh()}
            accessibilityRole="button"
            accessibilityLabel={t.apvRefreshA11y}
            style={styles.heroRefresh}
          >
            <Ionicons name="refresh" size={18} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </View>
        {(counts.pending ?? 0) > 0 && statusFilter !== 'pending' ? (
          <View style={styles.pendingNudge}>
            <Ionicons name="notifications" size={13} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.pendingNudgeText}>
              {counts.pending} pending approvals baaki hain
            </Text>
          </View>
        ) : null}
      </LinearGradient>

      {/* Queue mode: verifications vs returns */}
      <View style={[styles.segRow, { backgroundColor: dark ? surface.surface2 : '#F1F3F5' }]}>
        <Pressable
          onPress={() => setQueueMode('verifications')}
          accessibilityRole="button"
          accessibilityLabel={t.apvVerifyQueueA11y}
          style={[styles.segBtn, queueMode === 'verifications' && styles.segBtnActive]}
        >
          <Text style={[styles.segText, queueMode === 'verifications' && styles.segTextActive]}>
            {t.apvVerifyQueue}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setQueueMode('returns')}
          accessibilityRole="button"
          accessibilityLabel={t.apvReturnsQueueA11y}
          style={[styles.segBtn, queueMode === 'returns' && styles.segBtnActive]}
        >
          <Text style={[styles.segText, queueMode === 'returns' && styles.segTextActive]}>
            Returns{returns.length > 0 ? ` (${returns.length})` : ''}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setQueueMode('reports')}
          accessibilityRole="button"
          accessibilityLabel={t.apvReuseReportsQueueA11y}
          style={[styles.segBtn, queueMode === 'reports' && styles.segBtnActive]}
        >
          <Text style={[styles.segText, queueMode === 'reports' && styles.segTextActive]}>
            {t.apvReuseReportsQueue}
          </Text>
        </Pressable>
      </View>

      {queueMode === 'verifications' ? (
        <View style={{ flex: 1 }}>
          {/* Segmented status filter */}
          <View style={[styles.segRow, { backgroundColor: dark ? surface.surface2 : '#F1F3F5' }]}>
            {segBtn('pending', 'Pending')}
            {segBtn('approved', 'Approved')}
            {segBtn('rejected', 'Rejected')}
          </View>
        </View>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: SPACING.screenPadding,
          paddingBottom: 48,
          gap: SPACING.md,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={BRAND_COLORS.goldenYellow}
          />
        }
      >
        {queueMode === 'reports' ? (
          <ReuseReportsQueue refreshToken={reportsRefresh} onToast={flash} />
        ) : queueMode === 'returns' ? (
          returnsLoading ? (
            <View
              style={[
                styles.emptyCard,
                { borderColor: surface.border, backgroundColor: surface.surface1 },
              ]}
            >
              <ActivityIndicator color={BRAND_COLORS.goldenYellow} />
            </View>
          ) : returnsErr ? (
            <View
              style={[
                styles.emptyCard,
                { borderColor: surface.border, backgroundColor: surface.surface1 },
              ]}
            >
              <Ionicons name="cloud-offline-outline" size={30} color={surface.textMuted} />
              <Text style={[styles.emptyTitle, { color: surface.textPrimary }]}>{returnsErr}</Text>
            </View>
          ) : returns.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { borderColor: surface.border, backgroundColor: surface.surface1 },
              ]}
            >
              <Ionicons
                name="checkmark-done-circle-outline"
                size={36}
                color={BRAND_COLORS.goldenYellow}
              />
              <Text style={[styles.emptyTitle, { color: surface.textPrimary }]}>
                {t.apvNoOpenReturns}
              </Text>
              <Text style={[styles.emptyText, { color: surface.textMuted }]}>
                {t.apvReturnsEmptyBody}
              </Text>
            </View>
          ) : (
            returns.map((ret) => (
              <View
                key={ret.id}
                style={[
                  styles.card,
                  { backgroundColor: surface.surface1, borderColor: surface.border },
                ]}
              >
                <View style={styles.cardTop}>
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: dark ? surface.surface2 : BRAND_COLORS.goldSoft },
                    ]}
                  >
                    <Ionicons name="return-down-back" size={18} color={BRAND_COLORS.goldInkDeep} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: surface.textPrimary }]} numberOfLines={1}>
                      {ret.order_number} ·{' '}
                      {formatPaise(ret.refund_amount_paise ?? ret.order_total_paise)}
                    </Text>
                    <Text style={[styles.sub, { color: surface.textMuted }]}>
                      {ret.store_name ?? 'store'} · {ret.customer_name ?? 'customer'}
                      {ret.customer_phone ? ` · ${ret.customer_phone}` : ''}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor:
                          ret.status === 'requested'
                            ? dark
                              ? surface.surface2
                              : '#F1F3F5'
                            : ret.status === 'approved'
                              ? dark
                                ? STATUS_COLORS.successBgDark
                                : STATUS_COLORS.successBgLight
                              : dark
                                ? surface.surface2
                                : '#EAF2FF',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: ret.status === 'approved' ? '#0C831F' : surface.textSecondary,
                        fontSize: 11,
                        fontWeight: '800',
                      }}
                    >
                      {ret.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.chipWrap}>
                  <View
                    style={[styles.chip, { backgroundColor: dark ? surface.surface2 : '#F6F7F9' }]}
                  >
                    <Text style={[styles.chipText, { color: surface.textSecondary }]}>
                      {RETURN_REASON_LABEL[ret.reason] ?? ret.reason}
                    </Text>
                  </View>
                  <View
                    style={[styles.chip, { backgroundColor: dark ? surface.surface2 : '#F6F7F9' }]}
                  >
                    <Text style={[styles.chipText, { color: surface.textSecondary }]}>
                      {ret.payment_method === 'razorpay' ? 'Prepaid' : 'COD'} · mode:{' '}
                      {ret.refund_mode ?? '—'}
                    </Text>
                  </View>
                </View>
                {!!ret.description && (
                  <Text
                    style={[styles.applicantNote, { color: surface.textMuted }]}
                    numberOfLines={3}
                  >
                    "{ret.description}"
                  </Text>
                )}

                <View style={{ flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm }}>
                  {ret.status === 'requested' ? (
                    <>
                      <Pressable
                        onPress={() => void decideReturn(ret, 'approve')}
                        disabled={returnBusyId !== null}
                        accessibilityState={{ disabled: returnBusyId !== null }}
                        accessibilityRole="button"
                        accessibilityLabel={translateTemplate(
                          'Approve return for {x0}',
                          useAppStore.getState().language,
                          { x0: ret.order_number },
                        )}
                        style={[styles.approveBtn, { opacity: returnBusyId ? 0.6 : 1 }]}
                      >
                        <Ionicons name="checkmark" size={15} color="#0C831F" />
                        <Text style={[styles.approveText, { color: '#0C831F' }]}>Approve</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setReturnRejectFor(ret);
                          setReturnRejectNote('');
                          setReturnRejectErr(null);
                        }}
                        disabled={returnBusyId !== null}
                        accessibilityState={{ disabled: returnBusyId !== null }}
                        accessibilityRole="button"
                        accessibilityLabel={translateTemplate(
                          'Reject return for {x0}',
                          useAppStore.getState().language,
                          { x0: ret.order_number },
                        )}
                        style={[
                          styles.rejectBtn,
                          { borderColor: surface.borderStrong, opacity: returnBusyId ? 0.6 : 1 },
                        ]}
                      >
                        <Ionicons name="close" size={15} color={STATUS_COLORS.errorBright} />
                        <Text style={[styles.rejectText, { color: STATUS_COLORS.errorBright }]}>
                          Reject
                        </Text>
                      </Pressable>
                    </>
                  ) : ret.status === 'approved' && ret.refund_mode === 'manual' ? (
                    <Pressable
                      onPress={() => void creditWallet(ret)}
                      disabled={returnBusyId !== null}
                      accessibilityState={{ disabled: returnBusyId !== null }}
                      accessibilityRole="button"
                      accessibilityLabel={translateTemplate(
                        'Credit wallet refund for {x0}',
                        useAppStore.getState().language,
                        { x0: ret.order_number },
                      )}
                      style={[
                        styles.approveBtn,
                        { flex: 1, justifyContent: 'center', opacity: returnBusyId ? 0.6 : 1 },
                      ]}
                    >
                      <Ionicons name="wallet-outline" size={15} color="#0C831F" />
                      <Text style={[styles.approveText, { color: '#0C831F' }]}>
                        Wallet credit (
                        {formatPaise(ret.refund_amount_paise ?? ret.order_total_paise)})
                      </Text>
                    </Pressable>
                  ) : ret.status === 'approved' && ret.refund_mode === 'razorpay_refund' ? (
                    <Pressable
                      onPress={() => void rzpRefund(ret)}
                      disabled={returnBusyId !== null}
                      accessibilityState={{ disabled: returnBusyId !== null }}
                      accessibilityRole="button"
                      accessibilityLabel={translateTemplate(
                        'Execute refund for {x0}',
                        useAppStore.getState().language,
                        { x0: ret.order_number },
                      )}
                      style={[
                        styles.approveBtn,
                        { flex: 1, justifyContent: 'center', opacity: returnBusyId ? 0.6 : 1 },
                      ]}
                    >
                      <Ionicons name="card-outline" size={15} color="#0C831F" />
                      <Text style={[styles.approveText, { color: '#0C831F' }]}>
                        Refund ({formatPaise(ret.refund_amount_paise ?? ret.order_total_paise)})
                      </Text>
                    </Pressable>
                  ) : (
                    <View
                      style={{
                        flex: 1,
                        justifyContent: 'center',
                        alignItems: 'center',
                        paddingVertical: 6,
                      }}
                    >
                      <Text style={{ color: surface.textMuted, fontSize: 11.5, fontWeight: '600' }}>
                        {ret.status === 'refund_initiated'
                          ? 'Refund in progress — it completes automatically once the payment provider confirms it'
                          : ret.status}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            ))
          )
        ) : loading ? (
          <>
            {[1, 2, 3].map((i) => (
              <View
                key={i}
                style={[
                  styles.skeletonCard,
                  { backgroundColor: dark ? surface.surface1 : '#FFFFFF' },
                ]}
              >
                <View style={styles.skeletonRow}>
                  <View
                    style={[
                      styles.skelAvatar,
                      { backgroundColor: dark ? surface.surface2 : '#F1F3F5' },
                    ]}
                  />
                  <View style={{ flex: 1, gap: 8 }}>
                    <View
                      style={[
                        styles.skelLine,
                        { backgroundColor: dark ? surface.surface2 : '#F1F3F5', width: '55%' },
                      ]}
                    />
                    <View
                      style={[
                        styles.skelLine,
                        { backgroundColor: dark ? surface.surface2 : '#F1F3F5', width: '38%' },
                      ]}
                    />
                  </View>
                </View>
                <View
                  style={[
                    styles.skelLine,
                    { backgroundColor: dark ? surface.surface2 : '#F1F3F5', width: '92%' },
                  ]}
                />
                <View
                  style={[
                    styles.skelLine,
                    { backgroundColor: dark ? surface.surface2 : '#F1F3F5', width: '70%' },
                  ]}
                />
              </View>
            ))}
          </>
        ) : err ? (
          <View
            style={[
              styles.emptyCard,
              { borderColor: surface.border, backgroundColor: surface.surface1 },
            ]}
          >
            <Ionicons name="cloud-offline-outline" size={30} color={surface.textMuted} />
            <Text style={[styles.emptyTitle, { color: surface.textPrimary }]}>{err}</Text>
          </View>
        ) : items.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { borderColor: surface.border, backgroundColor: surface.surface1 },
            ]}
          >
            <Ionicons
              name={
                statusFilter === 'pending' ? 'checkmark-done-circle-outline' : 'archive-outline'
              }
              size={36}
              color={BRAND_COLORS.goldenYellow}
            />
            <Text style={[styles.emptyTitle, { color: surface.textPrimary }]}>
              {statusFilter === 'pending'
                ? 'All clear — no pending approvals'
                : `${STATUS_LABEL[statusFilter]} queue is empty`}
            </Text>
            <Text style={[styles.emptyText, { color: surface.textMuted }]}>
              {t.apvNewApplicationsBody}
            </Text>
          </View>
        ) : (
          (['seller', 'rider', 'service_provider'] as VKind[]).map((k) => {
            const group = grouped[k];
            if (group.length === 0) return null;
            const meta = KIND_META[k];
            return (
              <View key={k} style={{ gap: SPACING.sm }}>
                <View style={styles.kindHeader}>
                  <Ionicons name={meta.icon} size={14} color={meta.tint} />
                  <Text style={[styles.kindHeaderText, { color: meta.tint }]}>
                    {kindLabel(k, t)}
                  </Text>
                  <View
                    style={[
                      styles.kindCount,
                      { backgroundColor: dark ? surface.surface2 : '#F1F3F5' },
                    ]}
                  >
                    <Text style={[styles.kindCountText, { color: surface.textMuted }]}>
                      {group.length}
                    </Text>
                  </View>
                </View>
                {group.map((r) => {
                  const initials = r.display_name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() ?? '')
                    .join('');
                  return (
                    <View
                      key={r.id}
                      style={[
                        styles.card,
                        { backgroundColor: surface.surface1, borderColor: surface.border },
                      ]}
                    >
                      <View style={styles.cardTop}>
                        <View
                          style={[
                            styles.avatar,
                            { backgroundColor: dark ? surface.surface2 : BRAND_COLORS.goldSoft },
                          ]}
                        >
                          <Text style={[styles.avatarText, { color: BRAND_COLORS.goldInkDeep }]}>
                            {initials || 'Z'}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.name, { color: surface.textPrimary }]}
                            numberOfLines={1}
                          >
                            {r.display_name}
                          </Text>
                          <Text style={[styles.sub, { color: surface.textMuted }]}>
                            {r.phone ?? 'phone missing'} · {timeAgo(r.created_at)} pehle
                          </Text>
                        </View>
                        {r.status !== 'pending' && (
                          <View
                            style={[
                              styles.statusPill,
                              {
                                backgroundColor:
                                  r.status === 'approved'
                                    ? dark
                                      ? STATUS_COLORS.successBgDark
                                      : STATUS_COLORS.successBgLight
                                    : dark
                                      ? STATUS_COLORS.errorBgDark
                                      : STATUS_COLORS.errorBgLight,
                              },
                            ]}
                          >
                            <Ionicons
                              name={r.status === 'approved' ? 'checkmark-circle' : 'close-circle'}
                              size={12}
                              color={
                                r.status === 'approved'
                                  ? dark
                                    ? STATUS_COLORS.successBright
                                    : STATUS_COLORS.successTextLight
                                  : dark
                                    ? STATUS_COLORS.errorBright
                                    : STATUS_COLORS.errorTextLight
                              }
                            />
                            <Text
                              style={{
                                color:
                                  r.status === 'approved'
                                    ? dark
                                      ? STATUS_COLORS.successBright
                                      : STATUS_COLORS.successTextLight
                                    : dark
                                      ? STATUS_COLORS.errorBright
                                      : STATUS_COLORS.errorTextLight,
                                fontSize: 11,
                                fontWeight: '800',
                              }}
                            >
                              {STATUS_LABEL[r.status]}
                            </Text>
                          </View>
                        )}
                      </View>

                      {/* Payload chips (masked doc refs) */}
                      {payloadChips(r.payload ?? {}).length > 0 && (
                        <View style={styles.chipWrap}>
                          {payloadChips(r.payload ?? {}).map((c) => (
                            <View
                              key={c.label}
                              style={[
                                styles.chip,
                                { backgroundColor: dark ? surface.surface2 : '#F6F7F9' },
                              ]}
                            >
                              <Text
                                style={[styles.chipText, { color: surface.textSecondary }]}
                                numberOfLines={1}
                              >
                                {c.label}
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}

                      {!!r.note && (
                        <Text
                          style={[styles.applicantNote, { color: surface.textMuted }]}
                          numberOfLines={3}
                        >
                          “{r.note}”
                        </Text>
                      )}

                      {r.status === 'pending' ? (
                        <View style={styles.actionRow}>
                          <Pressable
                            onPress={() => void decide(r, 'approved')}
                            disabled={busyId !== null}
                            accessibilityState={{ disabled: busyId !== null }}
                            accessibilityRole="button"
                            accessibilityLabel={translateTemplate('Approve {x0}', language, {
                              x0: r.display_name,
                            })}
                            style={[styles.approveBtn, busyId === r.id && { opacity: 0.6 }]}
                          >
                            {busyId === r.id ? (
                              <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
                            ) : (
                              <>
                                <Ionicons
                                  name="checkmark"
                                  size={16}
                                  color={BRAND_COLORS.charcoalBlack}
                                />
                                <Text style={styles.approveText}>Approve</Text>
                              </>
                            )}
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setRejectFor(r);
                              setRejectErr(null);
                              setRejectNote('');
                            }}
                            disabled={busyId !== null}
                            accessibilityState={{ disabled: busyId !== null }}
                            accessibilityRole="button"
                            accessibilityLabel={translateTemplate('Reject {x0}', language, {
                              x0: r.display_name,
                            })}
                            style={[styles.rejectBtn, { borderColor: surface.borderStrong }]}
                          >
                            <Ionicons
                              name="close"
                              size={16}
                              color={
                                dark ? STATUS_COLORS.errorBright : STATUS_COLORS.errorTextLight
                              }
                            />
                            <Text
                              style={[
                                styles.rejectText,
                                {
                                  color: dark
                                    ? STATUS_COLORS.errorBright
                                    : STATUS_COLORS.errorTextLight,
                                },
                              ]}
                            >
                              Reject
                            </Text>
                          </Pressable>
                        </View>
                      ) : (
                        !!r.review_note && (
                          <View
                            style={[
                              styles.reviewNoteBox,
                              { backgroundColor: dark ? surface.surface2 : '#F6F7F9' },
                            ]}
                          >
                            <Ionicons
                              name="chatbox-ellipses-outline"
                              size={12}
                              color={surface.textMuted}
                            />
                            <Text
                              style={[styles.reviewNoteText, { color: surface.textMuted }]}
                              numberOfLines={3}
                            >
                              {r.review_note}
                            </Text>
                          </View>
                        )
                      )}
                    </View>
                  );
                })}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Reject reason modal */}
      <RejectReasonDialog
        visible={rejectFor !== null}
        onClose={() => setRejectFor(null)}
        subject={rejectFor ? `${rejectFor.display_name} (${kindLabel(rejectFor.kind, t)})` : ''}
        placeholder="e.g. Driving licence photo was unclear — please resend"
        value={rejectNote}
        onChangeText={setRejectNote}
        error={rejectErr}
        busy={busyId !== null}
        onConfirm={() => rejectFor && void decide(rejectFor, 'rejected', rejectNote.trim())}
      />

      {/* Returns reject (wave 048/050) — same dialog, different subject line. */}
      <RejectReasonDialog
        visible={returnRejectFor !== null}
        onClose={() => setReturnRejectFor(null)}
        subject={returnRejectFor ? `${returnRejectFor.order_number} return` : ''}
        title={
          returnRejectFor
            ? `${returnRejectFor.order_number} return reject karna hai? Reason note me likho.`
            : 'Rejection reason'
        }
        placeholder={t.apvReasonPlaceholder}
        value={returnRejectNote}
        onChangeText={setReturnRejectNote}
        error={returnRejectErr}
        busy={returnBusyId !== null}
        onConfirm={() =>
          returnRejectFor &&
          void decideReturn(
            returnRejectFor,
            'reject',
            returnRejectNote.trim() || 'Rejected by admin',
          )
        }
      />

      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
};
