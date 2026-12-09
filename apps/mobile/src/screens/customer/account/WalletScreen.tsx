/**
 * Z-Coins Wallet • ZAFF-IT loyalty wallet
 *
 * Stitch source screens: z_coins_rewards_wallet, z_coins_level_tier_status,
 * how_z_coins_work_faq_guide, zaff_vip_benefits_giveaways.
 * Brand palette comes from `packages/shared/src/palette.ts` — one hex drives
 * every accent here. Never hardcode a brand colour in this file.
 *
 * MVP note: coins state is client-side (demo) until a wallet_ledger table
 * ships; earn rules below mirror the Stitch blueprint (1 coin / ₹10 spent,
 * review bonus, referral bonus).
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
  Image,
  Animated,
  Dimensions,
  type ScrollViewInstance,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { PressableScale } from '@/shared/ui';
import { PremiumToast } from '@/components/PremiumToast';
import { EmptyState } from '@/components/StateViews';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { styles } from './walletStyles';
import { StreakTracker } from './StreakTracker';
import { BoosterMissions, type MissionId, type MissionSpec } from './BoosterMissions';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { ZCOIN_TIERS, tierProgressFor, shouldCelebrate } from '@/shared/utils/zCoinTiers';
import type { CustomerStackParamList, CustomerTabParamList } from '@/navigation/types';
import {
  BAZAAR_FILTERS,
  HOW_IT_WORKS,
  REDEMPTIONS,
  SEED_LEDGER,
  canAfford,
  coinsShort,
  type LedgerEntry,
} from './walletRewards';
import { formatINR, coinsToPaise } from '@zaff-it/shared/money';

export const WalletScreen: React.FC = () => {
  const navigation = useNavigation<
    BottomTabNavigationProp<CustomerTabParamList> &
      NativeStackNavigationProp<CustomerStackParamList>
  >();
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream
  const setParchiRequestTick = useAppStore((s) => s.setParchiRequestTick);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(useAppStore((s) => s.language));
  /** Guest (no session): show the real zero state — never seeded coins/ledger. */
  const isGuest = userId === null;

  const [balance, setBalance] = useState(isGuest ? 0 : 425);
  const cashValueINR = formatINR(coinsToPaise(balance)); // 10 coins = ₹1
  // Wave 17: lifetime EARNED coins drive tiers (redeem must not demote you);
  // spendable `balance` only drives what can still be redeemed.
  const [lifetime, setLifetime] = useState(isGuest ? 0 : 425);
  const [celebrateIdx, setCelebrateIdx] = useState<number | null>(null);
  const [tierLoadFailed, setTierLoadFailed] = useState(false);
  // CR fix: animation values are created at RENDER time via useMemo (keyed to
  // celebrateIdx) so the modal's coin views bind the SAME objects the effect
  // animates — a ref would render null first and leave coins invisible.
  const celeAnims = useMemo(() => {
    if (celebrateIdx === null) return null;
    return {
      falls: Array.from({ length: 10 }, () => new Animated.Value(0)),
      opacs: Array.from({ length: 10 }, () => new Animated.Value(0)),
    };
  }, [celebrateIdx]);
  const [ledger, setLedger] = useState<LedgerEntry[]>(isGuest ? [] : SEED_LEDGER);
  // CR fix: 'seed' | 'loaded' | 'error' — failed ledger loads must not parade
  // seed rows as a real statement.
  const [ledgerState, setLedgerState] = useState<'seed' | 'loaded' | 'error'>(
    isGuest ? 'loaded' : 'seed',
  );
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [toast, setToast] = useState<string | null>(null);
  // Stitch additions: live ledger, streak, missions, bazaar filters, auto-apply.
  const [isLive, setIsLive] = useState(false);
  const [streakDays, setStreakDays] = useState<boolean[]>([
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  const [dukanCount, setDukanCount] = useState(0);
  const [passbookFilter, setPassbookFilter] = useState<'all' | 'earn' | 'spent'>('all');
  const [bazaarFilter, setBazaarFilter] = useState<'all' | 'flat' | 'free' | 'vip'>('all');
  const [autoApply, setAutoApply] = useState(true);
  const [first500Claiming, setFirst500Claiming] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const bazaarYRef = useRef(0);
  const faqYRef = useRef(0);

  const tier = useMemo(() => tierProgressFor(lifetime), [lifetime]);

  const redeem = (r: (typeof REDEMPTIONS)[number]) => {
    if (isLive) {
      // Wave 17 honesty: live redemption is server-side (checkout
      // create-order RPC -> wallet_redeem, service role only). Client-side
      // mutation would fake the passbook.
      setToast(`${r.label} applies at checkout — turn on Use Z-Coins while placing the order`);
      return;
    }
    if (!canAfford(balance, r)) {
      setToast(`${coinsShort(balance, r)} more coins needed for ${r.label}`);
      return;
    }
    setBalance((b) => b - r.coins);
    setLedger((l) => [
      {
        id: `rd${Date.now()}`,
        kind: 'redeem',
        label: `${r.label} redeemed`,
        coins: -r.coins,
        when: 'Just now',
      },
      ...l,
    ]);
    setToast(`${r.label} unlocked. It applies automatically at checkout.`);
  };

  React.useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  // Wave 17: tier unlock celebration — one-shot gold-coin burst.
  const CELE_COIN_COUNT = 10;
  React.useEffect(() => {
    if (celebrateIdx === null || !celeAnims) return;
    const seq = celeAnims.falls.map((f, i) =>
      Animated.parallel([
        Animated.timing(celeAnims.opacs[i], {
          toValue: 1,
          duration: 160,
          delay: i * 110,
          useNativeDriver: true,
        }),
        Animated.timing(f, {
          toValue: 1,
          duration: 1500,
          delay: i * 110,
          easing: (t) => t * t,
          useNativeDriver: true,
        }),
      ]),
    );
    Animated.parallel(seq).start();
    return () => {
      seq.forEach((a) => a.stop());
    };
  }, [celebrateIdx, celeAnims]);

  const [tierRetryTick, setTierRetryTick] = useState(0);
  // CR fix: each effect run gets an id; state writes from superseded runs
  // (retry spam / unmount race) are dropped.
  const walletRunIdRef = useRef(0);

  const dismissCelebration = () => {
    const idx = celebrateIdx;
    setCelebrateIdx(null);
    if (idx !== null) {
      AsyncStorage.setItem('@zaff_tier_seen_idx', String(idx)).catch(() => undefined);
    }
  };

  // W6: First 500 users Rs100 bonus (1000 coins, 90-day expiry) — server-counter-guarded.
  const claimFirst500 = async () => {
    if (!isSupabaseConfigured() || first500Claiming) return;
    setFirst500Claiming(true);
    try {
      const { data, error } = await supabase.rpc('claim_first500_bonus');
      if (error) {
        if (error.message.includes('already claimed')) {
          setToast('Bonus already claimed');
        } else if (error.message.includes('fully claimed')) {
          setToast('All 500 launch slots are taken');
        } else {
          setToast(error.message);
        }
      } else {
        const credited = (data as { credited_coins?: number } | null)?.credited_coins ?? 0;
        setBalance((b) => b + credited);
        setToast(`First 500 bonus mile — ${credited} coins!`);
      }
    } catch {
      setToast('Could not claim. Please try again in a moment.');
    } finally {
      setFirst500Claiming(false);
    }
  };

  // Live wallet_ledger + streak + dukans (real session only; demo data stays otherwise).
  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const runId = ++walletRunIdRef.current;
    const stale = () => runId !== walletRunIdRef.current;
    void (async () => {
      try {
        const { data: sess } = await supabase.auth.getSession();
        const uid = sess.session?.user?.id;
        if (!uid) return;
        // tierRetryTick: summary retry re-runs this effect (deps below)

        // Wave 17: real tier summary (balance + lifetime earned) from the
        // 057 RPC — SECURITY DEFINER, auth.uid()-scoped, zero client trust.
        let summaryOk = false;
        try {
          const { data: sum } = await supabase.rpc('get_z_coin_summary');
          if (stale()) return;
          if (sum && typeof sum === 'object') {
            summaryOk = true;
            const bal = Number((sum as { balance?: number }).balance ?? 0);
            const life = Number((sum as { lifetime_earned?: number }).lifetime_earned ?? 0);
            setBalance(bal);
            setLifetime(life);
            setTierLoadFailed(false);
            setIsLive(true);
            // Tier unlock celebration: only a STRICTLY higher tier than the
            // last seen one celebrates (persisted locally per device).
            // CR fix: celebration persistence is separate from the summary —
            // a storage failure must not wipe a successfully loaded summary;
            // we just skip the celebration for this run.
            try {
              const seenRaw = await AsyncStorage.getItem('@zaff_tier_seen_idx');
              const seenIdx = seenRaw === null ? -1 : Number(seenRaw);
              const curIdx = tierProgressFor(life).currentIndex;
              if (shouldCelebrate(Number.isFinite(seenIdx) ? seenIdx : -1, curIdx)) {
                setCelebrateIdx(curIdx);
              }
            } catch {
              // celebration persistence unavailable — skip celebration only
            }
          }
        } catch {
          if (stale()) return;
          // CR fix: summary failure must NOT present a seeded tier as real.
          // Lifetime resets to 0 (unknown) and the tier card shows a retry.
          summaryOk = false;
          setTierLoadFailed(true);
          setLifetime(0);
        }
        if (!summaryOk && !stale()) setTierLoadFailed(true);

        if (stale()) return;
        const { data: rows, error: ledErr } = await supabase
          .from('wallet_ledger')
          .select('id, entry_type, coins, reason, balance_after, created_at')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(14);
        if (stale()) return;
        if (ledErr) {
          setLedger([]);
          setLedgerState('error');
        } else if (rows && rows.length > 0) {
          setLedgerState('loaded');
          setIsLive(true);
          // CR fix: ledger balance_after can overstate spendable for up to a
          // day (expired-but-not-yet-swept credits); the 057 summary already
          // excludes them — only fall back to ledger when summary failed.
          if (!summaryOk && rows[0]?.balance_after != null) setBalance(rows[0].balance_after);
          setLedger(
            rows.map((r, i) => ({
              id: String(r.id ?? `${r.created_at}-${i}`),
              kind: (r.coins ?? 0) >= 0 ? ('earn' as const) : ('redeem' as const),
              label: r.reason ?? 'Z-Coins activity',
              coins: r.coins ?? 0,
              when: new Date(r.created_at).toLocaleString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
                timeZone: 'Asia/Kolkata',
              }),
            })),
          );
          const days = new Set(
            rows
              .filter((r) => (r.coins ?? 0) > 0)
              .map((r) => new Date(r.created_at).toDateString()),
          );
          const marks: boolean[] = [];
          for (let i = 6; i >= 0; i -= 1) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            marks.push(days.has(d.toDateString()));
          }
          setStreakDays(marks);
        } else if (rows) {
          // CR fix: successful EMPTY ledger = new live account — seed demo
          // rows must not pose as a "Real-time ledger".
          setLedger([]);
          setLedgerState('loaded');
        }
        const { data: ordRows } = await supabase
          .from('orders')
          .select('store_id')
          .eq('customer_id', uid);
        if (ordRows) {
          setDukanCount(new Set(ordRows.map((o) => o.store_id).filter(Boolean)).size);
        }
      } catch {
        // keep demo data on failure
      }
    })();
  }, [tierRetryTick]);

  /*
   * The four booster missions, as data. `t` is a function of the active language,
   * so the titles have to be built at render time rather than hoisted to module
   * scope — the same reason the persona cards keep their copy in the component.
   */
  const missions: MissionSpec[] = [
    {
      id: 'rate',
      icon: 'star-outline',
      iconColor: '#2563EB',
      iconBg: 'rgba(37,99,235,0.14)',
      title: 'Rate Order — photo review bonus',
      subtitle: 'A rating with photo proof earns +15 Z-Coins',
      cta: 'Rate Now',
    },
    {
      id: 'refer',
      icon: 'people-outline',
      iconColor: '#16A34A',
      iconBg: 'rgba(22,163,74,0.14)',
      title: t.wlReferFriend,
      subtitle: 'Share on WhatsApp — +100 Z-Coins when your friend places the first order',
      cta: 'Invite',
      darkCta: true,
      ctaIcon: 'logo-whatsapp',
      ctaIconColor: '#25D366',
    },
    {
      id: 'threeStores',
      icon: 'storefront-outline',
      iconColor: BRAND_COLORS.goldenYellowPressed,
      iconBg: 'rgba(255,199,3,0.16)',
      title: t.wlOrderThreeStores,
      subtitle: '', // replaced by the progress line
      cta: 'Shop',
      progress: { done: dukanCount, total: 3 },
    },
    {
      id: 'parchi',
      icon: 'receipt-outline',
      iconColor: '#16A34A',
      iconBg: 'rgba(22,163,74,0.14)',
      title: t.wlUploadList,
      subtitle: 'Build an order from a list — 20 Z-Coin bonus',
      cta: 'Upload',
    },
  ];

  /*
   * Each mission does a different kind of "go": navigate, navigate-with-toast, or
   * open a sheet on another screen. All three need this component's navigation and
   * `setParchiRequestTick`, so the card stays presentational and this stays here.
   */
  const onMission = (id: MissionId) => {
    switch (id) {
      case 'rate':
        navigation.navigate('AccountTab');
        setToast('Open Orders and rate an order — coins are credited on delivery');
        break;
      case 'refer':
        void Linking.openURL(
          `https://wa.me/?text=${encodeURIComponent(
            'Try Zaff-It — Makrana\u2019s own quick-commerce app. 25\u201330 minute delivery at mandi prices. Search Zaff-It on the Play Store.',
          )}`,
        );
        setToast('WhatsApp opened — share the link to get 100 coins on your first order');
        break;
      case 'threeStores':
        navigation.navigate('HomeTab');
        break;
      case 'parchi':
        setParchiRequestTick(Date.now());
        navigation.navigate('HomeTab');
        break;
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: surface.background }]}>
      {/* Header — back + stacked title + live coin chip (Stitch) */}
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t.wlBackHome}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerKicker, { color: surface.textMuted }]}>ZAFF-IT WALLET</Text>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>
            Z Coins & Rewards • Wallet
          </Text>
        </View>
        <View style={styles.headerChip}>
          <Ionicons name="help-circle-outline" size={13} color={BRAND_COLORS.charcoalBlack} />
          <Image
            source={require('../../../../assets/zaffcoin-v2.png')}
            style={styles.headerCoinIcon}
            resizeMode="contain"
          />
          <Text style={styles.headerChipText}>{balance}</Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* W6: First 500 users Rs100 bonus claim */}
        {isLive ? (
          <Pressable
            onPress={claimFirst500}
            disabled={first500Claiming}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              marginBottom: 12,
              padding: 12,
              borderRadius: 14,
              backgroundColor: surface.surface1,
              borderWidth: 1,
              borderColor: BRAND_COLORS.goldenYellow,
              opacity: first500Claiming ? 0.6 : 1,
            }}
            accessibilityRole="button"
            accessibilityLabel={t.wlClaimBonus}
          >
            <Ionicons name="gift" size={22} color={BRAND_COLORS.goldenYellow} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '900', color: surface.textPrimary }}>
                First 500 users — ₹100 bonus
              </Text>
              <Text style={{ fontSize: 12, color: surface.textMuted, marginTop: 1 }}>
                1,000 coins, valid 90 days — claim once
              </Text>
            </View>
            <Text style={{ fontSize: 13, fontWeight: '900', color: BRAND_COLORS.goldenYellow }}>
              {first500Claiming ? '…' : 'CLAIM'}
            </Text>
          </Pressable>
        ) : null}

        {/* Hero — a guest has no wallet yet, so the balance card is replaced
            by an activation card. Tapping it starts signup (founder request
            2026-12-02: "Activate Your Wallet" -> signup). */}
        {isGuest ? (
          <Pressable
            onPress={() => navigation.navigate('LoginOtp')}
            accessibilityRole="button"
            accessibilityLabel={t.guestWalletCta}
            style={({ pressed }) => [styles.guestHero, pressed && { opacity: 0.94 }]}
          >
            <LinearGradient
              colors={['#1C1B18', '#2A2823']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.guestHeroGradient}
            >
              <View style={styles.guestHeroTop}>
                <Ionicons name="wallet-outline" size={30} color={BRAND_COLORS.goldenYellow} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.guestHeroTitle}>{t.guestWalletTitle}</Text>
                  <Text style={styles.guestHeroSub}>{t.guestWalletSubtitle}</Text>
                </View>
              </View>
              <View style={styles.guestHeroCta}>
                <Text style={styles.guestHeroCtaText}>{t.guestWalletCta}</Text>
                <Ionicons name="arrow-forward" size={15} color="#1C1B18" />
              </View>
            </LinearGradient>
          </Pressable>
        ) : (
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
            <View style={styles.heroTopRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroLabel}>TOTAL Z-COINS STASH</Text>
                <Text style={styles.heroBalance}>
                  {balance} <Text style={styles.heroBalanceUnit}>Coins</Text>
                </Text>
                <Text style={styles.heroSub}>= {cashValueINR} Instant Checkout Cash</Text>
              </View>
              <Image
                source={require('../../../../assets/zaffcoin-v2.png')}
                style={styles.coinFaceImage}
                resizeMode="contain"
                accessibilityLabel={t.wlZaffCoin}
              />
            </View>

            <View style={styles.heroRateChip}>
              <Ionicons name="swap-horizontal" size={13} color={BRAND_COLORS.goldInkDeep} />
              <Text style={styles.heroRateText}>10 Z-Coins = ₹1 Direct Cash Discount</Text>
            </View>

            {/* Auto-apply at checkout */}
            <View style={styles.autoApplyRow}>
              <View style={styles.autoApplyTextWrap}>
                <Text style={styles.autoApplyTitle}>Auto-Apply at Checkout</Text>
                <Text style={styles.autoApplySub}>Saves maximum ₹ on every order</Text>
              </View>
              <Switch
                value={autoApply}
                onValueChange={(v) => {
                  setAutoApply(v);
                  setToast(
                    v
                      ? 'Auto-apply on — the maximum discount applies automatically at checkout'
                      : 'Auto-apply OFF',
                  );
                }}
                trackColor={{ false: 'rgba(74,58,8,0.35)', true: '#16A34A' }}
                thumbColor="#FFFFFF"
                ios_backgroundColor="rgba(74,58,8,0.35)"
              />
            </View>

            <View style={styles.heroBtnRow}>
              <Pressable
                onPress={() =>
                  scrollRef.current?.scrollTo({ y: bazaarYRef.current, animated: true })
                }
                accessibilityRole="button"
                accessibilityLabel={t.wlRedeemCoins}
                style={({ pressed }) => [styles.heroBtnDark, { opacity: pressed ? 0.9 : 1 }]}
              >
                <Ionicons name="bag-handle" size={15} color={BRAND_COLORS.goldenYellow} />
                <Text style={styles.heroBtnDarkText}>Redeem ({cashValueINR})</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setOpenFaq(0);
                  scrollRef.current?.scrollTo({ y: faqYRef.current, animated: true });
                }}
                accessibilityRole="button"
                accessibilityLabel={t.wlHowToEarnCoins}
                style={({ pressed }) => [styles.heroBtnLight, { opacity: pressed ? 0.9 : 1 }]}
              >
                <Ionicons name="bulb-outline" size={15} color={BRAND_COLORS.charcoalBlack} />
                <Text style={styles.heroBtnLightText}>{t.wlHowToEarn}</Text>
              </Pressable>
            </View>
          </LinearGradient>
        )}

        {/* W20: payment-methods teaser (founder's gold-wallet art, Drive 2026-11-30) */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            marginTop: 12,
            padding: 12,
            borderRadius: 16,
            backgroundColor: surface.surface1,
            borderWidth: 1,
            borderColor: 'rgba(255,199,3,0.45)',
          }}
          accessibilityLabel={t.wlCardsNotInLaunch}
        >
          <Image
            source={require('../../../../assets/wallet-hero.webp')}
            style={{ width: 78, height: 68 }}
            resizeMode="contain"
          />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '900', color: surface.textPrimary }}>
              {t.wlCardsLater}
            </Text>
            <Text style={{ fontSize: 12, color: surface.textMuted, marginTop: 2 }}>
              Cards need a banking partner, so this is not in the 31 Dec launch. Z-Coins, wallet
              balance and COD all work today.
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 999,
              backgroundColor: BRAND_COLORS.goldenYellow,
            }}
          >
            <Text style={{ fontSize: 9, fontWeight: '900', color: BRAND_COLORS.charcoalBlack }}>
              SOON
            </Text>
          </View>
        </View>

        {/* Tier progress */}
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          <View style={styles.tierRow}>
            <Ionicons name={tier.current.icon} size={18} color={BRAND_COLORS.goldenYellowPressed} />
            <Text style={[styles.tierTitle, { color: surface.textPrimary }]}>
              {tier.current.name} Tier
            </Text>
            {tierLoadFailed ? (
              <Pressable
                onPress={() => setTierRetryTick((t) => t + 1)}
                accessibilityRole="button"
                accessibilityLabel={t.wlRetryTier}
                style={styles.tierRetryBtn}
                hitSlop={6}
              >
                <Ionicons name="refresh" size={13} color={BRAND_COLORS.goldenYellowPressed} />
                <Text style={styles.tierRetryText}>Could not load the tier summary — retry</Text>
              </Pressable>
            ) : tier.next ? (
              <Text style={[styles.tierNext, { color: surface.textMuted }]}>
                {isGuest
                  ? 'Sign in to start earning toward ' + tier.next.name
                  : `${tier.coinsToNext.toLocaleString('en-IN')} more coins to ${tier.next.name}`}
              </Text>
            ) : null}
          </View>
          <View style={[styles.tierTrack, { backgroundColor: surface.surface3 }]}>
            <View
              style={[
                styles.tierFill,
                {
                  width: `${Math.max(0, Math.min(100, Math.round(tier.progress * 100)))}%`,
                  backgroundColor: BRAND_COLORS.goldenYellow,
                },
              ]}
            />
          </View>
          <View style={styles.tierLegend}>
            {ZCOIN_TIERS.map((t) => (
              <Text
                key={t.name}
                style={[
                  styles.tierLegendText,
                  {
                    color: lifetime >= t.min ? BRAND_COLORS.goldenYellowPressed : surface.textMuted,
                  },
                ]}
              >
                {t.name} {t.min > 0 ? `• ${t.min}+` : ''}
              </Text>
            ))}
          </View>
        </View>

        {/* Daily streak — own file, see StreakTracker.tsx */}
        <StreakTracker streakDays={streakDays} isLive={isLive} />
        <BoosterMissions
          missions={missions}
          onAction={onMission}
          tapHint={t.wlTapToComplete}
          surface={surface}
        />

        {/* Z-Coins Rewards Bazaar — Stitch filter chips */}
        <View
          onLayout={(e) => {
            bazaarYRef.current = e.nativeEvent.layout.y;
          }}
        >
          <View style={styles.sectionHeadRow}>
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              Z-Coins Rewards Bazaar
            </Text>
            <Text style={[styles.sectionSeeAll, { color: surface.textMuted }]}>
              {t.wlExclusivePerks}
            </Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.bazaarChips}
          >
            {BAZAAR_FILTERS.map((f) => {
              const active = bazaarFilter === f.id;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setBazaarFilter(f.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.bazaarChip,
                    {
                      backgroundColor: active ? BRAND_COLORS.charcoalBlack : surface.surface2,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.bazaarChipText,
                      { color: active ? BRAND_COLORS.goldenYellow : surface.textSecondary },
                    ]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        <View style={styles.rewardsGrid}>
          {REDEMPTIONS.filter((r) => bazaarFilter === 'all' || r.cat === bazaarFilter).map((r) => {
            const affordable = canAfford(balance, r);
            return (
              <PressableScale
                key={r.id}
                onPress={() => redeem(r)}
                style={[
                  styles.rewardCard,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: affordable ? BRAND_COLORS.goldenYellow : surface.border,
                  },
                ]}
              >
                <View style={styles.rewardTagRow}>
                  <Text
                    style={[
                      styles.rewardTagText,
                      {
                        color:
                          r.cat === 'vip' ? BRAND_COLORS.goldenYellowPressed : surface.textMuted,
                      },
                    ]}
                  >
                    {r.tag}
                  </Text>
                </View>
                <Text
                  style={[styles.rewardLabel, { color: surface.textPrimary }]}
                  numberOfLines={1}
                >
                  {r.label}
                </Text>
                <Text style={[styles.rewardSub, { color: surface.textMuted }]} numberOfLines={1}>
                  {r.sub}
                </Text>
                <View
                  style={[
                    styles.rewardCoinTag,
                    { backgroundColor: affordable ? BRAND_COLORS.goldenYellow : surface.surface3 },
                  ]}
                >
                  <View style={styles.rewardCoinInner}>
                    <Image
                      source={require('../../../../assets/zaffcoin-v2.png')}
                      style={styles.miniCoinIcon}
                      resizeMode="contain"
                    />
                    <Text
                      style={[
                        styles.rewardCoinText,
                        { color: affordable ? BRAND_COLORS.charcoalBlack : surface.textMuted },
                      ]}
                    >
                      {r.coins}
                    </Text>
                  </View>
                </View>
              </PressableScale>
            );
          })}
        </View>

        {/* Coins Passbook — real-time statement + filters */}
        <View style={styles.sectionHeadRow}>
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>{t.wlPassbook}</Text>
          <Text style={[styles.sectionSeeAll, { color: surface.textMuted }]}>
            {isGuest
              ? t.guestCoinsTitle
              : ledgerState === 'error'
                ? 'Ledger temporarily unavailable'
                : isLive && ledgerState === 'loaded'
                  ? 'Live statement'
                  : 'Statement'}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.bazaarChips}
        >
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'earn' as const, label: 'Earned' },
            { id: 'spent' as const, label: 'Spent' },
          ].map((f) => {
            const active = passbookFilter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => setPassbookFilter(f.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.bazaarChip,
                  { backgroundColor: active ? BRAND_COLORS.charcoalBlack : surface.surface2 },
                ]}
              >
                <Text
                  style={[
                    styles.bazaarChipText,
                    { color: active ? BRAND_COLORS.goldenYellow : surface.textSecondary },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          {/* An empty list used to render an empty card — a white box with no
              explanation. Say what the customer is looking at instead. */}
          {(() => {
            const passbookRows = ledger
              .filter((e) =>
                passbookFilter === 'all'
                  ? true
                  : passbookFilter === 'earn'
                    ? e.kind === 'earn'
                    : e.kind === 'redeem',
              )
              .slice(0, 8);
            if (passbookRows.length === 0) {
              return (
                <EmptyState
                  icon="receipt-outline"
                  title="No transactions yet"
                  subtitle="Earn coins on your first order and they will show up here."
                  mode="light"
                />
              );
            }
            return passbookRows.map((e, i) => (
              <View
                key={e.id}
                style={[
                  styles.ledgerRow,
                  i > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: surface.border,
                  },
                ]}
              >
                <Ionicons
                  name={e.kind === 'earn' ? 'add-circle' : 'remove-circle'}
                  size={22}
                  color={
                    e.kind === 'earn'
                      ? STATUS_COLORS.successBright
                      : BRAND_COLORS.goldenYellowPressed
                  }
                />
                <View style={styles.ledgerMid}>
                  <Text
                    style={[styles.ledgerLabel, { color: surface.textPrimary }]}
                    numberOfLines={1}
                  >
                    {e.label}
                  </Text>
                  <Text style={[styles.ledgerWhen, { color: surface.textMuted }]}>{e.when}</Text>
                </View>
                <Text
                  style={[
                    styles.ledgerCoins,
                    {
                      color:
                        e.kind === 'earn'
                          ? STATUS_COLORS.successTextLight
                          : BRAND_COLORS.goldenYellowPressed,
                    },
                  ]}
                >
                  {e.coins > 0 ? '+' : ''}
                  {e.coins}
                </Text>
              </View>
            ));
          })()}
        </View>

        {/* How Z-Coins work FAQ */}
        <View
          onLayout={(e) => {
            faqYRef.current = e.nativeEvent.layout.y;
          }}
        >
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            How Z-Coins Work
          </Text>
        </View>
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          {HOW_IT_WORKS.map((f, i) => (
            <View
              key={f.q}
              style={
                i > 0
                  ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: surface.border }
                  : null
              }
            >
              <PressableScale onPress={() => setOpenFaq(openFaq === i ? null : i)} haptic={false}>
                <View style={styles.faqRow}>
                  <Text style={[styles.faqQ, { color: surface.textPrimary }]}>{f.q}</Text>
                  <Ionicons
                    name={openFaq === i ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={surface.textMuted}
                  />
                </View>
                {openFaq === i && (
                  <Text style={[styles.faqA, { color: surface.textSecondary }]}>{f.a}</Text>
                )}
              </PressableScale>
            </View>
          ))}
        </View>

        <Text style={[styles.footNote, { color: surface.textMuted }]}>
          {isLive
            ? 'Z-Coins Never Expire for active ZAFF users. 100% guaranteed doorstep savings across all neighbourhoods.'
            : 'Sample balance. Sign in to see your real coin history. Earn 1 coin per ₹10 on delivery.'}
        </Text>
      </ScrollView>

      {/* Wave 17: Tier unlock celebration overlay */}
      <Modal
        visible={celebrateIdx !== null}
        transparent
        animationType="fade"
        onRequestClose={dismissCelebration}
      >
        <View style={styles.celeRoot}>
          {celebrateIdx !== null &&
            celeAnims &&
            Array.from({ length: CELE_COIN_COUNT }).map((_, i) => {
              const fall = celeAnims.falls[i];
              const opac = celeAnims.opacs[i];
              const leftPct = 8 + i * 9;
              const size = 20 + (i % 3) * 8;
              return (
                <Animated.View
                  key={`cele-coin-${i}`}
                  pointerEvents="none"
                  style={[
                    styles.celeCoin,
                    {
                      left: `${leftPct}%`,
                      opacity: opac,
                      transform: [
                        {
                          translateY: fall.interpolate({
                            inputRange: [0, 1],
                            outputRange: [-60, Dimensions.get('window').height * 0.75],
                          }),
                        },
                        {
                          rotate: fall.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['0deg', '360deg'],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <Image
                    source={require('../../../../assets/zaffcoin-v2.png')}
                    style={{ width: size, height: size }}
                    resizeMode="contain"
                  />
                </Animated.View>
              );
            })}
          {celebrateIdx !== null ? (
            <View style={[styles.celeCard, { backgroundColor: surface.surface1 }]}>
              <View style={styles.celeBadge}>
                <Ionicons
                  name={ZCOIN_TIERS[celebrateIdx].icon}
                  size={30}
                  color={BRAND_COLORS.goldenYellow}
                />
              </View>
              <Text style={styles.celeKicker}>TIER UNLOCKED</Text>
              <Text style={[styles.celeTitle, { color: surface.textPrimary }]}>
                {ZCOIN_TIERS[celebrateIdx].name} Tier 🎉
              </Text>
              <Text style={[styles.celePerk, { color: surface.textMuted }]}>
                {ZCOIN_TIERS[celebrateIdx].perk}
              </Text>
              <Pressable
                onPress={dismissCelebration}
                accessibilityRole="button"
                accessibilityLabel={t.wlContinue}
                style={({ pressed }) => [styles.celeBtn, pressed && { opacity: 0.9 }]}
              >
                <Text style={styles.celeBtnText}>{t.wlContinue}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* Toast */}
      <PremiumToast message={toast} />
    </SafeAreaView>
  );
};
