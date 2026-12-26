import React, { useCallback, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import {
  BRAND_FAMILY,
  brandAlpha,
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { formatPaise } from '@zaff-it/shared/money';
import { useAsyncData } from '@/shared/hooks/useAsyncData';

type ProStatus = {
  customer_pro_active: boolean;
  expires_at: string | null;
  next_price_paise: number;
};

/**
 * Wave 21 — #8 Zaff VIP Concierge / FastPass (Stitch: zaff_vip_concierge_fast_pass
 * + zaff_vip_benefits_giveaways). Member lounge surface over the W4b pro_memberships
 * backend: live membership card, real pricing-engine perks, concierge runner dispatch
 * via the existing Request-It flow. Honest by design: giveaways that have no DB
 * surface yet render as Coming Soon — no fabricated tickets/countdowns.
 */
export const VipConciergeScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const t = getTranslation(useAppStore((s) => s.language));
  const userId = useAppStore((s) => s.userId);
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream

  const [runText, setRunText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  /**
   * Membership status, through the shared load contract rather than a local
   * `loading` flag.
   *
   * The hand-rolled version this replaced had the same three-state triple as
   * twenty-five other screens, and it swallowed every failure: a `catch {}` that
   * simply stopped the spinner meant a network error and a genuine non-member
   * rendered identically. Both still render the upsell — a customer who cannot
   * reach the server is not going to be sold a membership by an error banner
   * either — but `error` now exists for anything that wants to distinguish them.
   */
  const { data: status, loading } = useAsyncData<ProStatus | null>({
    initial: null,
    enabled: isSupabaseConfigured(),
    load: useCallback(async () => {
      const { data, error } = await supabase.rpc('my_pro_status');
      /* The RPC used to be read for `data` only, so a dropped connection and a
       * genuine non-member produced the same `null` and the same upsell. Throw
       * instead: `useAsyncData` already turns a throw into `error`, and the
       * upsell still renders from `initial`. */
      if (error) throw error;
      if (!data || typeof data !== 'object') return null;
      return {
        customer_pro_active: Boolean(
          (data as { customer_pro_active?: boolean }).customer_pro_active,
        ),
        expires_at: (data as { expires_at?: string | null }).expires_at ?? null,
        next_price_paise: Number((data as { next_price_paise?: number }).next_price_paise ?? 0),
      };
    }, []),
  });

  const isVip = status?.customer_pro_active === true;
  const memberTag = isVip && userId ? `#ZAF-VIP-${userId.slice(0, 4).toUpperCase()}` : null;

  const dispatchRun = (preset?: string) => {
    const text = (preset ?? runText).trim();
    if (text.length < 10) {
      setNotice('Describe your request in at least 10 characters');
      return;
    }
    setNotice(null);
    navigation.navigate('RequestIt', { initialRequest: text });
  };

  const QUICK_RUNS: Array<{
    icon: string;
    title: string;
    sub: string;
    preset: string;
    chip: string;
  }> = [
    {
      icon: 'medical-services',
      title: t.vipRunMeds,
      sub: t.vipRunMedsSub,
      preset: t.vipRunMedsPreset,
      chip: 'EXPRESS',
    },
    {
      icon: 'construct',
      title: t.vipRunHardware,
      sub: t.vipRunHardwareSub,
      preset: t.vipRunHardwarePreset,
      chip: 'EXPRESS',
    },
    {
      icon: 'nutrition',
      title: t.vipRunMandi,
      sub: t.vipRunMandiSub,
      preset: t.vipRunMandiPreset,
      chip: 'MANDI',
    },
  ];

  const PERKS: Array<{ icon: string; title: string; sub: string }> = [
    {
      icon: 'electric-bolt',
      title: t.vipPerkDelivery,
      sub: t.vipPerkDeliverySub,
    },
    {
      icon: 'wallet-outline',
      title: t.vipPerkWallet,
      sub: t.vipPerkWalletSub,
    },
    {
      icon: 'agriculture',
      title: t.vipPerkMandi,
      sub: t.vipPerkMandiSub,
    },
    {
      icon: 'quick-reply',
      title: t.vipPerkRunner,
      sub: t.vipPerkRunnerSub,
    },
    {
      icon: 'shield-checkmark',
      title: t.vipPerkRefund,
      sub: t.vipPerkRefundSub,
    },
  ];

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.canvasLowest }]}
      edges={['top', 'left', 'right']}
    >
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerKicker, { color: BRAND_COLORS.goldenYellow }]}>
            MAKRANA EXPRESS
          </Text>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{t.vipTitle}</Text>
        </View>
        <View
          style={[
            styles.statusPill,
            { backgroundColor: isVip ? BRAND_COLORS.goldenYellow : surface.surface2 },
          ]}
        >
          <Ionicons
            name={isVip ? 'checkmark-circle' : 'star-outline'}
            size={12}
            color={BRAND_COLORS.charcoalBlack}
          />
          <Text style={styles.statusPillText}>
            {loading ? '…' : isVip ? 'ACTIVE VIP' : 'NOT MEMBER'}
          </Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Hero membership card */}
        <LinearGradient
          colors={['#141416', '#1C1F23', '#0B0B0D']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Ionicons name="diamond" size={26} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.heroTitle}>{isVip ? 'ZAFF Gold Member' : 'ZAFF VIP Lounge'}</Text>
              <Text style={styles.heroTag}>{memberTag ?? '#ZAF-VIP-••••'}</Text>
              {isVip && status?.expires_at ? (
                <Text style={styles.heroSub}>
                  Valid till{' '}
                  {new Date(status.expires_at).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </Text>
              ) : (
                <Text style={styles.heroSub}>Ultra-fast hyperlocal privilege lounge — Makrana</Text>
              )}
            </View>
            <Image
              source={require('../../../../assets/zaffcoin.webp')}
              style={styles.heroCoin}
              resizeMode="contain"
              accessibilityLabel={t.vipCoinLabel}
            />
          </View>
          {!isVip && !loading ? (
            <Pressable
              onPress={() => navigation.navigate('Pro')}
              accessibilityRole="button"
              accessibilityLabel={t.vipJoin}
              style={styles.joinBtn}
            >
              <Ionicons name="flash" size={15} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.joinBtnText}>
                Join VIP
                {status?.next_price_paise ? ` — ${formatPaise(status.next_price_paise)}` : ''}
              </Text>
              <Ionicons name="arrow-forward" size={14} color={BRAND_COLORS.charcoalBlack} />
            </Pressable>
          ) : null}
        </LinearGradient>

        {/* Perks */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            {t.vipPrivileges}
          </Text>
          <Text style={[styles.sectionSub, { color: surface.textMuted }]}>
            {isVip
              ? 'All 5 active on your account'
              : 'Everything activates as soon as you become a member'}
          </Text>
          {PERKS.map((p) => (
            <View
              key={p.title}
              style={[
                styles.perkRow,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.perkIconWrap}>
                <Ionicons
                  name={p.icon as keyof typeof Ionicons.glyphMap}
                  size={16}
                  color={BRAND_COLORS.goldenYellow}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.perkTitle, { color: surface.textPrimary }]}>{p.title}</Text>
                <Text style={[styles.perkSub, { color: surface.textMuted }]}>{p.sub}</Text>
              </View>
              {isVip ? (
                <Ionicons name="checkmark-circle" size={16} color="#16A34A" />
              ) : (
                <Ionicons name="lock-closed-outline" size={14} color={surface.textMuted} />
              )}
            </View>
          ))}
        </View>

        {/* Concierge runner composer */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            {t.vipInstantConcierge}
          </Text>
          <Text style={[styles.sectionSub, { color: surface.textMuted }]}>
            Need anything in Makrana? A local runner fetches and delivers it — Hindi / Marwari /
            English
          </Text>
          <View
            style={[
              styles.composer,
              {
                backgroundColor: surface.surface1,
                borderColor: isVip ? BRAND_COLORS.goldenYellow : surface.border,
              },
            ]}
          >
            <TextInput
              value={runText}
              onChangeText={setRunText}
              placeholder={t.vipOrderPlaceholder}
              placeholderTextColor={surface.textMuted}
              multiline
              style={[styles.composerInput, { color: surface.textPrimary }]}
              accessibilityLabel={t.vipRequestLabel}
            />
            <Pressable
              onPress={() => dispatchRun()}
              disabled={runText.trim().length < 10}
              accessibilityState={{ disabled: runText.trim().length < 10 }}
              accessibilityRole="button"
              accessibilityLabel={t.vipRunnerLabel}
              style={({ pressed }) => [
                styles.dispatchBtn,
                { opacity: runText.trim().length < 10 ? 0.45 : pressed ? 0.9 : 1 },
              ]}
            >
              <Ionicons name="send" size={14} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.dispatchBtnText}>{t.vipDispatchRunner}</Text>
            </Pressable>
          </View>
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        </View>

        {/* Curated quick runs */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            {t.vipCuratedRuns}
          </Text>
          <Text style={[styles.sectionSub, { color: surface.textMuted }]}>
            1-tap dispatch — Request-It pe prefilled
          </Text>
          {QUICK_RUNS.map((q) => (
            <Pressable
              key={q.title}
              onPress={() => dispatchRun(q.preset)}
              accessibilityRole="button"
              accessibilityLabel={translateTemplate('Quick run: {x0}', language, { x0: q.title })}
              style={[
                styles.runCard,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.runIconWrap}>
                <Ionicons
                  name={q.icon as keyof typeof Ionicons.glyphMap}
                  size={18}
                  color={BRAND_COLORS.goldenYellow}
                />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[styles.runTitle, { color: surface.textPrimary }]}>{q.title}</Text>
                  <View style={styles.runChip}>
                    <Text style={styles.runChipText}>{q.chip}</Text>
                  </View>
                </View>
                <Text style={[styles.runSub, { color: surface.textMuted }]} numberOfLines={2}>
                  {q.sub}
                </Text>
              </View>
              <Ionicons name="add-circle" size={22} color={BRAND_COLORS.goldenYellow} />
            </Pressable>
          ))}
        </View>

        {/* Giveaways — honest Coming Soon (no draws table yet) */}
        <View style={styles.section}>
          <View
            style={[
              styles.drawCard,
              { backgroundColor: surface.surface1, borderColor: brandAlpha(0.45) },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="gift-outline" size={18} color={BRAND_COLORS.goldenYellow} />
              <Text style={[styles.sectionTitle, { color: surface.textPrimary, marginBottom: 0 }]}>
                VIP Lucky Draw
              </Text>
            </View>
            <Text style={[styles.drawSub, { color: surface.textMuted }]}>
              Not part of the 31 Dec launch — a draw needs published rules and a licence before
              money is involved, and neither is signed yet. Your VIP benefits above are live today
              and need nothing extra.
            </Text>
            <View style={styles.soonPill}>
              <Text style={styles.soonPillText}>COMING SOON</Text>
            </View>
          </View>
        </View>

        <Text style={[styles.footNote, { color: surface.textMuted }]}>
          Zaff VIP — Makrana Express priority lounge · Express runs, mandi rates, ₹0 surge
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
  },
  backBtn: { padding: 4 },
  headerKicker: { fontSize: 11, fontWeight: '900', letterSpacing: 1.1 },
  headerTitle: { fontSize: 17, fontWeight: '900' },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  statusPillText: { fontSize: 11, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  scroll: { paddingBottom: 32 },
  hero: {
    marginHorizontal: SPACING.screenPadding,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: brandAlpha(0.5),
  },
  heroTopRow: { flexDirection: 'row', gap: SPACING.md, alignItems: 'center' },
  heroTitle: { fontSize: 24, fontWeight: '900', color: BRAND_COLORS.pureWhite, marginTop: 6 },
  heroTag: {
    fontSize: 11,
    fontWeight: '800',
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 0.8,
    marginTop: 2,
  },
  heroSub: { fontSize: 12, color: '#B9BDC4', marginTop: 4 },
  heroCoin: { width: 72, height: 72 },
  joinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: SPACING.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingVertical: 11,
    borderRadius: RADII.md,
  },
  joinBtnText: { fontSize: 14, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  section: { marginTop: SPACING.lg, paddingHorizontal: SPACING.screenPadding },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 2,
  },
  sectionSub: { fontSize: 12, marginBottom: SPACING.sm },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
    marginBottom: SPACING.xs,
  },
  perkIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: brandAlpha(0.14),
    alignItems: 'center',
    justifyContent: 'center',
  },
  perkTitle: { fontSize: 13, fontWeight: '800' },
  perkSub: { fontSize: 11, marginTop: 1 },
  composer: {
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    padding: SPACING.sm,
  },
  composerInput: {
    minHeight: 56,
    fontSize: 13,
    textAlignVertical: 'top',
    padding: 0,
  },
  dispatchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingVertical: 10,
    borderRadius: RADII.md,
    marginTop: 6,
  },
  dispatchBtnText: { fontSize: 13, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  notice: { fontSize: 12, fontWeight: '700', color: '#EF4444', marginTop: 6 },
  runCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
    marginBottom: SPACING.xs,
  },
  runIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: brandAlpha(0.14),
    alignItems: 'center',
    justifyContent: 'center',
  },
  runTitle: { fontSize: 13, fontWeight: '900' },
  runChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.full,
    backgroundColor: brandAlpha(0.2),
  },
  runChipText: {
    fontSize: 11,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 0.6,
  },
  runSub: { fontSize: 11, marginTop: 2 },
  drawCard: {
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    padding: SPACING.md,
  },
  drawSub: { fontSize: 12, marginTop: 6, lineHeight: 17 },
  soonPill: {
    alignSelf: 'flex-start',
    marginTop: SPACING.sm,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  soonPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: BRAND_FAMILY.onBrand,
    letterSpacing: 0.8,
  },
  footNote: {
    textAlign: 'center',
    fontSize: 11,
    marginTop: SPACING.lg,
    paddingHorizontal: SPACING.screenPadding,
  },
});
