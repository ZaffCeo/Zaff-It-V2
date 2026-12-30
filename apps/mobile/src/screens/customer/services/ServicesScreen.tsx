/**
 * Zaff Service — marketplace customer screen (backlog #2, doc §15).
 * Quote engine flow: customer posts job -> 3-4 nearby providers quote (30-min
 * window) -> customer picks cheapest / best note -> booking accepted (capture =
 * contract accepted, payment capture deferred) -> Satisfy releases, or No-Show
 * (15 min wait) rebooks free + Rs.50 wallet compensation (042, server truth).
 *
 * Server truth: every mutation is an RPC (033/042); client prices are
 * display-only and never trusted by the backend.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  brandAlpha,
  BRAND_COLORS,
  BRAND_GRADIENTS,
  SEMANTIC_RAMPS,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { styles } from './servicesStyles';
import { PostJobModal } from './PostJobModal';
import { ProviderApplyModal } from './ProviderApplyModal';
import type { ServiceCategory } from './serviceTypes';
import { useNavigation } from '@react-navigation/native';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { formatPaise } from '@zaff-it/shared/money';
import { humanizeError } from '@/core/errors/userFacingErrors';
import { UgcSafetyBar } from '@/features/ugc/UgcSafetyControls';
import { useUserBlocksStore } from '@/features/ugc/userBlocksStore';

type ServiceRequest = {
  id: string;
  category: string;
  title: string;
  status: 'open' | 'accepted' | 'closed' | 'cancelled';
  accepted_price_paise: number | null;
  no_show_count?: number;
  satisfied_at?: string | null;
  quotes: Array<{
    id: string;
    provider_id: string;
    price_paise: number;
    note: string | null;
    status: string;
  }>;
  created_at: string;
};

/**
 * The six service categories, built from the active language.
 *
 * A function rather than a `const` because `t` changes at render time. Before
 * Pass 20 these labels and hints were hardcoded English, and the hints were
 * Hinglish on purpose — which meant a Marwari customer reading the Medicine
 * screens in Marwari still got "Ghar, safai deep clean" here.
 */
const categories = (t: ReturnType<typeof getTranslation>): ServiceCategory[] => [
  { key: 'repair', label: t.svcCatRepair, icon: 'hammer-outline', hint: t.svcCatRepairHint },
  {
    key: 'cleaning',
    label: t.svcCatCleaning,
    icon: 'sparkles-outline',
    hint: t.svcCatCleaningHint,
  },
  { key: 'appliance', label: t.svcCatAppliance, icon: 'tv-outline', hint: t.svcCatApplianceHint },
  { key: 'tutoring', label: t.svcCatTutoring, icon: 'book-outline', hint: t.svcCatTutoringHint },
  { key: 'beauty', label: t.svcCatBeauty, icon: 'cut-outline', hint: t.svcCatBeautyHint },
  { key: 'other', label: t.svcCatOther, icon: 'apps-outline', hint: t.svcCatOtherHint },
];

const statusMeta = (
  t: ReturnType<typeof getTranslation>,
): Record<
  string,
  {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    dark: string;
    light: string;
    chipDark: string;
    chipLight: string;
  }
> => ({
  open: {
    label: t.svcStatusOpen,
    icon: 'time-outline',
    dark: STATUS_COLORS.warningBright,
    light: STATUS_COLORS.warningTextLight,
    chipDark: STATUS_COLORS.warningBgDark,
    chipLight: STATUS_COLORS.warningBgLight,
  },
  accepted: {
    label: t.svcStatusAccepted,
    icon: 'shield-checkmark-outline',
    dark: STATUS_COLORS.successBright,
    light: STATUS_COLORS.successTextLight,
    chipDark: STATUS_COLORS.successBgDark,
    chipLight: STATUS_COLORS.successBgLight,
  },
  closed: {
    label: t.svcStatusClosed,
    icon: 'checkmark-done-outline',
    dark: STATUS_COLORS.successBright,
    light: STATUS_COLORS.successTextLight,
    chipDark: STATUS_COLORS.successBgDark,
    chipLight: STATUS_COLORS.successBgLight,
  },
  cancelled: {
    label: t.svcStatusCancelled,
    icon: 'close-circle-outline',
    dark: STATUS_COLORS.errorBright,
    light: STATUS_COLORS.errorTextLight,
    chipDark: STATUS_COLORS.errorBgDark,
    chipLight: STATUS_COLORS.errorBgLight,
  },
});

const rupees = (paise: number) => formatPaise(paise);

const QUOTE_WINDOW_MIN = 30; // doc §15: providers get 30 minutes to quote

export const ServicesScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<any>();
  const userId = useAppStore((s) => s.userId);
  const blockedUserIds = useUserBlocksStore((s) => s.blockedUserIds);
  const zone = useAppStore((s) => s.zone);
  // W29 P7: customer surfaces pinned to light-cream (delegated); dark branches resolve light
  const dark = false;
  const t = getTranslation(useAppStore((s) => s.language));
  const surface = SURFACE_CREAM;

  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isProvider, setIsProvider] = useState(false);

  // Post-job modal
  const [postOpen, setPostOpen] = useState(false);
  const [postCat, setPostCat] = useState('repair');
  const [postTitle, setPostTitle] = useState('');
  const [postDesc, setPostDesc] = useState('');
  const [posting, setPosting] = useState(false);
  const [postErr, setPostErr] = useState<string | null>(null);

  const handleClosePostModal = useCallback(() => {
    const dirty = postTitle.trim() !== '' || postDesc.trim() !== '';
    if (dirty) {
      Alert.alert(t.apUnsavedTitle, t.apUnsavedBody, [
        { text: t.cancelBtn, style: 'cancel' },
        {
          text: t.apDiscard,
          style: 'destructive',
          onPress: () => {
            setPostOpen(false);
            setPostTitle('');
            setPostDesc('');
            setPostErr(null);
          },
        },
      ]);
      return;
    }
    setPostOpen(false);
  }, [postTitle, postDesc, t]);

  // Accept-in-flight quote id (prevents double taps)
  const [busyQuoteId, setBusyQuoteId] = useState<string | null>(null);

  const flash = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2600);
  }, []);

  // Provider apply flow (verification_requests, 043)
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyName, setApplyName] = useState('');
  const [applyServices, setApplyServices] = useState<string[]>([]);
  const [applyExp, setApplyExp] = useState('');
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyErr, setApplyErr] = useState<string | null>(null);
  const [applyPending, setApplyPending] = useState(false);

  const APPLY_SERVICES = [
    { key: 'electrician', label: t.svcTradeElectrician },
    { key: 'plumber', label: t.svcTradePlumber },
    { key: 'carpenter', label: t.svcTradeCarpenter },
    { key: 'ac_repair', label: t.svcTradeAcRepair },
    { key: 'internet', label: t.svcTradeInternet },
    { key: 'cleaning', label: t.svcTradeCleaning },
    { key: 'tutoring', label: t.svcTradeTuition },
    { key: 'beauty', label: t.svcTradeBeauty },
  ];

  const checkMyVerification = useCallback(async () => {
    if (!isSupabaseConfigured() || userId === null) return;
    const { data } = await withTimeout(supabase.rpc('my_verification_requests')).catch(() => ({
      data: null,
    }));
    const mine = (Array.isArray(data) ? data : []) as Array<{ kind: string; status: string }>;
    setApplyPending(mine.some((r) => r.kind === 'service_provider' && r.status === 'pending'));
  }, [userId]);

  useEffect(() => {
    checkMyVerification();
  }, [checkMyVerification]);

  const submitApply = useCallback(async () => {
    if (applyBusy) return;
    const name = applyName.trim();
    if (name.length < 2) {
      setApplyErr('Enter your full name (2+ characters)');
      return;
    }
    if (applyServices.length === 0) {
      setApplyErr('Choose a service (at least 1)');
      return;
    }
    setApplyBusy(true);
    setApplyErr(null);
    try {
      const { data, error } = await supabase.rpc('submit_verification_request', {
        p_kind: 'service_provider',
        p_display_name: name,
        p_phone: null,
        p_payload: {
          services: applyServices,
          city: zone.city,
          experience: applyExp.trim() || null,
        },
        p_note: applyExp.trim() || null,
      });
      if (error) throw new Error(error.message);
      const res = (data ?? {}) as { ok?: boolean };
      if (!res.ok) throw new Error('Apply fail');
      setApplyOpen(false);
      setApplyPending(true);
      flash('Application submitted. Our team verifies it within 24–48 hours.');
    } catch (e) {
      setApplyErr(e instanceof Error ? e.message : 'Apply fail');
    } finally {
      setApplyBusy(false);
    }
  }, [applyBusy, applyName, applyServices, applyExp, zone.city, flash]);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured() || userId === null) {
      setRequests([]);
      setLoading(false);
      return;
    }
    setErr(null);
    try {
      const { data, error } = await withTimeout(supabase.rpc('my_service_requests'));
      if (error) throw new Error(error.message);
      setRequests((Array.isArray(data) ? data : []) as ServiceRequest[]);
      // earned-role check: provider inbox entry
      const { data: roles } = await supabase
        .from('user_roles')
        .select('role, is_active')
        .eq('user_id', userId);
      const rows = (roles ?? []) as Array<{ role: string; is_active: boolean }>;
      setIsProvider(rows.some((r) => r.role === 'service_provider' && r.is_active));
    } catch (e) {
      setErr(humanizeError(e, 'Something went wrong. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const submitJob = useCallback(async () => {
    if (posting) return;
    const title = postTitle.trim();
    if (title.length < 3) {
      setPostErr('Describe the job in a few words (3+ characters)');
      return;
    }
    setPosting(true);
    setPostErr(null);
    try {
      // Resolve the real service_zones uuid for the user's city (store zone id
      // is a display key like "zone_makrana_central", not a DB uuid).
      let zoneId: string | null = null;
      try {
        const { data: zr } = await supabase
          .from('service_zones')
          .select('id')
          .ilike('city', zone.city)
          .limit(1);
        if (zr && zr.length > 0) zoneId = (zr[0] as { id: string }).id;
      } catch {
        zoneId = null; // zone optional server-side
      }
      const { data, error } = await supabase.rpc('create_service_request', {
        p_category: postCat,
        p_title: title,
        p_description: postDesc.trim() || null,
        p_service_zone_id: zoneId,
      });
      if (error) throw new Error(error.message);
      const res = (data ?? {}) as { ok?: boolean; request_id?: string };
      if (!res.ok) throw new Error('Could not post the request. Please try again.');
      setPostOpen(false);
      setPostTitle('');
      setPostDesc('');
      flash('Job posted. Quotes from professionals arrive within 30 minutes.');
      await load();
    } catch (e) {
      setPostErr(e instanceof Error ? e.message : 'Could not post. Please try again.');
    } finally {
      setPosting(false);
    }
  }, [posting, postCat, postTitle, postDesc, zone, flash, load]);

  const acceptQuote = useCallback(
    async (_reqId: string, quoteId: string) => {
      if (busyQuoteId) return;
      setBusyQuoteId(quoteId);
      try {
        const { data, error } = await supabase.rpc('accept_service_quote', {
          p_quote_id: quoteId,
        });
        if (error) throw new Error(error.message);
        const res = (data ?? {}) as { ok?: boolean };
        if (!res.ok) throw new Error('Could not accept the booking');
        flash('Booking confirmed. Payment is captured once the job is marked complete.');
        await load();
      } catch (e) {
        flash(e instanceof Error ? e.message : 'Accept fail');
        await load();
      } finally {
        setBusyQuoteId(null);
      }
    },
    [busyQuoteId, flash, load],
  );

  const markSatisfied = useCallback(
    async (reqId: string) => {
      try {
        const { data, error } = await supabase.rpc('mark_service_satisfied', {
          p_request_id: reqId,
        });
        if (error) throw new Error(error.message);
        const res = (data ?? {}) as { ok?: boolean };
        if (!res.ok) throw new Error('Could not mark the job complete');
        flash('Satisfy ✓ — kaam complete, dhanyawad!');
        await load();
      } catch (e) {
        flash(e instanceof Error ? e.message : 'Satisfy fail');
        await load();
      }
    },
    [flash, load],
  );

  const reportNoShow = useCallback(
    async (reqId: string) => {
      try {
        const { data, error } = await supabase.rpc('report_service_no_show', {
          p_request_id: reqId,
        });
        if (error) throw new Error(error.message);
        const res = (data ?? {}) as { ok?: boolean; compensation_coins?: number };
        if (!res.ok) throw new Error('Could not report a no-show');
        flash(
          res.compensation_coins
            ? `No-show reported. ₹50 credited to your wallet and re-booking is free.`
            : 'No-Show report ✓ — re-booking free!',
        );
        await load();
      } catch (e) {
        flash(e instanceof Error ? e.message : 'No-show report fail');
        await load();
      }
    },
    [flash, load],
  );

  const minutesSince = (iso: string) =>
    Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));

  const chip = (meta: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    dark: string;
    light: string;
    chipDark: string;
    chipLight: string;
  }) => (
    <View style={[styles.statusChip, { backgroundColor: dark ? meta.chipDark : meta.chipLight }]}>
      <Ionicons name={meta.icon} size={13} color={dark ? meta.dark : meta.light} />
      <Text style={[styles.statusChipText, { color: dark ? meta.dark : meta.light }]}>
        {meta.label}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]} edges={['top']}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: surface.textPrimary }]}>{t.svcTitle}</Text>
            <Text style={[styles.subtitle, { color: surface.textMuted }]}>
              {zone.city} · Verified pros · Secure booking
            </Text>
          </View>
          <Pressable
            onPress={() => setPostOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t.svcPostNewJob}
            style={styles.postBtn}
          >
            <LinearGradient
              colors={BRAND_GRADIENTS.gold as unknown as readonly [string, string, ...string[]]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.postBtnGrad}
            >
              <Ionicons name="add" size={18} color="#121416" />
              <Text style={styles.postBtnText}>{t.svcPostJob}</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </View>

      {/* Trust strip */}
      <View
        style={[
          styles.trustStrip,
          { backgroundColor: dark ? brandAlpha(0.08) : SURFACE_CREAM.cream },
        ]}
      >
        <Ionicons name="shield-checkmark" size={14} color={BRAND_COLORS.goldInkDeep} />
        <Text style={styles.trustText}>
          Payment is captured after the job is marked complete — the booking is confirmed first
        </Text>
      </View>

      {/* Provider entry — earned role inbox, else apply flow */}
      {!isProvider && (
        <View style={{ paddingHorizontal: SPACING.screenPadding, marginTop: SPACING.sm }}>
          <Pressable
            onPress={() => {
              setApplyErr(null);
              setApplyOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={t.svcBecomeProvider}
            style={[styles.providerRow, { borderColor: surface.border }]}
          >
            <Ionicons name="ribbon-outline" size={18} color={BRAND_COLORS.goldenYellow} />
            <Text style={[styles.providerText, { color: surface.textPrimary }]}>
              Become a service provider — ₹199/month, get jobs
            </Text>
            <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
          </Pressable>
          {applyPending && (
            <View
              style={[
                styles.pendingChip,
                {
                  backgroundColor: dark ? 'rgba(245,158,11,0.15)' : SEMANTIC_RAMPS.warning.surface,
                },
              ]}
            >
              <Ionicons name="hourglass-outline" size={13} color="#92400E" />
              <Text style={[styles.pendingChipText, { color: '#92400E' }]}>
                Your verification is pending with our team — 24–48 hours
              </Text>
            </View>
          )}
        </View>
      )}
      {isProvider && (
        <View style={{ paddingHorizontal: SPACING.screenPadding, marginTop: SPACING.sm }}>
          <Pressable
            onPress={() => navigation.navigate('ServiceJobs')}
            accessibilityRole="button"
            accessibilityLabel={t.svcOpenInbox}
            style={[styles.providerRow, { borderColor: surface.border }]}
          >
            <Ionicons name="briefcase-outline" size={18} color={BRAND_COLORS.goldenYellow} />
            <Text style={[styles.providerText, { color: surface.textPrimary }]}>
              Provider mode on — view new jobs
            </Text>
            <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
          </Pressable>
        </View>
      )}

      {/* List */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: SPACING.screenPadding,
          paddingBottom: 40,
          gap: SPACING.md,
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {loading ? (
          <View style={{ paddingVertical: 60, alignItems: 'center' }}>
            <ActivityIndicator color={BRAND_COLORS.goldenYellow} size="large" />
            <Text style={[styles.muted, { color: surface.textMuted, marginTop: 10 }]}>
              Loading your jobs…
            </Text>
          </View>
        ) : err ? (
          <View style={[styles.emptyCard, { borderColor: surface.border }]}>
            <Ionicons name="cloud-offline-outline" size={30} color={surface.textMuted} />
            <Text style={[styles.emptyText, { color: surface.textPrimary }]}>{err}</Text>
            <Pressable
              onPress={load}
              accessibilityRole="button"
              accessibilityLabel={t.retryBtn}
              style={[styles.retryBtn, { borderColor: surface.border }]}
            >
              <Text style={{ color: BRAND_COLORS.goldenYellow, fontWeight: '700' }}>
                {t.retryBtn}
              </Text>
            </Pressable>
          </View>
        ) : requests.length === 0 ? (
          <View style={[styles.emptyCard, { borderColor: surface.border }]}>
            <Ionicons name="construct-outline" size={34} color={BRAND_COLORS.goldenYellow} />
            <Text style={[styles.emptyTitle, { color: surface.textPrimary }]}>{t.svcNoJobs}</Text>
            <Text style={[styles.emptyText, { color: surface.textMuted }]}>
              Tap Post a job for anything — a faulty fan, cleaning, tuition. Verified professionals
              quote within 30 minutes; pick the cheapest or best-rated.
            </Text>
          </View>
        ) : (
          requests.map((r) => {
            const meta = statusMeta(t)[r.status] ?? statusMeta(t).open;
            const openQuotes = r.quotes.filter(
              (q) => q.status === 'open' && !blockedUserIds.includes(q.provider_id),
            );
            const minPrice = openQuotes.length
              ? Math.min(...openQuotes.map((q) => q.price_paise))
              : null;
            const mins = minutesSince(r.created_at);
            const windowLeft = Math.max(0, QUOTE_WINDOW_MIN - mins);
            return (
              <View
                key={r.id}
                style={[
                  styles.jobCard,
                  { borderColor: surface.border, backgroundColor: surface.surface1 },
                ]}
              >
                <View style={styles.jobTop}>
                  <View style={styles.jobCatWrap}>
                    <Ionicons
                      name={
                        (categories(t).find((c) => c.key === r.category)?.icon ??
                          'construct-outline') as keyof typeof Ionicons.glyphMap
                      }
                      size={15}
                      color={BRAND_COLORS.goldInkDeep}
                    />
                    <Text style={styles.jobCat}>
                      {categories(t).find((c) => c.key === r.category)?.label ?? r.category}
                    </Text>
                  </View>
                  {chip(meta)}
                </View>
                <Text style={[styles.jobTitle, { color: surface.textPrimary }]}>{r.title}</Text>
                {r.status === 'open' && (
                  <Text style={[styles.windowText, { color: surface.textMuted }]}>
                    {windowLeft > 0
                      ? `Quote window: ${windowLeft} min left (30 min total)`
                      : '⏳ The 30-minute window has closed. Our team is assigning a professional (₹199 fallback, update to follow).'}
                  </Text>
                )}
                {r.status === 'accepted' && (
                  <Text
                    style={[
                      styles.windowText,
                      {
                        color: dark ? STATUS_COLORS.successBright : STATUS_COLORS.successTextLight,
                      },
                    ]}
                  >
                    💳 Payment: {r.accepted_price_paise ? rupees(r.accepted_price_paise) : ''} kaam
                    Satisfy hone ke baad capture hoga
                  </Text>
                )}
                {r.satisfied_at && (
                  <Text
                    style={[
                      styles.windowText,
                      {
                        color: dark ? STATUS_COLORS.successBright : STATUS_COLORS.successTextLight,
                      },
                    ]}
                  >
                    ✓ Satisfy {new Date(r.satisfied_at).toLocaleDateString('en-IN')}
                  </Text>
                )}
                {(r.no_show_count ?? 0) > 0 && (
                  <Text style={[styles.windowText, { color: STATUS_COLORS.warningBright }]}>
                    ⚠️ No-show x{r.no_show_count} — ₹50 compensation mil gayi thi
                  </Text>
                )}

                {/* Quotes (cheapest first — server orders by price) */}
                {r.status === 'open' && openQuotes.length > 0 && (
                  <View style={{ marginTop: SPACING.xs, gap: SPACING.xs }}>
                    {openQuotes.map((q) => {
                      const isBest = q.price_paise === minPrice;
                      return (
                        <View
                          key={q.id}
                          style={[
                            styles.quoteCard,
                            {
                              borderColor: isBest ? BRAND_COLORS.goldenYellow : surface.border,
                              backgroundColor: isBest
                                ? dark
                                  ? brandAlpha(0.08)
                                  : '#FFF9E3'
                                : 'transparent',
                            },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            {isBest && (
                              <View style={styles.bestBadge}>
                                <Text style={styles.bestBadgeText}>⭐ BEST PRICE</Text>
                              </View>
                            )}
                            <Text style={[styles.quotePrice, { color: surface.textPrimary }]}>
                              {rupees(q.price_paise)}
                            </Text>
                            {!!q.note && (
                              <Text
                                style={[styles.quoteNote, { color: surface.textMuted }]}
                                numberOfLines={2}
                              >
                                {q.note}
                              </Text>
                            )}
                            <UgcSafetyBar
                              surface="service_provider"
                              targetRefId={q.id}
                              targetUserId={q.provider_id}
                              compact
                              tone={dark ? 'dark' : 'cream'}
                            />
                          </View>
                          <Pressable
                            onPress={() => acceptQuote(r.id, q.id)}
                            disabled={busyQuoteId !== null}
                            accessibilityState={{ disabled: busyQuoteId !== null }}
                            accessibilityRole="button"
                            accessibilityLabel={translateTemplate('Accept quote {x0}', language, {
                              x0: rupees(q.price_paise),
                            })}
                            style={[styles.acceptBtn, busyQuoteId === q.id && { opacity: 0.6 }]}
                          >
                            {busyQuoteId === q.id ? (
                              <ActivityIndicator size="small" color="#121416" />
                            ) : (
                              <Text style={styles.acceptBtnText}>Choose</Text>
                            )}
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                )}
                {r.status === 'open' && openQuotes.length === 0 && (
                  <Text style={[styles.windowText, { color: surface.textMuted }]}>
                    {t.svcNoQuotes}
                  </Text>
                )}

                {/* Satisfy / No-Show actions on accepted jobs */}
                {r.status === 'accepted' && (
                  <View style={styles.actionRow}>
                    <Pressable
                      onPress={() => markSatisfied(r.id)}
                      accessibilityRole="button"
                      accessibilityLabel={t.svcMarkSatisfiedA11y}
                      style={styles.satisfyBtn}
                    >
                      <Ionicons name="thumbs-up-outline" size={15} color="#121416" />
                      <Text style={styles.satisfyBtnText}>Satisfy ✓</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => reportNoShow(r.id)}
                      accessibilityRole="button"
                      accessibilityLabel={t.svcReportNoShowA11y}
                      style={[styles.noShowBtn, { borderColor: surface.border }]}
                    >
                      <Ionicons
                        name="alert-circle-outline"
                        size={15}
                        color={dark ? STATUS_COLORS.errorBright : STATUS_COLORS.errorTextLight}
                      />
                      <Text
                        style={[
                          styles.noShowBtnText,
                          {
                            color: dark ? STATUS_COLORS.errorBright : STATUS_COLORS.errorTextLight,
                          },
                        ]}
                      >
                        No-Show
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })
        )}

        {/* Explainer — doc §15 rules */}
        <View style={[styles.explainerCard, { borderColor: surface.border }]}>
          <Text style={[styles.explainerTitle, { color: surface.textPrimary }]}>
            {t.svcHowItWorks}
          </Text>
          {[
            {
              i: 'create-outline',
              t: 'Post a job — describe it in text; the area comes from your delivery zone',
            },
            {
              i: 'chatbubble-ellipses-outline',
              t: '3–4 nearby professionals quote within 30 minutes (price and note)',
            },
            {
              i: 'pricetag-outline',
              t: 'Pick the cheapest or best-rated — the others are notified',
            },
            {
              i: 'shield-checkmark-outline',
              t: 'Payment is captured after the job is marked complete — the booking is confirmed first',
            },
            {
              i: 'moon-outline',
              t: 'Night jobs (Night Job enabled) are charged at 1.5x; the breakdown is shown upfront',
            },
            {
              i: 'person-remove-outline',
              t: 'No-show? 15 min wait, ₹50 wallet compensation + free re-booking',
            },
          ].map((row) => (
            <View key={row.t} style={styles.explainerRow}>
              <Ionicons
                name={row.i as keyof typeof Ionicons.glyphMap}
                size={15}
                color={BRAND_COLORS.goldenYellow}
              />
              <Text style={[styles.explainerText, { color: surface.textMuted }]}>{row.t}</Text>
            </View>
          ))}
          <Text style={[styles.explainerFine, { color: surface.textMuted }]}>
            Note: if no quote arrives in 30 minutes, a ₹199 auto-assign fallback applies where
            available in your zone. Quotes appear only from verified providers.
          </Text>
        </View>
      </ScrollView>

      {/* Post-job modal */}
      <PostJobModal
        visible={postOpen}
        onClose={handleClosePostModal}
        categories={categories(t)}
        category={postCat}
        onCategory={setPostCat}
        title={postTitle}
        onTitle={setPostTitle}
        desc={postDesc}
        onDesc={setPostDesc}
        areaLabel={zone.formattedAddress || zone.city}
        submitting={posting}
        error={postErr}
        onSubmit={submitJob}
        surface={surface}
        dark={dark}
      />

      <ProviderApplyModal
        visible={applyOpen}
        onClose={() => setApplyOpen(false)}
        services={APPLY_SERVICES}
        name={applyName}
        onName={setApplyName}
        selected={applyServices}
        onToggleService={(key) =>
          setApplyServices((prev) =>
            prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
          )
        }
        experience={applyExp}
        onExperience={setApplyExp}
        submitting={applyBusy}
        error={applyErr}
        onSubmit={submitApply}
        surface={surface}
        dark={dark}
      />

      {/* Toast */}
      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
};
