import React, { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { BRAND_COLORS, RADII, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import { openRazorpayCheckout } from '@/integrations/razorpay/checkout';
import { formatPaise } from '@zaff-it/shared/money';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { withTimeout } from '@/core/api/withTimeout';

interface ProStatus {
  customer_pro_active: boolean;
  expires_at: string | null;
  source: string | null;
  intro_price_used: boolean;
  next_price_paise: number;
}

/**
 * W4b Zaff Pro — customer plan purchase (Razorpay, webhook-verified activation)
 * + Pro benefits already live in pricing engine (free delivery + free handling).
 * Seller/provider plans are shown honestly: purchase happens from their apps.
 */
export const ProScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const role = useAppStore((s) => s.activePersona);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(useAppStore((s) => s.language));
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream

  const [status, setStatus] = useState<ProStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [walletCoins, setWalletCoins] = useState<number | null>(null);
  const [refSummary, setRefSummary] = useState<{
    code?: string;
    total_referrals?: number;
    total_earnings_paise?: number;
  } | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setErrorMsg(OFFLINE_MESSAGE);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await withTimeout(supabase.rpc('my_pro_status')).catch(() => ({
        data: null,
        error: null as null | { message: string },
      }));
      if (error || !data) {
        setErrorMsg(error?.message ?? t.errorGeneric);
      } else {
        setStatus(data as unknown as ProStatus);
        setErrorMsg(null);
      }
      void (async () => {
        const { data: wl } = await withTimeout(
          supabase
            .from('wallet_ledger')
            .select('balance_after')
            .eq('user_id', userId ?? '')
            .order('created_at', { ascending: false })
            .limit(1),
        ).catch(() => ({ data: null }));
        if (wl && wl.length > 0) setWalletCoins(Number(wl[0].balance_after ?? 0));
      })();
      void (async () => {
        const { data: ref } = await withTimeout(supabase.rpc('my_referral_summary')).catch(() => ({
          data: null,
        }));
        if (ref && typeof ref === 'object') setRefSummary(ref as Record<string, unknown>);
      })();
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [t.errorGeneric, userId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const pollActivation = useCallback(async () => {
    for (let i = 0; i < 6; i += 1) {
      await new Promise((r) => setTimeout(r, 5000));
      const { data } = await withTimeout(supabase.rpc('my_pro_status')).catch(() => ({
        data: null,
      }));
      const st = data as unknown as ProStatus | null;
      if (st?.customer_pro_active) {
        setStatus(st);
        setNotice('Zaff Pro is active. Free delivery and free handling are now live.');
        return;
      }
    }
    setNotice(
      'Payment received. Zaff Pro activates within 1–2 minutes — reopen or refresh this screen.',
    );
  }, []);

  const pendingNativePayRef = React.useRef(false);

  React.useEffect(() => {
    const unsub = navigation.addListener?.('focus', () => {
      if (!pendingNativePayRef.current) return;
      pendingNativePayRef.current = false;
      setNotice(t.proSuccessNotice);
      void pollActivation();
    });
    return unsub;
  }, [navigation, pollActivation, t.proSuccessNotice]);

  const handleBuyCustomerPro = useCallback(async () => {
    if (buying || !isSupabaseConfigured()) return;
    setBuying(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? '';
      const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/checkout-create-pro-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan: 'customer' }),
      });
      const json = (await res.json()) as {
        razorpay_order_id?: string;
        amount_paise?: number;
        receipt?: string;
        error?: { message?: string };
      };
      if (!res.ok || !json.razorpay_order_id) {
        setErrorMsg(json.error?.message ?? 'Could not create the Pro order');
        return;
      }

      if (Platform.OS !== 'web') {
        pendingNativePayRef.current = true;
        navigation.navigate('RazorpayCheckout', {
          razorpayOrderId: json.razorpay_order_id,
          amountPaise: json.amount_paise ?? 0,
          currency: 'INR',
          orderNumber: 'Zaff Pro',
          orderId: '',
          kind: 'pro',
        });
        return;
      }

      const result = await openRazorpayCheckout({
        razorpayOrderId: json.razorpay_order_id,
        amountPaise: json.amount_paise ?? 0,
        orderNumber: 'Zaff Pro',
      });

      if (result.outcome === 'success') {
        setNotice(t.proSuccessNotice);
        void pollActivation();
      } else if (result.outcome === 'failed') {
        setErrorMsg(result.description ?? 'Payment failed');
      } else {
        setNotice('Payment cancelled. You can try again anytime.');
      }
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setBuying(false);
    }
  }, [buying, navigation, pollActivation, t.errorGeneric, t.proSuccessNotice]);

  // Role-scoped plans (founder spec): sirf apne persona ka plan dikhta hai
  const plans =
    role === 'merchant'
      ? [
          {
            id: 'seller' as const,
            icon: 'storefront' as const,
            title: t.proPlanSeller,
            price: '₹199 / month',
            sub: 'For your store partner account',
            perks: [
              'Per-order platform fee ₹0',
              'Priority boost in sponsored placement',
              'Same-day settlement eligibility',
              'Activated from the merchant console',
            ],
            buyable: false,
          },
        ]
      : role === 'rider'
        ? [
            {
              id: 'rider' as const,
              icon: 'bicycle' as const,
              title: t.proPlanRider,
              price: '₹149 / month',
              sub: 'For your delivery partner account',
              perks: [
                'Priority dispatch queue',
                'Payout instant top-up access',
                'Managed from the Rider app when enabled in your zone',
              ],
              buyable: false,
            },
          ]
        : [
            {
              id: 'customer' as const,
              icon: 'person' as const,
              title: t.proPlanCustomer,
              price:
                status && !status.intro_price_used && !status.customer_pro_active
                  ? '₹49 first month'
                  : '₹99 / month',
              sub: 'Then ₹99/month',
              perks: [
                'FREE delivery on every order',
                'Zero handling fee',
                'Priority support queue',
              ],
              buyable: true,
            },
          ];

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: surface.background }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          hitSlop={8}
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('CustomerTabs');
          }}
          style={({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.65 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>Zaff Pro</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={[
            BRAND_COLORS.goldenYellowLight,
            BRAND_COLORS.goldenYellow,
            BRAND_COLORS.goldDeep,
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroBadge}>
            <Ionicons name="shield-checkmark" size={13} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.heroBadgeText}>MEMBERSHIP</Text>
          </View>
          <Text style={styles.heroTitle}>
            {role === 'merchant'
              ? 'Seller Pro — a boost for your store'
              : role === 'rider'
                ? 'Rider Pro — dispatch priority'
                : status?.customer_pro_active
                  ? 'You are a Zaff Pro member'
                  : 'Get Zaff Pro — no delivery or handling fees'}
          </Text>
          <Text style={styles.heroSub}>
            {status?.customer_pro_active
              ? `Valid till ${status.expires_at ? new Date(status.expires_at).toLocaleDateString('en-IN') : '—'} · Free delivery and zero handling fee on every order`
              : 'Free delivery and free handling on every order, in one monthly plan.'}
          </Text>
        </LinearGradient>

        {errorMsg !== null ? (
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.borderStrong },
            ]}
          >
            <Text style={[styles.bodyText, { color: surface.textSecondary }]}>{errorMsg}</Text>
            <Pressable
              onPress={() => void load()}
              accessibilityRole="button"
              accessibilityLabel={t.retryBtn}
              style={({ pressed }) => [
                styles.buyBtn,
                { backgroundColor: surface.surface2, opacity: pressed ? 0.78 : 1 },
              ]}
            >
              <Text style={[styles.buyBtnText, { color: surface.textPrimary }]}>{t.retryBtn}</Text>
            </Pressable>
          </View>
        ) : null}

        {notice !== null ? (
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: BRAND_COLORS.electricGreen },
            ]}
          >
            <Text
              style={[styles.bodyText, { color: BRAND_COLORS.electricGreen, fontWeight: '700' }]}
            >
              {notice}
            </Text>
          </View>
        ) : null}

        {/* Money & Rewards — premium */}
        <View style={styles.moneyWrap}>
          <Text style={[styles.moneyTitle, { color: surface.textMuted }]}>MONEY & REWARDS</Text>
          <View style={styles.moneyRow}>
            <View
              style={[
                styles.moneyCard,
                { backgroundColor: BRAND_COLORS.goldSoft, borderColor: BRAND_COLORS.goldBorder },
              ]}
            >
              <Ionicons name="wallet" size={18} color={BRAND_COLORS.goldInkDeep} />
              <Text
                style={[
                  styles.moneyValue,
                  { color: BRAND_COLORS.goldPressedText, fontVariant: ['tabular-nums'] },
                ]}
              >
                {walletCoins === null ? '—' : formatPaise(walletCoins * 10)}
              </Text>
              <Text style={[styles.moneyLabel, { color: BRAND_COLORS.goldPressedText }]}>
                Z-Coins balance
              </Text>
            </View>
            <View
              style={[
                styles.moneyCard,
                {
                  backgroundColor: BRAND_COLORS.electricGreenSurface,
                  borderColor: surface.border,
                },
              ]}
            >
              <Ionicons name="people" size={18} color={BRAND_COLORS.electricGreen} />
              <Text
                style={[
                  styles.moneyValue,
                  { color: BRAND_COLORS.electricGreen, fontVariant: ['tabular-nums'] },
                ]}
              >
                {refSummary?.total_referrals != null ? String(refSummary.total_referrals) : '0'}
              </Text>
              <Text style={[styles.moneyLabel, { color: BRAND_COLORS.electricGreen }]}>
                {t.proReferralsJoined}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => navigation.navigate('Invite')}
            accessibilityRole="button"
            accessibilityLabel={t.inviteTitle}
            style={({ pressed }) => [
              styles.rewardStrip,
              {
                backgroundColor: surface.surface1,
                borderColor: surface.borderStrong,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Ionicons name="gift" size={15} color={BRAND_COLORS.goldInkDeep} />
            <Text style={[styles.rewardText, { color: surface.textPrimary }]} numberOfLines={1}>
              Referral code {refSummary?.code ? refSummary.code : '—'} · you and your friend both
              earn coins
            </Text>
            <Ionicons name="chevron-forward" size={14} color={surface.textMuted} />
          </Pressable>
        </View>

        {plans.map((plan) => (
          <View
            key={plan.id}
            style={[
              styles.card,
              {
                backgroundColor: surface.surface1,
                borderColor: plan.buyable ? BRAND_COLORS.goldenYellow : surface.border,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={[
                  styles.planIcon,
                  { backgroundColor: plan.buyable ? BRAND_COLORS.goldenYellow : surface.surface2 },
                ]}
              >
                <Ionicons
                  name={plan.icon}
                  size={18}
                  color={plan.buyable ? BRAND_COLORS.charcoalBlack : surface.textMuted}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.planTitle, { color: surface.textPrimary }]}>{plan.title}</Text>
                <Text style={[styles.bodyText, { color: surface.textMuted }]}>{plan.sub}</Text>
              </View>
              <Text style={[styles.planPrice, { color: surface.textPrimary }]}>{plan.price}</Text>
            </View>

            {plan.perks.map((perk) => (
              <View key={perk} style={styles.perkRow}>
                <Ionicons name="checkmark-circle" size={14} color={BRAND_COLORS.electricGreen} />
                <Text style={[styles.bodyText, { color: surface.textSecondary, marginTop: 0 }]}>
                  {perk}
                </Text>
              </View>
            ))}

            {plan.buyable ? (
              <Pressable
                onPress={handleBuyCustomerPro}
                disabled={buying || loading || status?.customer_pro_active === true}
                accessibilityState={{
                  disabled: buying || loading || status?.customer_pro_active === true,
                }}
                style={[
                  styles.buyBtn,
                  {
                    opacity: buying || loading || status?.customer_pro_active === true ? 0.55 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={t.proBuyA11y}
              >
                <Text style={styles.buyBtnText}>
                  {status?.customer_pro_active
                    ? 'Zaff Pro is active'
                    : buying
                      ? 'Opening secure payment…'
                      : loading
                        ? 'Checking your plan…'
                        : 'Get Zaff Pro — pay online'}
                </Text>
              </Pressable>
            ) : (
              <Text style={[styles.bodyText, { color: surface.textMuted, marginTop: 8 }]}>
                Purchase happens in that role app. The price shown here is for reference.
              </Text>
            )}
          </View>
        ))}

        <Text style={[styles.bodyText, { color: surface.textMuted, paddingHorizontal: 4 }]}>
          Once Zaff Pro is active, free delivery and zero handling fees apply automatically at
          checkout.
        </Text>

        {/*
          Round 43 — Zaff VIP Concierge lives here now.

          It used to be a row in the Account tab's "Orders & activity" card,
          beside Notifications and Zaffy AI, which made it look like an order
          feature. It is not: it is the concierge/mandir-run benefit of the
          membership, backed by `my_pro_status` — the same RPC this screen
          already reads. Moving it here puts the benefit next to the thing you
          buy to get it, and takes a row out of the orders card, where it never
          belonged.

          This stays a real route: `VipConcierge` is registered in the customer
          stack, and this row is now its only entry point. Deleting the row
          would orphan the screen.
        */}
        <Pressable
          onPress={() => navigation.navigate('VipConcierge')}
          accessibilityRole="button"
          accessibilityLabel={t.accOpenVip}
          style={({ pressed }) => [
            styles.vipLink,
            {
              borderColor: surface.border,
              backgroundColor: surface.surface2,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          <Ionicons name="ribbon-outline" size={18} color={BRAND_COLORS.goldenYellow} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.vipLinkTitle, { color: surface.textPrimary }]}>{t.vipTitle}</Text>
            <Text style={[styles.bodyText, { color: surface.textMuted, marginTop: 0 }]}>
              {t.accVipSub}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  /* Round 43 — the VIP Concierge row on the Pro screen. */
  vipLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 56,
    marginTop: 4,
  },
  vipLinkTitle: { fontSize: 13.5, fontWeight: '800' },
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '900' },
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  hero: { borderRadius: RADII.lg, padding: 18, gap: 8 },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  heroBadgeText: { fontSize: 11, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  heroTitle: { fontSize: 24, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  heroSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: BRAND_COLORS.charcoalBlack,
    opacity: 0.85,
  },
  card: { borderRadius: RADII.lg, borderWidth: 1, padding: 14 },
  bodyText: { fontSize: TYPOGRAPHY.bodySm.fontSize, marginTop: 2 },
  planIcon: {
    width: 38,
    height: 38,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planTitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900' },
  planPrice: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900' },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingLeft: 2 },
  buyBtn: {
    marginTop: 12,
    minHeight: 44,
    paddingVertical: 12,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyBtnText: {
    color: BRAND_COLORS.pureWhite,
    fontWeight: '900',
    fontSize: TYPOGRAPHY.bodySm.fontSize,
  },
  moneyWrap: { marginTop: 4, gap: 10 },
  moneyTitle: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  moneyRow: { flexDirection: 'row', gap: 10 },
  moneyCard: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: RADII.lg,
    padding: 14,
    gap: 4,
  },
  moneyValue: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '900' },
  moneyLabel: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  rewardStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: 12,
  },
  rewardText: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
});
