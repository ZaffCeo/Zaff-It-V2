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
  RefreshControl,
  ScrollView,
  StyleSheet,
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
import { brandAlpha, BRAND_COLORS, BRAND_FAMILY, SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { CoinHeroCard } from './CoinHeroCard';
import { styles } from './walletStyles';
import { initialWalletState, visibleLedger } from './walletState';
import { PassbookList } from './PassbookList';
import { StreakTracker } from './StreakTracker';
import { WalletCardsSoonCard } from './WalletCardsSoonCard';
import { BoosterMissions, type MissionId, type MissionSpec } from './BoosterMissions';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { expiryNotice } from '@/features/customer/walletExpiry';
import { CoinsExpiryCard } from '@/features/customer/components/CoinsExpiryCard';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { ZCOIN_TIERS, tierProgressFor, shouldCelebrate } from '@/shared/utils/zCoinTiers';
import { fetchZaffCoinSummary, type ZaffCoinSummary } from '@/core/api/zaffcoin';
import type { CustomerStackParamList, CustomerTabParamList } from '@/navigation/types';
import {
  BAZAAR_FILTERS,
  HOW_IT_WORKS,
  REDEMPTIONS,
  canAfford,
  redemptionMessage,
  type LedgerEntry,
  type Redemption,
} from './walletRewards';

export const WalletScreen: React.FC = () => {
  const navigation = useNavigation<
    BottomTabNavigationProp<CustomerTabParamList> &
      NativeStackNavigationProp<CustomerStackParamList>
  >();
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream
  const setParchiRequestTick = useAppStore((s) => s.setParchiRequestTick);
  const userId = useAppStore((s) => s.userId);
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  /* The chips are chrome — "Free Items" has to read as Hindi — while the perk
   * cards below them are a catalogue, and those keep their own names. */
  const BAZAAR_FILTER_LABELS: Record<'all' | 'free' | 'flat' | 'vip', string> = {
    all: t.wlFilterAll,
    free: t.wlFilterFree,
    flat: t.wlFilterFlat,
    vip: t.wlFilterVip,
  };
  /** Guest (no session): show the real zero state — never seeded coins/ledger. */
  const isGuest = userId === null;

  /*
   * The wallet mounts at UNKNOWN, never at a number.
   *
   * This used to be `useState(isGuest ? 0 : 425)` with `SEED_LEDGER` underneath:
   * a signed-in customer saw 425 coins and five orders they never placed until
   * the summary RPC answered. On a money screen a plausible fabrication is worse
   * than a crash. `initialWalletState` is pure and tested — see
   * `walletState.ts` for why the state has to be `null` and not `0`.
   */
  const initial = useMemo(() => initialWalletState(isGuest), [isGuest]);
  const [balance, setBalance] = useState<number | null>(initial.balance);
  /*
   * The funded/issued split.
   *
   * `balance` above is what the customer can spend; `funded` is the part of it
   * that somebody has actually paid for. They are normally the same number and
   * become different only when a coin was issued without funding — which the
   * engine now prevents. Showing the distinction on the one screen that states a
   * balance is what keeps "10% of cart" from reading as a promise: the wallet
   * says what is spendable *because it is backed*, not just what is numeric.
   */
  const [coinSummary, setCoinSummary] = useState<ZaffCoinSummary | null>(null);
  // Wave 17: lifetime EARNED coins drive tiers (redeem must not demote you);
  // spendable `balance` only drives what can still be redeemed.
  const [lifetime, setLifetime] = useState<number | null>(initial.lifetime);
  /*
   * Coins expire (025, R3) and nothing in the app ever said so. These are the three
   * numbers 128 adds to the summary; `expiryNotice()` decides whether they add up to
   * a sentence worth showing.
   */
  const [expiry, setExpiry] = useState<{
    expiring7d: number;
    expiring30d: number;
    nextExpiryAt: string | null;
  } | null>(null);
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
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  // CR fix: 'seed' | 'loaded' | 'error' — failed ledger loads must not parade
  // seed rows as a real statement.
  const [ledgerState, setLedgerState] = useState<'seed' | 'loaded' | 'error'>(
    initial.ledgerState === 'loading' ? 'seed' : 'loaded',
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
  const [autoApply, setAutoApply] = useState(false);
  const [first500Claiming, setFirst500Claiming] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const bazaarYRef = useRef(0);
  const faqYRef = useRef(0);

  /*
   * `lifetime === null` means "the server has not told us yet". Tier progress is
   * a claim about the customer's history, so an unknown history must not render
   * as tier zero — it renders as the loading skeleton below. `?? 0` is only used
   * where a *drawing* needs a number, downstream of `summaryState`.
   */
  const tier = useMemo(() => tierProgressFor(lifetime ?? 0), [lifetime]);

  /**
   * Coins are only ever spent by the order RPC (`p_use_wallet`), so a tap can
   * explain the mechanic but never mutate the balance.
   *
   * This used to deduct locally in demo builds and write a "redeemed" passbook
   * row, promising the perk would apply at checkout — nothing carried it there,
   * so the coins vanished. Two perks also promised things the server cannot do
   * at all: delivery fees are never wallet-paid, and a free item is a store
   * fulfilment, not a balance debit. `redemptionMessage` is where that lives.
   */
  const redeem = (perk: Redemption) => {
    if (balance === null && perk.redeemableAtCheckout) {
      // Unknown balance: never guess whether they can afford it.
      setToast('Still loading your coin balance — try again in a moment.');
      return;
    }
    setToast(redemptionMessage(perk, balance, t));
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
        setBalance((b) => (b === null ? credited : b + credited));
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
          const { data: sum, error: sumErr } = await supabase.rpc('get_z_coin_summary');
          if (stale()) return;
          if (sumErr) {
            /* An error and an empty summary both arrive as `sum === null`, and
             * treating them alike let the retry card wait for the line below
             * instead of being raised here. Say it at the point of failure so
             * the ledger fallback runs knowing the summary did not load. */
            summaryOk = false;
            setTierLoadFailed(true);
          } else if (sum && typeof sum === 'object') {
            summaryOk = true;
            const bal = Number((sum as { balance?: number }).balance ?? 0);
            const life = Number((sum as { lifetime_earned?: number }).lifetime_earned ?? 0);
            setBalance(bal);
            setLifetime(life);
            /* Absent fields read as zero, so an older server yields silence rather
             * than a fabricated warning. */
            const asSummary = sum as {
              expiring_7d?: number;
              expiring_30d?: number;
              next_expiry_at?: string | null;
            };
            setExpiry({
              expiring7d: Number(asSummary.expiring_7d ?? 0),
              expiring30d: Number(asSummary.expiring_30d ?? 0),
              nextExpiryAt: asSummary.next_expiry_at ?? null,
            });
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
          /*
           * Independent of the tier summary: the funding split is a different
           * question and a failure here must not blank the tier card (or vice
           * versa). Its own try, its own staleness check.
           */
          try {
            const coin = await fetchZaffCoinSummary();
            if (stale()) return;
            setCoinSummary(coin);
          } catch {
            if (stale()) return;
            setCoinSummary(null);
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
      title: t.wlMissionRateTitle,
      subtitle: t.wlMissionRateSub,
      cta: 'Rate Now',
    },
    {
      id: 'refer',
      icon: 'people-outline',
      iconColor: '#16A34A',
      iconBg: 'rgba(22,163,74,0.14)',
      title: t.wlReferFriend,
      subtitle: t.wlMissionReferSub,
      cta: 'Invite',
      darkCta: true,
      ctaIcon: 'logo-whatsapp',
      ctaIconColor: '#25D366',
    },
    {
      id: 'threeStores',
      icon: 'storefront-outline',
      iconColor: BRAND_COLORS.goldenYellowPressed,
      iconBg: brandAlpha(0.16),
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
      subtitle: t.wlMissionParchiSub,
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
        navigation.navigate('TrackingTab');
        setToast('Open a delivered order to rate & review — bonus coins credit after review');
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

  /* One expression, computed at render: the window rule lives in the feature module,
   * not in this screen. */
  const coinsExpiring = expiryNotice(expiry);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: surface.background }]}>
      {/* Header — back + stacked title + live coin chip (Stitch) */}
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('HomeTab');
          }}
          accessibilityRole="button"
          accessibilityLabel={t.wlBackHome}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <View style={styles.headerTitleWrap}>
          <Text numberOfLines={1} style={[styles.headerKicker, { color: surface.textMuted }]}>
            ZAFF-IT WALLET
          </Text>
          {/* "• Wallet" repeated the kicker directly above it and cost the line
              break that left "&" dangling at the end of line one at 360dp. */}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={[styles.headerTitle, { color: surface.textPrimary }]}
          >
            Z Coins & Rewards
          </Text>
        </View>
        <View style={styles.headerChip}>
          <Ionicons name="help-circle-outline" size={13} color={BRAND_FAMILY.onBrand} />
          <Image
            source={require('../../../../assets/zaffcoin-v2.webp')}
            style={styles.headerCoinIcon}
            resizeMode="contain"
          />
          <Text style={styles.headerChipText}>{balance === null ? '—' : balance}</Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => setTierRetryTick((x) => x + 1)}
            tintColor={BRAND_COLORS.goldInkDeep}
          />
        }
      >
        {/* W6: First 500 users Rs100 bonus claim */}
        {isLive ? (
          <Pressable
            onPress={claimFirst500}
            disabled={first500Claiming}
            accessibilityState={{ disabled: first500Claiming }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              marginBottom: 12,
              padding: 12,
              borderRadius: 16,
              backgroundColor: surface.surface1,
              borderWidth: 1,
              borderColor: BRAND_COLORS.goldenYellow,
              opacity: first500Claiming ? 0.6 : 1,
            }}
            accessibilityRole="button"
            accessibilityLabel={t.wlClaimBonus}
          >
            <Ionicons name="gift" size={22} color={BRAND_COLORS.goldInkDeep} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '900', color: surface.textPrimary }}>
                First 500 users — ₹100 bonus
              </Text>
              <Text style={{ fontSize: 12, color: surface.textMuted, marginTop: 1 }}>
                1,000 coins, valid 90 days — claim once
              </Text>
            </View>
            <Text style={{ fontSize: 13, fontWeight: '900', color: BRAND_COLORS.goldInkDeep }}>
              {first500Claiming ? '…' : 'CLAIM'}
            </Text>
          </Pressable>
        ) : null}

        {/* Customer surfaces are cream by design (W29), so the card is light. */}
        {coinsExpiring !== null ? (
          <CoinsExpiryCard mode="light" notice={coinsExpiring} t={t} />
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
          <CoinHeroCard
            balance={balance}
            coinSummary={coinSummary}
            autoApply={autoApply}
            onToggleAutoApply={(v) => {
              setAutoApply(v);
              setToast(v ? t.wlApplyHintOn : t.wlApplyHintOff);
            }}
            onRedeem={() => scrollRef.current?.scrollTo({ y: bazaarYRef.current, animated: true })}
            onHowToEarn={() => {
              setOpenFaq(0);
              scrollRef.current?.scrollTo({ y: faqYRef.current, animated: true });
            }}
            labels={{
              zaffCoin: t.wlZaffCoin,
              howToEarn: t.wlHowToEarn,
              redeemA11y: t.wlRedeemCoins,
              howToEarnA11y: t.wlHowToEarnCoins,
              checkoutRuleTitle: t.wlCheckoutRuleTitle,
              checkoutRuleSub: t.wlCheckoutRuleSub,
            }}
          />
        )}

        {/* W20: payment-methods teaser (founder's gold-wallet art, Drive 2026-11-30) */}
        <WalletCardsSoonCard
          title={t.wlCardsLater}
          body={t.wlCardsNotInLaunch}
          a11yLabel={t.wlCardsNotInLaunch}
        />

        {/* Tier progress */}
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          <View style={styles.tierRow}>
            <Ionicons name={tier.current.icon} size={18} color={BRAND_COLORS.goldInkDeep} />
            <Text numberOfLines={1} style={[styles.tierTitle, { color: surface.textPrimary }]}>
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
                <Ionicons name="refresh" size={13} color={BRAND_COLORS.goldInkDeep} />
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
                    color:
                      (lifetime ?? -1) >= t.min
                        ? BRAND_COLORS.goldInkDeep
                        : surface.textMuted,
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
                  accessibilityLabel={BAZAAR_FILTER_LABELS[f.id]}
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
                    {BAZAAR_FILTER_LABELS[f.id]}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        <View style={styles.rewardsGrid}>
          {REDEMPTIONS.filter((r) => bazaarFilter === 'all' || r.cat === bazaarFilter).map((r) => {
            /* An unknown balance is not affordable, and a perk the platform cannot
             * honour yet is not highlighted as buyable — the tap explains why. */
            const affordable = r.redeemableAtCheckout && balance !== null && canAfford(balance, r);
            return (
              <PressableScale
                key={r.id}
                onPress={() => redeem(r)}
                accessibilityRole="button"
                accessibilityState={{ disabled: !affordable }}
                accessibilityLabel={translateTemplate('{x0} — {x1} Z-Coins', language, {
                  x0: t[r.labelKey],
                  x1: r.coins,
                })}
                accessibilityHint={t[r.reasonKey ?? 'wlPerkCoinsNeeded'] ?? undefined}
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
                          r.cat === 'vip' ? BRAND_COLORS.goldInkDeep : surface.textMuted,
                      },
                    ]}
                  >
                    {r.redeemableAtCheckout ? t[r.tagKey] : `${t[r.tagKey]} · ${t.wlSoon}`}
                  </Text>
                </View>
                <Text
                  style={[styles.rewardLabel, { color: surface.textPrimary }]}
                  numberOfLines={1}
                >
                  {t[r.labelKey] ?? r.label}
                </Text>
                <Text style={[styles.rewardSub, { color: surface.textMuted }]} numberOfLines={1}>
                  {t[r.subKey] ?? r.sub}
                </Text>
                <View
                  style={[
                    styles.rewardCoinTag,
                    { backgroundColor: affordable ? BRAND_COLORS.goldenYellow : surface.surface3 },
                  ]}
                >
                  <View style={styles.rewardCoinInner}>
                    <Image
                      source={require('../../../../assets/zaffcoin-v2.webp')}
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
            { id: 'all' as const, labelKey: 'wlPassAll' as const },
            { id: 'earn' as const, labelKey: 'wlPassEarned' as const },
            { id: 'spent' as const, labelKey: 'wlPassSpent' as const },
          ].map((f) => {
            const active = passbookFilter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => setPassbookFilter(f.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t[f.labelKey]}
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
                  {t[f.labelKey]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          {/*
            The passbook owns its own four states (loading / failed / empty /
            rows) so the screen cannot accidentally render seed or stale rows.
            `visibleLedger` has already cleared anything that is not confirmed by
            the server — see `walletState.ts`.
          */}
          <PassbookList
            rows={visibleLedger(
              ledgerState === 'loaded' ? 'ready' : ledgerState === 'error' ? 'error' : 'loading',
              ledger,
            )}
            state={
              ledgerState === 'loaded' ? 'ready' : ledgerState === 'error' ? 'error' : 'loading'
            }
            filter={passbookFilter}
            onRetry={() => setTierRetryTick((t) => t + 1)}
            surface={surface}
          />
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
              <PressableScale
                onPress={() => setOpenFaq(openFaq === i ? null : i)}
                haptic={false}
                accessibilityRole="button"
                accessibilityState={{ expanded: openFaq === i }}
                accessibilityLabel={f.q}
              >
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
            ? 'Earned and bonus Z-Coins stay valid for 90 days; refunded Z-Coins stay valid for 180 days (up to 10% per order excluding fees).'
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
                    source={require('../../../../assets/zaffcoin-v2.webp')}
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
