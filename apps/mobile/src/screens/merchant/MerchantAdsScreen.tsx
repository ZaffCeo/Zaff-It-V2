import React, { useCallback, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { useNavigation } from '@react-navigation/native';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, SEMANTIC, SURFACE_DARK, SURFACE_LIGHT } from '@zaff-it/shared/tokens';
import { APP_VARIANT } from '@/core/config/variant';
import { formatPaise, useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { openRazorpayCheckout } from '@/integrations/razorpay/checkout';
import { ScreenBackChip } from '@/components/Chrome';
import { styles } from './merchantAdsStyles';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

interface AdCampaign {
  id: string;
  placement_type: string;
  keyword: string | null;
  headline: string;
  status: string;
  days: number;
  budget_paise: number;
  spent_paise: number;
  impressions: number;
  clicks: number;
  starts_at: string | null;
  ends_at: string | null;
  rejection_note: string | null;
  payment_status?: string;
  store_name: string;
}

interface AdsPayload {
  campaigns: AdCampaign[];
  totals: {
    campaigns: number;
    active: number;
    pending: number;
    impressions: number;
    clicks: number;
  };
}

interface AdTransaction {
  id: string;
  campaign_id: string;
  headline?: string;
  status: string;
  amount_paise: number;
  rzp_order_id: string | null;
  paid_at: string | null;
  created_at: string;
}

interface PricingRow {
  pricing_key: string;
  price_paise: number;
}

const STATUS_COLORS: Record<string, string> = {
  active: '#1ED760',
  approved: '#1ED760',
  scheduled: '#4EA8FF',
  pending_review: SEMANTIC.warning,
  draft: '#8A94A6',
  paused: '#8A94A6',
  completed: '#8A94A6',
  rejected: '#FF5A5F',
  cancelled: '#8A94A6',
  out_of_budget: '#FF5A5F',
};

/**
 * Built from the dictionary rather than frozen at module scope: a shopkeeper
 * picking a format should read it in his own language, and the labels are the
 * first thing he sees. Same shape as `personas(t)` in PersonaWorkspace.
 */
type AdFormat = {
  key: 'search_keyword' | 'sponsored_store' | 'home_banner' | 'category_banner';
  label: string;
  hint: string;
  icon: 'search' | 'storefront' | 'image' | 'grid';
};

const formatsFor = (t: ReturnType<typeof getTranslation>): AdFormat[] => [
  { key: 'search_keyword', label: t.maFmtSearchLabel, hint: t.maFmtSearchHint, icon: 'search' },
  { key: 'sponsored_store', label: t.maFmtStoreLabel, hint: t.maFmtStoreHint, icon: 'storefront' },
  { key: 'home_banner', label: t.maFmtHomeLabel, hint: t.maFmtHomeHint, icon: 'image' },
  { key: 'category_banner', label: t.maFmtCategoryLabel, hint: t.maFmtCategoryHint, icon: 'grid' },
];

/**
 * Zaff Ads Phase 1 — merchant Ads Manager (Stitch my_ad_bookings_campaigns base).
 * 4 formats, live pricing, prepaid Razorpay payment (server-priced), honest analytics.
 * Spend stays Rs0 until founder sets CPC/CPM; budget = prepaid amount by construction.
 */
export const MerchantAdsScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const language = useAppStore((s) => s.language);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const t = getTranslation(useAppStore((s) => s.language));
  const surface = colorScheme === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
  const formats = formatsFor(t);

  const [payload, setPayload] = useState<AdsPayload | null>(null);
  const [pricing, setPricing] = useState<PricingRow[]>([]);
  const [transactions, setTransactions] = useState<AdTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [bookOpen, setBookOpen] = useState(false);
  const [format, setFormat] = useState('search_keyword');
  const [keyword, setKeyword] = useState('');
  const [headline, setHeadline] = useState('');
  const [days, setDays] = useState('7');
  const [slot, setSlot] = useState('1');
  const [submitNow, setSubmitNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [bookMsg, setBookMsg] = useState<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payNotice, setPayNotice] = useState<string | null>(null);
  const pendingAdPayIdRef = React.useRef<string | null>(null);

  const rateFor = useCallback(
    (placement: string, bannerSlot: number | null): PricingRow | undefined => {
      const key =
        placement === 'home_banner'
          ? `banner_slot_${bannerSlot ?? 1}_day`
          : placement === 'search_keyword'
            ? 'search_ad_day'
            : `${placement}_day`;
      return pricing.find((p) => p.pricing_key === key);
    },
    [pricing],
  );

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setErrorMsg(OFFLINE_MESSAGE);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [adsRes, pricingRes, txRes] = await Promise.all([
        supabase.rpc('my_ad_campaigns'),
        supabase.rpc('get_ad_pricing'),
        supabase.rpc('my_ad_transactions'),
      ]);
      if (adsRes.error || !adsRes.data) {
        setErrorMsg(adsRes.error?.message ?? t.errorGeneric);
      } else {
        const nextPayload = adsRes.data as unknown as AdsPayload;
        setPayload(nextPayload);
        setErrorMsg(null);
        const pendingId = pendingAdPayIdRef.current;
        if (pendingId) {
          pendingAdPayIdRef.current = null;
          const updated = nextPayload.campaigns.find((c) => c.id === pendingId);
          if (
            updated &&
            (updated.payment_status === 'paid' ||
              ['pending_review', 'approved', 'scheduled', 'active'].includes(updated.status))
          ) {
            setPayNotice(t.adsPaySentNotice);
          }
        }
      }
      if (!pricingRes.error && pricingRes.data) {
        setPricing(
          (pricingRes.data as unknown as { pricing_key: string; price_paise: number }[]) ?? [],
        );
      }
      if (!txRes.error && txRes.data) {
        setTransactions((txRes.data as unknown as AdTransaction[]) ?? []);
      }
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [t.adsPaySentNotice, t.errorGeneric]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    const unsub = navigation.addListener?.('focus', () => {
      if (!pendingAdPayIdRef.current) return;
      void load();
    });
    return unsub;
  }, [load, navigation]);

  const handleBook = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setBookMsg(null);
    try {
      const hl = headline.trim();
      const d = Math.trunc(Number(days));
      if (hl.length < 3) {
        setBookMsg('Headline must be 3–80 characters');
        return;
      }
      const { data: stores } = await withTimeout(
        supabase.from('stores').select('id').limit(1),
      ).catch(() => ({ data: null, error: new Error('timeout') }));
      const storeId = stores?.[0]?.id;
      if (!storeId) {
        setBookMsg('No store found. Set up your store first.');
        return;
      }
      const args: Record<string, unknown> = {
        p_store_id: storeId,
        p_placement_type: format,
        p_headline: hl,
        p_days: d,
        p_submit: submitNow,
      };
      if (format === 'search_keyword') {
        const kw = keyword.trim().toLowerCase();
        if (kw.length < 2) {
          setBookMsg('A search keyword (2+ characters) is required');
          return;
        }
        args.p_keyword = kw;
      }
      if (format === 'home_banner') {
        args.p_banner_slot = Math.trunc(Number(slot)) || 1;
      }
      const { error } = await withTimeout(supabase.rpc('create_ad_booking', args)).catch(() => ({
        data: null,
        error: new Error('timeout'),
      }));
      if (error) {
        setBookMsg(error.message);
      } else {
        setBookMsg(null);
        setKeyword('');
        setHeadline('');
        setBookOpen(false);
        void load();
      }
    } catch {
      setBookMsg(t.errorGeneric);
    } finally {
      setBusy(false);
    }
  }, [busy, format, keyword, headline, days, slot, submitNow, load, t.errorGeneric]);

  const handleSubmitDraft = useCallback(
    async (campaignId: string) => {
      const { error } = await withTimeout(
        supabase.rpc('submit_ad_campaign', { p_campaign_id: campaignId }),
      ).catch(() => ({ data: null, error: new Error('timeout') }));
      if (error) {
        setErrorMsg(error.message);
      } else {
        void load();
      }
    },
    [load],
  );

  const handlePay = useCallback(
    async (campaign: AdCampaign) => {
      if (payingId !== null) return;
      setPayingId(campaign.id);
      setPayNotice(null);
      try {
        const { data: session } = await withTimeout(supabase.auth.getSession()).catch(() => ({
          data: null,
          error: new Error('timeout'),
        }));
        const token = session?.session?.access_token;
        if (!token) {
          setErrorMsg('Login required');
          return;
        }
        const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/checkout-create-ad-order`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ campaign_id: campaign.id }),
        });
        const json = (await res.json()) as {
          razorpay_order_id?: string;
          amount_paise?: number;
          error?: { message?: string };
        };
        if (!res.ok || !json.razorpay_order_id) {
          setErrorMsg(json.error?.message ?? 'Could not create the payment order');
          return;
        }
        if (Platform.OS !== 'web') {
          pendingAdPayIdRef.current = campaign.id;
          navigation.navigate('RazorpayCheckout', {
            razorpayOrderId: json.razorpay_order_id,
            amountPaise: json.amount_paise ?? campaign.budget_paise,
            currency: 'INR',
            orderNumber: 'Zaff Ads',
            orderId: campaign.id,
            kind: 'ad',
          });
          return;
        }
        const result = await openRazorpayCheckout({
          razorpayOrderId: json.razorpay_order_id,
          amountPaise: json.amount_paise ?? campaign.budget_paise,
          orderNumber: 'Zaff Ads',
        });
        if (result.outcome === 'success') {
          setErrorMsg(null);
          setPayNotice(t.adsPaySentNotice);
        } else if (result.outcome === 'failed') {
          setErrorMsg(result.description ?? 'Payment failed');
        }
        // Popup success is NOT proof — webhook verification activates the campaign.
      } catch {
        setErrorMsg('Payment flow could not start');
      } finally {
        setPayingId(null);
        void load();
      }
    },
    [load, navigation, payingId, t.adsPaySentNotice],
  );

  const totals = payload?.totals;
  const rate = rateFor(format, Math.trunc(Number(slot)) || 1);
  const previewAmount = rate ? rate.price_paise * (Math.trunc(Number(days)) || 0) : null;

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <ScreenBackChip
          fallback={() => {
            if (APP_VARIANT === 'seller') {
              navigation.navigate('MerchantDashboard');
            } else {
              useAppStore.getState().setActivePersona('customer');
              useAppStore.getState().setRole('customer');
              navigation.getParent()?.navigate('HomeTab');
            }
          }}
        />
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>
            Zaff Ads
            <Text style={{ color: SURFACE_DARK.brandOnDark }}> · Makrana</Text>
          </Text>
          <Text style={[styles.headerSub, { color: surface.textMuted }]}>{t.maTitle}</Text>
        </View>
        <Pressable
          onPress={() => setBookOpen(true)}
          style={styles.bookBtn}
          accessibilityRole="button"
          accessibilityLabel={t.maCreateNewA11y}
        >
          <Ionicons name="add" size={18} color={BRAND_COLORS.charcoalBlack} />
          <Text style={styles.bookBtnText}>New</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void load()}
            tintColor={SURFACE_DARK.brandOnDark}
          />
        }
      >
        {payNotice !== null ? (
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: BRAND_COLORS.electricGreen },
            ]}
          >
            <Text
              style={[styles.bodyText, { color: BRAND_COLORS.electricGreen, fontWeight: '700' }]}
            >
              {payNotice}
            </Text>
          </View>
        ) : null}

        {errorMsg !== null ? (
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.bodyText, { color: surface.textSecondary }]}>{errorMsg}</Text>
          </View>
        ) : null}

        {/* Overview */}
        <View
          style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            All-time Ad Performance
          </Text>
          <View style={styles.perfGrid}>
            <View style={styles.perfCell}>
              <Text style={[styles.perfValue, { color: surface.textPrimary }]}>
                {totals?.campaigns ?? 0}
              </Text>
              <Text style={[styles.perfLabel, { color: surface.textMuted }]}>{t.maCampaigns}</Text>
            </View>
            <View style={styles.perfCell}>
              <Text style={[styles.perfValue, { color: BRAND_COLORS.electricGreen }]}>
                {totals?.active ?? 0}
              </Text>
              <Text style={[styles.perfLabel, { color: surface.textMuted }]}>Active</Text>
            </View>
            <View style={styles.perfCell}>
              <Text style={[styles.perfValue, { color: surface.textPrimary }]}>
                {totals?.impressions ?? 0}
              </Text>
              <Text style={[styles.perfLabel, { color: surface.textMuted }]}>
                {t.maImpressions}
              </Text>
            </View>
            <View style={styles.perfCell}>
              <Text style={[styles.perfValue, { color: surface.textPrimary }]}>
                {totals?.clicks ?? 0}
              </Text>
              <Text style={[styles.perfLabel, { color: surface.textMuted }]}>Clicks</Text>
            </View>
          </View>
          <Text style={[styles.bodyText, { color: surface.textMuted }]}>
            Your campaign budget acts as a prepaid spending cap at the daily rates shown below.
          </Text>
        </View>

        {/* Pricing (live, admin-controlled) */}
        {pricing.length > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              Today rates (admin-controlled)
            </Text>
            <View style={styles.pricingGrid}>
              {pricing.map((p) => (
                <View key={p.pricing_key} style={styles.pricingRow}>
                  <Text style={[styles.pricingKey, { color: surface.textSecondary }]}>
                    {p.pricing_key.replace(/_/g, ' ')}
                  </Text>
                  <Text style={[styles.pricingVal, { color: SURFACE_DARK.brandOnDark }]}>
                    {formatPaise(p.price_paise)}/day
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* Campaign list */}
        {(payload?.campaigns ?? []).map((c) => {
          const payable =
            c.payment_status === 'pending' &&
            ['draft', 'pending_review', 'approved', 'scheduled'].includes(c.status);
          return (
            <View
              key={c.id}
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View
                  style={[
                    styles.statusChip,
                    { backgroundColor: (STATUS_COLORS[c.status] ?? '#8A94A6') + '22' },
                  ]}
                >
                  <Text
                    style={[styles.statusChipText, { color: STATUS_COLORS[c.status] ?? '#8A94A6' }]}
                  >
                    {c.status.replace('_', ' ').toUpperCase()}
                  </Text>
                </View>
                {c.payment_status && c.payment_status !== 'not_required' ? (
                  <View style={[styles.statusChip, { backgroundColor: 'rgba(78,168,255,0.15)' }]}>
                    <Text style={[styles.statusChipText, { color: '#4EA8FF' }]}>
                      {c.payment_status.toUpperCase()}
                    </Text>
                  </View>
                ) : null}
                <Text
                  style={[styles.bodyText, { color: surface.textMuted, flex: 1 }]}
                  numberOfLines={1}
                >
                  {c.placement_type.replace(/_/g, ' ')}
                </Text>
                <Text style={[styles.bodyText, { color: surface.textPrimary, fontWeight: '900' }]}>
                  {formatPaise(c.budget_paise)}
                </Text>
              </View>
              <Text
                style={[styles.campaignHeadline, { color: surface.textPrimary }]}
                numberOfLines={2}
              >
                {c.headline}
              </Text>
              <Text style={[styles.bodyText, { color: surface.textMuted }]}>
                {c.store_name} · {c.days} days
                {c.keyword ? ` · "${c.keyword}"` : ''}
                {c.starts_at && c.ends_at
                  ? ` · ${new Date(c.starts_at).toLocaleDateString('en-IN')} - ${new Date(c.ends_at).toLocaleDateString('en-IN')}`
                  : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: 14, marginTop: 8 }}>
                <Text style={[styles.bodyText, { color: surface.textSecondary }]}>
                  👁 {c.impressions}
                </Text>
                <Text style={[styles.bodyText, { color: surface.textSecondary }]}>
                  👆 {c.clicks}
                </Text>
                <Text style={[styles.bodyText, { color: surface.textSecondary }]}>
                  CTR{' '}
                  {c.impressions > 0
                    ? `${Math.round((c.clicks / c.impressions) * 1000) / 10}%`
                    : '—'}
                </Text>
              </View>
              {c.status === 'pending_review' ? (
                <Text style={[styles.bodyText, { color: SURFACE_DARK.brandOnDark, marginTop: 6 }]}>
                  Admin review pending — under 90 minutes. Once approved, the ad runs in search with
                  a Sponsored tag.
                </Text>
              ) : null}
              {c.status === 'approved' && c.payment_status === 'pending' ? (
                <Text style={[styles.bodyText, { color: '#4EA8FF', marginTop: 6 }]}>
                  {t.maApprovedLive}
                </Text>
              ) : null}
              {c.status === 'rejected' && c.rejection_note ? (
                <Text style={[styles.bodyText, { color: STATUS_COLORS.rejected, marginTop: 6 }]}>
                  Rejected: {c.rejection_note}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                {c.status === 'draft' ? (
                  <Pressable
                    onPress={() => handleSubmitDraft(c.id)}
                    style={[styles.actionBtn, { backgroundColor: BRAND_COLORS.goldenYellow }]}
                    accessibilityRole="button"
                    accessibilityLabel={t.maSubmitA11y}
                  >
                    <Text style={[styles.actionBtnText, { color: BRAND_COLORS.charcoalBlack }]}>
                      {t.maSubmitForReview}
                    </Text>
                  </Pressable>
                ) : null}
                {payable ? (
                  <Pressable
                    onPress={() => handlePay(c)}
                    disabled={payingId !== null}
                    accessibilityState={{ disabled: payingId !== null }}
                    style={[
                      styles.actionBtn,
                      {
                        backgroundColor: BRAND_COLORS.goldenYellow,
                        opacity: payingId !== null ? 0.6 : 1,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('Pay for campaign {x0}', language, {
                      x0: c.headline,
                    })}
                  >
                    <Text style={[styles.actionBtnText, { color: BRAND_COLORS.charcoalBlack }]}>
                      {payingId === c.id
                        ? 'Opening secure payment…'
                        : `Pay ${formatPaise(c.budget_paise)}`}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })}

        {/* Payment history */}
        {transactions.length > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              {t.maPaymentHistory}
            </Text>
            {transactions.map((tx) => (
              <View key={tx.id} style={styles.pricingRow}>
                <Text
                  style={[styles.pricingKey, { color: surface.textSecondary }]}
                  numberOfLines={1}
                >
                  {tx.headline ?? 'Ad campaign'} ·{' '}
                  {new Date(tx.created_at).toLocaleDateString('en-IN')}
                </Text>
                <Text
                  style={[
                    styles.pricingVal,
                    { color: tx.status === 'paid' ? BRAND_COLORS.electricGreen : '#8A94A6' },
                  ]}
                >
                  {tx.status === 'paid' ? '✓' : '…'} {formatPaise(tx.amount_paise)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {loading ? (
          <Text style={[styles.bodyText, { color: surface.textMuted, textAlign: 'center' }]}>
            …
          </Text>
        ) : null}
        {!loading && (payload?.campaigns.length ?? 0) === 0 && errorMsg === null ? (
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.bodyText, { color: surface.textSecondary }]}>
              No campaigns yet. Create your first sponsored placement with New — your products and
              store then appear in search and home with a Sponsored tag.
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Booking modal */}
      <Modal
        visible={bookOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setBookOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <ScrollView
            contentContainerStyle={styles.modalSheetScroll}
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={[
                styles.modalSheet,
                { backgroundColor: surface.background, borderColor: surface.border },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
                {t.maNewCampaign}
              </Text>

              <View style={styles.formatRow}>
                {formats.map((f) => (
                  <Pressable
                    key={f.key}
                    onPress={() => setFormat(f.key)}
                    style={[
                      styles.formatCard,
                      {
                        backgroundColor:
                          format === f.key ? BRAND_COLORS.goldenYellow : surface.surface1,
                        borderColor: format === f.key ? BRAND_COLORS.goldenYellow : surface.border,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('Select {x0} format', language, {
                      x0: f.label,
                    })}
                  >
                    <Ionicons
                      name={f.icon}
                      size={16}
                      color={format === f.key ? BRAND_COLORS.charcoalBlack : surface.textSecondary}
                    />
                    <Text
                      style={[
                        styles.formatLabel,
                        {
                          color:
                            format === f.key ? BRAND_COLORS.charcoalBlack : surface.textPrimary,
                        },
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[styles.bodyText, { color: surface.textMuted }]}>
                {formats.find((f) => f.key === format)?.hint}
              </Text>

              {format === 'search_keyword' ? (
                <>
                  <Text style={[styles.inputLabel, { color: surface.textSecondary }]}>
                    {t.maSearchKeyword}
                  </Text>
                  <TextInput
                    value={keyword}
                    onChangeText={setKeyword}
                    placeholder="amul"
                    placeholderTextColor={surface.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: surface.surface1,
                        color: surface.textPrimary,
                        borderColor: surface.border,
                      },
                    ]}
                    autoCapitalize="none"
                  />
                </>
              ) : null}

              {format === 'home_banner' ? (
                <>
                  <Text style={[styles.inputLabel, { color: surface.textSecondary }]}>
                    {t.maBannerSlot}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {[1, 2, 3].map((s) => (
                      <Pressable
                        key={s}
                        onPress={() => setSlot(String(s))}
                        style={[
                          styles.slotBtn,
                          {
                            backgroundColor:
                              slot === String(s) ? BRAND_COLORS.goldenYellow : surface.surface1,
                            borderColor:
                              slot === String(s) ? BRAND_COLORS.goldenYellow : surface.border,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={translateTemplate('Banner slot {x0}', language, {
                          x0: s,
                        })}
                      >
                        <Text
                          style={[
                            styles.formatLabel,
                            {
                              color:
                                slot === String(s)
                                  ? BRAND_COLORS.charcoalBlack
                                  : surface.textPrimary,
                            },
                          ]}
                        >
                          Slot {s}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}

              <Text style={[styles.inputLabel, { color: surface.textSecondary }]}>
                Headline (3-80 chars)
              </Text>
              <TextInput
                value={headline}
                onChangeText={setHeadline}
                placeholder={t.maStorePlaceholder}
                placeholderTextColor={surface.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface1,
                    color: surface.textPrimary,
                    borderColor: surface.border,
                  },
                ]}
              />

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inputLabel, { color: surface.textSecondary }]}>
                    Days (1-30)
                  </Text>
                  <TextInput
                    value={days}
                    onChangeText={setDays}
                    keyboardType="number-pad"
                    style={[
                      styles.input,
                      {
                        backgroundColor: surface.surface1,
                        color: surface.textPrimary,
                        borderColor: surface.border,
                      },
                    ]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inputLabel, { color: surface.textSecondary }]}>Preview</Text>
                  <Text style={[styles.previewAmount, { color: SURFACE_DARK.brandOnDark }]}>
                    {previewAmount !== null ? formatPaise(previewAmount) : '—'}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() => setSubmitNow(!submitNow)}
                style={styles.draftToggle}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: submitNow }}
                accessibilityLabel={t.mAdsDraftToggle}
              >
                <Ionicons
                  name={submitNow ? 'checkbox' : 'square-outline'}
                  size={18}
                  color={BRAND_COLORS.goldenYellow}
                />
                <Text style={[styles.bodyText, { color: surface.textSecondary }]}>
                  {submitNow
                    ? 'Goes straight to admin review (payment pending)'
                    : 'Saved as a draft'}
                </Text>
              </Pressable>

              {bookMsg !== null ? (
                <Text style={[styles.bodyText, { color: SURFACE_DARK.brandOnDark }]}>
                  {bookMsg}
                </Text>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <Pressable
                  onPress={() => setBookOpen(false)}
                  style={[styles.sheetBtn, { backgroundColor: surface.surface2 }]}
                  accessibilityRole="button"
                  accessibilityLabel={t.cancelBtn}
                >
                  <Text style={[styles.sheetBtnText, { color: surface.textPrimary }]}>
                    {t.cancelBtn}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleBook}
                  disabled={busy}
                  accessibilityState={{ disabled: busy, busy: busy }}
                  style={[
                    styles.sheetBtn,
                    { backgroundColor: BRAND_COLORS.goldenYellow, opacity: busy ? 0.6 : 1 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t.maCreateA11y}
                >
                  <Text style={[styles.sheetBtnText, { color: BRAND_COLORS.charcoalBlack }]}>
                    {busy ? '…' : 'Create campaign'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};
