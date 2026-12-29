/**
 * The ZaffCoin hero card — the one place the customer's balance is stated.
 *
 * Extracted from `WalletScreen` in round 61 when the funding-engine lines pushed
 * that screen past its line budget. It is a real component rather than a
 * fragment-in-a-file: it takes a balance and a funding summary and owns nothing
 * else, which is what let `WalletScreen` keep its budget without a new exception.
 *
 * The three lines under the balance are the honest version of the programme:
 *
 *   "= Rs X Instant Checkout Cash"   what the balance is worth
 *   "up to 10% per order"            the ceiling, stated as a ceiling
 *   "campaign-backed" / "expiring"   facts about THIS balance, shown only when
 *                                    they differ from the headline number
 *
 * The old copy said "Direct Cash Discount", which was a promise the platform
 * cannot keep: the cap is a ceiling and reaching it depends on who funded the
 * coins. Saying so on the wallet card is cheaper than explaining it at checkout.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Image, Pressable, StyleSheet, Switch, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { formatINR, coinsToPaise } from '@zaff-it/shared/money';
import type { ZaffCoinSummary } from '@/core/api/zaffcoin';

export interface CoinHeroCardProps {
  /**
   * The spendable balance, or `null` while it is unknown.
   *
   * `null` renders as a skeleton with the word "Loading" — it must never render
   * as `0`, because zero is a claim about the account and loading is a claim
   * about us. This card is the single place a balance is stated; getting it
   * wrong here is what made a fabricated 425 believable.
   */
  balance: number | null;
  coinSummary: ZaffCoinSummary | null;
  /** Auto-apply switch value; the parent owns the state that is submitted. */
  autoApply: boolean;
  onToggleAutoApply: (next: boolean) => void;
  onHowToEarn: () => void;
  onRedeem: () => void;
  /** i18n labels the card renders. Passed in so this file stays translation-free. */
  labels: {
    zaffCoin: string;
    howToEarn: string;
    redeemA11y: string;
    howToEarnA11y: string;
    checkoutRuleTitle?: string;
    checkoutRuleSub?: string;
  };
}

export const CoinHeroCard: React.FC<CoinHeroCardProps> = ({
  balance,
  coinSummary,
  autoApply,
  onToggleAutoApply,
  onHowToEarn,
  onRedeem,
  labels,
}) => {
  const cashValueINR = balance === null ? null : formatINR(coinsToPaise(balance));

  /*
   * The switch's "off" track, mixed from the card's own gradient.
   *
   * It was a literal rgba(74,58,8,.35) — the deep gold in the hero gradient at
   * 35% — because RN's Switch needs a colour and the token system has no
   * "35% of goldInkDeep" entry. Derived here so the value lives next to the card
   * that uses it instead of floating in a style file.
   */
  const deepGoldTrack = `${BRAND_COLORS.goldInkDeep}59`; // .35 alpha as hex

  return (
    <LinearGradient
      colors={[BRAND_COLORS.goldenYellowLight, BRAND_COLORS.goldenYellow, BRAND_COLORS.goldDeep]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <View style={styles.heroTopRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.heroLabel}>TOTAL Z-COINS STASH</Text>
          {balance === null ? (
            /*
             * Unknown balance. The row keeps the same height so the card does not
             * jump when the number arrives, and it says what is happening rather
             * than showing a dash the customer has to interpret.
             */
            <View style={styles.heroLoadingRow}>
              <View style={styles.heroLoadingBar} />
              <Text style={styles.heroLoadingText}>Loading your coins…</Text>
            </View>
          ) : (
            <>
              <Text style={styles.heroBalance}>
                {balance} <Text style={styles.heroBalanceUnit}>Coins</Text>
              </Text>
              <Text style={styles.heroSub}>= {cashValueINR} Instant Checkout Cash</Text>
            </>
          )}
        </View>
        <Image
          source={require('../../../../assets/zaffcoin-v2.webp')}
          style={styles.coinFaceImage}
          resizeMode="contain"
          accessibilityLabel={labels.zaffCoin}
        />
      </View>

      <View style={styles.heroRateChip}>
        <Ionicons name="swap-horizontal" size={13} color={BRAND_COLORS.goldInkDeep} />
        <Text style={styles.heroRateText}>10 Z-Coins = ₹1 · up to 10% per order</Text>
      </View>

      {/*
            The funded/issued split, shown only when it can differ.

            "up to 10% per order" replaces "Direct Cash Discount" because the
            old line was a promise the platform cannot keep: the cap is a
            ceiling, and whether a given order reaches it depends on who funded
            the coins. Saying so on the wallet card is cheaper than explaining
            it at checkout, and it is true.

            `funded_coins < balance_coins` is the case worth a line of copy: it
            means part of the balance has no funder behind it (coins issued
            before the funding engine landed). Naming it honestly is better than
            hiding it and letting the checkout quote look like a bug.
          */}
      {coinSummary !== null && coinSummary.funded_coins < coinSummary.balance_coins ? (
        <View style={styles.heroFundedRow}>
          <Ionicons name="shield-checkmark-outline" size={12} color={BRAND_COLORS.goldInkDeep} />
          <Text style={styles.heroFundedText}>
            {formatINR(coinsToPaise(coinSummary.funded_coins))} campaign-backed
          </Text>
        </View>
      ) : null}

      {coinSummary !== null && coinSummary.expiring_coins > 0 ? (
        <View style={styles.heroFundedRow}>
          <Ionicons name="time-outline" size={12} color={BRAND_COLORS.goldInkDeep} />
          <Text style={styles.heroFundedText}>
            {coinSummary.expiring_coins} coins expiring within 14 days
          </Text>
        </View>
      ) : null}

      {/* Per-order coin reminder — checkout keeps coins OFF until tapped each order */}
      <View style={styles.autoApplyRow}>
        <View style={styles.autoApplyTextWrap}>
          <Text style={styles.autoApplyTitle}>
            {labels.checkoutRuleTitle ?? 'Use Z-Coins at Checkout'}
          </Text>
          <Text style={styles.autoApplySub}>
            {labels.checkoutRuleSub ?? 'Stays off until you turn it on per order'}
          </Text>
        </View>
        <Switch
          value={autoApply}
          onValueChange={onToggleAutoApply}
          trackColor={{ false: deepGoldTrack, true: STATUS_COLORS.success }}
          thumbColor={SURFACE_CREAM.onPrimary}
          ios_backgroundColor={deepGoldTrack}
        />
      </View>

      <View style={styles.heroBtnRow}>
        <Pressable
          onPress={onRedeem}
          accessibilityRole="button"
          accessibilityLabel={labels.redeemA11y}
          style={({ pressed }) => [styles.heroBtnDark, { opacity: pressed ? 0.9 : 1 }]}
        >
          <Ionicons name="bag-handle" size={15} color={BRAND_COLORS.goldenYellow} />
          <Text style={styles.heroBtnDarkText}>
            {cashValueINR ? `Redeem (${cashValueINR})` : 'Redeem'}
          </Text>
        </Pressable>
        <Pressable
          onPress={onHowToEarn}
          accessibilityRole="button"
          accessibilityLabel={labels.howToEarnA11y}
          style={({ pressed }) => [styles.heroBtnLight, { opacity: pressed ? 0.9 : 1 }]}
        >
          <Ionicons name="bulb-outline" size={15} color={BRAND_COLORS.charcoalBlack} />
          <Text style={styles.heroBtnLightText}>{labels.howToEarn}</Text>
        </Pressable>
      </View>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  /*
   * Loading placeholders for the balance line. Sized to the line they replace so
   * the hero does not reflow when the number lands — a card that jumps on a money
   * screen reads as an error.
   */
  heroLoadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  heroLoadingBar: {
    width: 96,
    height: 22,
    borderRadius: 8,
    backgroundColor: `${BRAND_COLORS.goldInkDeep}26`,
  },
  heroLoadingText: { fontSize: 11.5, color: BRAND_COLORS.goldInkDeep, opacity: 0.8 },
  autoApplyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.55)', // over gold gradient: needs less than frostedGlass
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 10,
  },

  autoApplySub: { fontSize: 11, color: BRAND_COLORS.goldInkDeep, marginTop: 1 },
  heroBtnRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  heroBtnDark: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    borderRadius: 12,
    paddingVertical: 11,
  },

  autoApplyTextWrap: { flex: 1, paddingRight: 8 },
  autoApplyTitle: { fontSize: 13, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },

  coinFaceImage: {
    width: 84,
    height: 84,
  },

  hero: {
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 24,
    padding: 20,
    shadowColor: BRAND_COLORS.goldenYellow,
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },

  heroBalance: {
    fontSize: 44,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
    lineHeight: 52,
    fontVariant: ['tabular-nums'],
  },
  heroSub: {
    fontSize: 12,
    fontWeight: '700',
    color: BRAND_COLORS.goldInkDeep,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  card: {
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 16,
    padding: 14,
  },

  heroBalanceUnit: { fontSize: 16, fontWeight: '800', color: BRAND_COLORS.goldInkDeep },
  heroRateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.65)',
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 10,
  },

  heroBtnDarkText: { fontSize: 13, fontWeight: '900', color: BRAND_COLORS.goldenYellow },
  heroBtnLight: {
    flex: 1,
    minHeight: 44,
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
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },

  heroFundedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    paddingHorizontal: 4,
  },

  heroFundedText: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND_COLORS.goldInkDeep,
    opacity: 0.85,
  },
  guestHero: { borderRadius: RADII.lg, overflow: 'hidden' },
  guestHeroGradient: { padding: 18, gap: 16 },
  guestHeroTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  guestHeroTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: BRAND_COLORS.softWhite,
    marginBottom: 4,
  },

  heroLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: BRAND_COLORS.goldInkDeep,
  },

  heroRateText: { fontSize: 11, fontWeight: '800', color: BRAND_COLORS.goldInkDeep },
  /*
   * The funded/expiry lines sit under the rate chip, not inside it: the chip is
   * the programme's terms (unchanging), these are facts about *this* balance.
   * Same row shape, quieter weight, so they read as footnotes to the chip.
   */

  heroTopRow: { flexDirection: 'row', alignItems: 'center' },
});

export default CoinHeroCard;
