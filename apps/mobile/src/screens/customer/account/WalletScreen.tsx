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
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { PressableScale } from '@/shared/ui/PremiumKit';
import { PremiumToast } from '@/components/PremiumToast';
import { EmptyState } from '@/components/StateViews';
import {
  BRAND_COLORS,
  RADII,
  STATUS_COLORS,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
  ZCOIN_TIERS,
  tierProgressFor,
  shouldCelebrate,
} from '@/shared/utils/zCoinTiers';
import type { CustomerStackParamList, CustomerTabParamList } from '@/navigation/types';

type LedgerEntry = {
  id: string;
  kind: 'earn' | 'redeem';
  label: string;
  coins: number;
  when: string;
};

type RewardCat = 'flat' | 'free' | 'vip';

const REDEMPTIONS: {
  id: string;
  label: string;
  sub: string;
  coins: number;
  cat: RewardCat;
  tag: string;
}[] = [
  { id: 'bw', label: 'B&W Xerox ×10', sub: 'Cyber Hub Xerox service', coins: 50, cat: 'free', tag: 'SERVICE' },
  { id: 'r10', label: '₹10 OFF', sub: 'Any order', coins: 100, cat: 'flat', tag: 'FLAT DISCOUNT' },
  { id: 'fdel', label: 'FREE Delivery', sub: 'Next 3 orders', coins: 150, cat: 'free', tag: 'FREE ITEM' },
  { id: 'gday', label: 'Free Britannia Good Day', sub: 'Al-Madina Store pickup', coins: 150, cat: 'free', tag: 'FREE ITEM' },
  { id: 'r50', label: '₹50 OFF', sub: 'Orders ₹299+', coins: 450, cat: 'flat', tag: 'FLAT DISCOUNT' },
  { id: 'vip', label: 'VIP Fast Pass', sub: 'Priority runner, 1 day', coins: 800, cat: 'vip', tag: 'ZAFF VIP' },
];

const BAZAAR_FILTERS: { id: 'all' | RewardCat; label: string }[] = [
  { id: 'all', label: 'All Perks' },
  { id: 'free', label: 'Free Items' },
  { id: 'flat', label: 'Flat Discounts' },
  { id: 'vip', label: 'VIP Passes' },
];

const HOW_IT_WORKS = [
  { q: 'How to earn Z-Coins', a: 'Earn 1 coin for every ₹10 spent, credited after delivery. Reviews with photo proof earn bonus coins.' },
  { q: 'Where to use them', a: 'Apply Z-Coins with one toggle at checkout — valid on cash-on-delivery orders too.' },
  { q: 'Do coins expire?', a: 'Earned coins stay valid for 12 months, and 18 months for Gold tier (500+) members.' },
  { q: 'What is VIP Club?', a: '2000+ coins = Kohinoor tier: free delivery hamesha, priority runner aur 24/7 concierge hotline.' },
];

const SEED_LEDGER: LedgerEntry[] = [
  { id: 'e1', kind: 'earn', label: 'Order #ZAF-84291 delivered', coins: 42, when: 'Today · 11:20 AM' },
  { id: 'e2', kind: 'earn', label: 'Photo review bonus', coins: 15, when: 'Today · 11:21 AM' },
  { id: 'e3', kind: 'earn', label: 'Order #ZAF-84105 delivered', coins: 68, when: 'Yesterday · 7:45 PM' },
  { id: 'e4', kind: 'earn', label: 'Referral — Suresh joined', coins: 100, when: 'Mon · 9:12 AM' },
  { id: 'e5', kind: 'redeem', label: '₹10 OFF redeemed', coins: -100, when: 'Sun · 6:30 PM' },
];

export const WalletScreen: React.FC = () => {
  const navigation =
    useNavigation<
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
  const [streakDays, setStreakDays] = useState<boolean[]>([false, false, false, false, false, false, false]);
  const [dukanCount, setDukanCount] = useState(0);
  const [passbookFilter, setPassbookFilter] = useState<'all' | 'earn' | 'spent'>('all');
  const [bazaarFilter, setBazaarFilter] = useState<'all' | 'flat' | 'free' | 'vip'>('all');
  const [autoApply, setAutoApply] = useState(true);
  const [first500Claiming, setFirst500Claiming] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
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
    if (balance < r.coins) {
      setToast(`${r.coins - balance} more coins needed for ${r.label}`);
      return;
    }
    setBalance((b) => b - r.coins);
    setLedger((l) => [
      { id: `rd${Date.now()}`, kind: 'redeem', label: `${r.label} redeemed`, coins: -r.coins, when: 'Just now' },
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

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: surface.background }]}>
      {/* Header — back + stacked title + live coin chip (Stitch) */}
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back to home"
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerKicker, { color: surface.textMuted }]}>
            ZAFF-IT WALLET
          </Text>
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
            accessibilityLabel="Claim first 500 users bonus"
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
          colors={[BRAND_COLORS.goldenYellowLight, BRAND_COLORS.goldenYellow, BRAND_COLORS.goldDeep]}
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
              <Text style={styles.heroSub}>
                = ₹{Math.floor(balance / 10)}.00 Instant Checkout Cash
              </Text>
            </View>
            <Image
              source={require('../../../../assets/zaffcoin-v2.png')}
              style={styles.coinFaceImage}
              resizeMode="contain"
              accessibilityLabel="ZaffCoin"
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
                setToast(v ? 'Auto-apply on — the maximum discount applies automatically at checkout' : 'Auto-apply OFF');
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
              accessibilityLabel="Redeem coins"
              style={({ pressed }) => [styles.heroBtnDark, { opacity: pressed ? 0.9 : 1 }]}
            >
              <Ionicons name="bag-handle" size={15} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.heroBtnDarkText}>Redeem (₹{Math.floor(balance / 10)})</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setOpenFaq(0);
                scrollRef.current?.scrollTo({ y: faqYRef.current, animated: true });
              }}
              accessibilityRole="button"
              accessibilityLabel="How to earn coins"
              style={({ pressed }) => [styles.heroBtnLight, { opacity: pressed ? 0.9 : 1 }]}
            >
              <Ionicons name="bulb-outline" size={15} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.heroBtnLightText}>How to Earn</Text>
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
          accessibilityLabel="Debit and credit cards coming soon"
        >
          <Image
            source={require('../../../../assets/wallet-hero.png')}
            style={{ width: 78, height: 68 }}
            resizeMode="contain"
          />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '900', color: surface.textPrimary }}>
              Debit & Credit Cards — Coming Soon
            </Text>
            <Text style={{ fontSize: 12, color: surface.textMuted, marginTop: 2 }}>
              Top-ups and cards are coming. Z-Coins already work at checkout.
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
                accessibilityLabel="Retry tier summary load"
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
                  { color: lifetime >= t.min ? BRAND_COLORS.goldenYellowPressed : surface.textMuted },
                ]}
              >
                {t.name} {t.min > 0 ? `• ${t.min}+` : ''}
              </Text>
            ))}
          </View>
        </View>

        {/* Daily Streak Tracker — real earn-days from wallet_ledger */}
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          <View style={styles.streakHead}>
            <View style={styles.streakTitleWrap}>
              <Ionicons name="flame" size={18} color="#EA580C" />
              <Text style={[styles.streakTitle, { color: surface.textPrimary }]}>
                Daily Streak Tracker
              </Text>
            </View>
            <View style={styles.hotChip}>
              <Text style={styles.hotChipText}>
                {streakDays.filter(Boolean).length} Days Hot!
              </Text>
            </View>
          </View>
          <Text style={[styles.streakSub, { color: surface.textMuted }]}>
            {isLive
              ? 'Earning days in the last 7 — your streak grows when an order is delivered'
              : 'Your streak updates with every order you complete'}
          </Text>
          <View style={styles.streakRow}>
            {streakDays.map((done, i) => {
              const isToday = i === 6;
              return (
                <View key={i} style={styles.streakDayWrap}>
                  <View
                    style={[
                      styles.streakCircle,
                      {
                        backgroundColor: done ? '#16A34A' : surface.surface3,
                      },
                    ]}
                  >
                    <Ionicons
                      name={done ? 'checkmark' : isToday ? 'flame-outline' : 'close'}
                      size={14}
                      color={done || isToday ? BRAND_COLORS.pureWhite : surface.textMuted}
                    />
                  </View>
                  <Text
                    style={[
                      styles.streakDayLabel,
                      { color: isToday ? BRAND_COLORS.goldenYellowPressed : surface.textMuted },
                    ]}
                  >
                    {isToday ? 'Today' : `D${i + 1}`}
                  </Text>
                </View>
              );
            })}
          </View>
          <View style={[styles.streakRewardBanner, { backgroundColor: surface.surface2 }]}>
            <Ionicons name="gift-outline" size={15} color={BRAND_COLORS.goldenYellowPressed} />
            <Text style={[styles.streakRewardText, { color: surface.textSecondary }]}>
              Day 7 Mega Reward: 50 Z-Coins + 100% Free Express Delivery coupon
            </Text>
          </View>
        </View>

        {/* Earn Z-Coins Booster Missions — real actions */}
        <View style={styles.sectionHeadRow}>
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            Earn Z-Coins Booster Missions
          </Text>
          <View style={styles.missionHintChip}>
            <Text style={styles.missionHintText}>Tap to complete</Text>
          </View>
        </View>

        {/* 1) Rate order */}
        <View style={[styles.missionCard, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
          <View style={[styles.missionIcon, { backgroundColor: 'rgba(37,99,235,0.14)' }]}>
            <Ionicons name="star-outline" size={18} color="#2563EB" />
          </View>
          <View style={styles.missionMid}>
            <Text style={[styles.missionTitle, { color: surface.textPrimary }]}>
              Rate Order — photo review bonus
            </Text>
            <Text style={[styles.missionSub, { color: surface.textMuted }]}>
              A rating with photo proof earns +15 Z-Coins
            </Text>
          </View>
          <Pressable
            onPress={() => {
              navigation.navigate('AccountTab');
              setToast('Open Orders and rate an order — coins are credited on delivery');
            }}
            accessibilityRole="button"
            style={styles.missionBtn}
          >
            <Text style={styles.missionBtnText}>Rate Now</Text>
          </Pressable>
        </View>

        {/* 2) Refer */}
        <View style={[styles.missionCard, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
          <View style={[styles.missionIcon, { backgroundColor: 'rgba(22,163,74,0.14)' }]}>
            <Ionicons name="people-outline" size={18} color="#16A34A" />
          </View>
          <View style={styles.missionMid}>
            <Text style={[styles.missionTitle, { color: surface.textPrimary }]}>
              Refer Makrana Friend
            </Text>
            <Text style={[styles.missionSub, { color: surface.textMuted }]}>
              Share on WhatsApp — +100 Z-Coins when your friend places the first order
            </Text>
          </View>
          <Pressable
            onPress={() => {
              void Linking.openURL(
                `https://wa.me/?text=${encodeURIComponent(
                  'Try Zaff-It — Makrana’s own quick-commerce app. 25–30 minute delivery at mandi prices. Search Zaff-It on the Play Store.',
                )}`,
              );
              setToast('WhatsApp opened — share the link to get 100 coins on your first order');
            }}
            accessibilityRole="button"
            style={[styles.missionBtn, { backgroundColor: BRAND_COLORS.charcoalBlack }]}
          >
            <Ionicons name="logo-whatsapp" size={13} color="#25D366" />
            <Text style={[styles.missionBtnText, { color: BRAND_COLORS.pureWhite }]}>Invite</Text>
          </Pressable>
        </View>

        {/* 3) Order from 3 dukans — real progress */}
        <View style={[styles.missionCard, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
          <View style={[styles.missionIcon, { backgroundColor: 'rgba(255,199,3,0.16)' }]}>
            <Ionicons name="storefront-outline" size={18} color={BRAND_COLORS.goldenYellowPressed} />
          </View>
          <View style={styles.missionMid}>
            <Text style={[styles.missionTitle, { color: surface.textPrimary }]}>
              Order from 3 different stores
            </Text>
            <Text style={[styles.missionSub, { color: surface.textMuted }]}>
              {Math.min(dukanCount, 3)} of 3 completed
              {dukanCount < 3 ? ' · Need more' : ' — done!'}
            </Text>
            <View style={[styles.missionTrack, { backgroundColor: surface.surface3 }]}>
              <View
                style={[
                  styles.missionFill,
                  {
                    width: `${Math.min(100, Math.round((dukanCount / 3) * 100))}%`,
                    backgroundColor: BRAND_COLORS.goldenYellow,
                  },
                ]}
              />
            </View>
          </View>
          <Pressable
            onPress={() => navigation.navigate('HomeTab')}
            accessibilityRole="button"
            style={styles.missionBtn}
          >
            <Text style={styles.missionBtnText}>Shop</Text>
          </Pressable>
        </View>

        {/* 4) Upload parchi — jumps to Home Parchi modal */}
        <View style={[styles.missionCard, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
          <View style={[styles.missionIcon, { backgroundColor: 'rgba(22,163,74,0.14)' }]}>
            <Ionicons name="receipt-outline" size={18} color="#16A34A" />
          </View>
          <View style={styles.missionMid}>
            <Text style={[styles.missionTitle, { color: surface.textPrimary }]}>
              Upload a grocery list
            </Text>
            <Text style={[styles.missionSub, { color: surface.textMuted }]}>
              Build an order from a list — 20 Z-Coin bonus
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setParchiRequestTick(Date.now());
              navigation.navigate('HomeTab');
            }}
            accessibilityRole="button"
            style={styles.missionBtn}
          >
            <Text style={styles.missionBtnText}>Upload</Text>
          </Pressable>
        </View>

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
              Exclusive Makrana store perks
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
            const affordable = balance >= r.coins;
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
                      { color: r.cat === 'vip' ? BRAND_COLORS.goldenYellowPressed : surface.textMuted },
                    ]}
                  >
                    {r.tag}
                  </Text>
                </View>
                <Text style={[styles.rewardLabel, { color: surface.textPrimary }]} numberOfLines={1}>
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
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            Coins Passbook
          </Text>
          <Text style={[styles.sectionSeeAll, { color: surface.textMuted }]}>
            {isGuest
              ? t.guestCoinsTitle
              : ledgerState === 'error'
                ? 'Ledger temporarily unavailable'
                : isLive && ledgerState === 'loaded'
                  ? 'Real-time ledger'
                  : 'Demo statement'}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.bazaarChips}
        >
          {([
            { id: 'all' as const, label: 'All' },
            { id: 'earn' as const, label: 'Earned' },
            { id: 'spent' as const, label: 'Spent' },
          ]).map((f) => {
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
              return <EmptyState
                icon="receipt-outline"
                title="No transactions yet"
                subtitle="Earn coins on your first order and they will show up here."
                mode="light"
              />;
            }
            return passbookRows.map((e, i) => (
            <View
              key={e.id}
              style={[
                styles.ledgerRow,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: surface.border },
              ]}
            >
              <Ionicons
                name={e.kind === 'earn' ? 'add-circle' : 'remove-circle'}
                size={22}
                color={e.kind === 'earn' ? STATUS_COLORS.successBright : BRAND_COLORS.goldenYellowPressed}
              />
              <View style={styles.ledgerMid}>
                <Text style={[styles.ledgerLabel, { color: surface.textPrimary }]} numberOfLines={1}>
                  {e.label}
                </Text>
                <Text style={[styles.ledgerWhen, { color: surface.textMuted }]}>{e.when}</Text>
              </View>
              <Text
                style={[
                  styles.ledgerCoins,
                  { color: e.kind === 'earn' ? STATUS_COLORS.successTextLight : BRAND_COLORS.goldenYellowPressed },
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
            <View key={f.q} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: surface.border } : null}>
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
                accessibilityLabel="Continue"
                style={({ pressed }) => [styles.celeBtn, pressed && { opacity: 0.9 }]}
              >
                <Text style={styles.celeBtnText}>Continue</Text>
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

const styles = StyleSheet.create({
  celeRoot: {
    flex: 1,
    backgroundColor: 'rgba(10,10,12,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  celeCoin: {
    position: 'absolute',
    top: 0,
  },
  celeCard: {
    width: '84%',
    maxWidth: 420,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    paddingVertical: 26,
    paddingHorizontal: 22,
    gap: 8,
  },
  celeBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,199,3,0.14)',
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    marginBottom: 6,
  },
  celeKicker: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 2.5,
    color: BRAND_COLORS.goldenYellow,
  },
  celeTitle: {
    fontSize: 24,
    fontWeight: '900',
  },
  celePerk: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  celeBtn: {
    marginTop: 12,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 26,
  },
  celeBtnText: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: 14,
    fontWeight: '900',
  },

  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  headerTitle: { fontSize: 22, fontWeight: '800', letterSpacing: 0.2 },
  headerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  headerChipText: { fontSize: 11, fontWeight: '700', color: BRAND_COLORS.charcoalBlack },
  scroll: { paddingBottom: 96 },
  hero: {
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 24,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    shadowColor: BRAND_COLORS.goldenYellow,
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  coinRing: {
    padding: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,199,3,0.25)',
  },
  coinFaceImage: {
    width: 84,
    height: 84,
  },
  rewardCoinInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniCoinIcon: {
    width: 14,
    height: 14,
    marginRight: 4,
  },
  heroRight: { flex: 1 },
  heroLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, color: 'BRAND_COLORS.goldMid' },
  heroBalance: { fontSize: 44, fontWeight: '900', color: BRAND_COLORS.pureWhite, lineHeight: 52 },
  heroSub: { fontSize: 12, color: 'SURFACE_CREAM.borderStrong', marginTop: 2 },
  card: {
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 18,
    padding: 14,
  },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tierTitle: { fontSize: 15, fontWeight: '800' },
  tierNext: { fontSize: 12, marginLeft: 'auto' },
  tierRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  tierRetryText: { fontSize: 12, fontWeight: '800', color: BRAND_COLORS.goldenYellowPressed },
  tierTrack: {
    height: 10,
    borderRadius: 999,
    marginTop: 12,
    overflow: 'hidden',
  },
  tierFill: { height: '100%', borderRadius: 999 },
  tierLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  tierLegendText: { fontSize: 11, fontWeight: '700' },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 20,
    marginBottom: 10,
    marginHorizontal: 16,
  },
  rewardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 16,
  },
  rewardCard: {
    flexGrow: 1,
    flexBasis: '47%',
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    gap: 4,
  },
  rewardLabel: { fontSize: 15, fontWeight: '800' },
  rewardSub: { fontSize: 11 },
  rewardCoinTag: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  rewardCoinText: { fontSize: 12, fontWeight: '800' },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  ledgerMid: { flex: 1 },
  ledgerLabel: { fontSize: 13.5, fontWeight: '600' },
  ledgerWhen: { fontSize: 11, marginTop: 2 },
  ledgerCoins: { fontSize: 15, fontWeight: '900' },
  faqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  faqQ: { fontSize: 13.5, fontWeight: '700', flex: 1, paddingRight: 8 },
  faqA: { fontSize: 12.5, lineHeight: 18, paddingBottom: 12 },
  footNote: { fontSize: 11, textAlign: 'center', marginTop: 16, paddingHorizontal: 24 },
  // ---- Stitch wallet: header ----
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  headerTitleWrap: { flex: 1 },
  headerKicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  headerCoinIcon: { width: 15, height: 15 },
  // ---- Stitch wallet: gold hero ----
  heroTopRow: { flexDirection: 'row', alignItems: 'center' },
  heroBalanceUnit: { fontSize: 16, fontWeight: '800', color: BRAND_COLORS.goldInkDeep },
  heroRateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.65)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 10,
  },
  heroRateText: { fontSize: 11, fontWeight: '800', color: BRAND_COLORS.goldInkDeep },
  guestHero: { borderRadius: RADII.lg, overflow: 'hidden' },
  guestHeroGradient: { padding: 18, gap: 16 },
  guestHeroTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  guestHeroTitle: { fontSize: 17, fontWeight: '900', color: BRAND_COLORS.softWhite, marginBottom: 4 },
  guestHeroSub: { fontSize: 12, color: '#C9C5B8', lineHeight: 17 },
  guestHeroCta: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: RADII.full,
  },
  guestHeroCtaText: { fontSize: 13, fontWeight: '900', color: '#1C1B18' },
  autoApplyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 10,
  },
  autoApplyTextWrap: { flex: 1, paddingRight: 8 },
  autoApplyTitle: { fontSize: 13, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  autoApplySub: { fontSize: 10.5, color: BRAND_COLORS.goldInkDeep, marginTop: 1 },
  heroBtnRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  heroBtnDark: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    borderRadius: 12,
    paddingVertical: 11,
  },
  heroBtnDarkText: { fontSize: 13, fontWeight: '900', color: BRAND_COLORS.goldenYellow },
  heroBtnLight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderRadius: 12,
    paddingVertical: 11,
  },
  heroBtnLightText: { fontSize: 13, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  // ---- Streak ----
  streakHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  streakTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  streakTitle: { fontSize: 15, fontWeight: '900' },
  hotChip: {
    backgroundColor: 'rgba(234,88,12,0.14)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  hotChipText: { fontSize: 10, fontWeight: '900', color: '#EA580C' },
  streakSub: { fontSize: 11, marginTop: 4 },
  streakRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 2,
  },
  streakDayWrap: { alignItems: 'center', gap: 4 },
  streakCircle: {
    width: 30,
    height: 30,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  streakDayLabel: { fontSize: 9.5, fontWeight: '800' },
  streakRewardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 12,
  },
  streakRewardText: { flex: 1, fontSize: 11, fontWeight: '700' },
  // ---- Missions ----
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 8,
  },
  sectionSeeAll: { fontSize: 11, fontWeight: '600' },
  missionHintChip: {
    backgroundColor: 'rgba(255,199,3,0.18)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  missionHintText: { fontSize: 10, fontWeight: '800', color: BRAND_COLORS.goldenYellowPressed },
  missionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  missionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missionMid: { flex: 1 },
  missionTitle: { fontSize: 13, fontWeight: '800' },
  missionSub: { fontSize: 11, marginTop: 2 },
  missionTrack: {
    height: 5,
    borderRadius: 999,
    marginTop: 6,
    overflow: 'hidden',
  },
  missionFill: { height: '100%', borderRadius: 999 },
  missionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  missionBtnText: { fontSize: 12, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  // ---- Bazaar ----
  bazaarChips: { gap: 8, paddingBottom: 8, paddingRight: 16 },
  bazaarChip: {
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  bazaarChipText: { fontSize: 12, fontWeight: '800' },
  rewardTagRow: { marginBottom: 3 },
  rewardTagText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
});
