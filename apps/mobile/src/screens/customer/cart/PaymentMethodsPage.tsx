/**
 * The payment page that follows a completed checkout button.
 *
 * ── WHAT IT IS ─────────────────────────────────────────────────────────────
 * One page, in the order a customer actually decides: what they owe, then UPI
 * (apps and their own handle, because that is how India pays), then cash at the
 * door, then everything else folded behind "More Payment Options". Zaffy stands
 * at the top with the amount on a card — the mascot does the reassurance, the
 * number does the work.
 *
 * ── WHAT IT DOES NOT DO ────────────────────────────────────────────────────
 * It collects a choice and hands it back as a `PaymentChoice`. It never talks to a
 * gateway, never says "paid", and never touches card data — Razorpay's own checkout
 * owns card entry, which is also what keeps us out of PCI scope.
 *
 * ── HONESTY ABOUT THE MARKS ────────────────────────────────────────────────
 * Paytm and Google Pay render their published vector marks. PhonePe and BHIM have
 * no such source here, so they get a neutral disc with their initial rather than a
 * hand-drawn imitation of a trademark; drop in the licensed SVGs and they upgrade.
 */
import React, { useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TextInput } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { AnyUpiMark, type UpiApp } from './upiAppMarks';
import { isValidVpa } from './vpa';
import type { WalletId } from './upiMarksTheme';
import { useZaffyPaymentLine, zaffyLanguageFor } from '@/features/payment/zaffyPaymentLines';
import { useAppStore } from '@/store/useAppStore';

type T = ReturnType<typeof getTranslation>;

export type { WalletId };

export type PaymentChoice =
  | { method: 'cod' }
  | { method: 'razorpay'; rail: 'upi_intent'; app: UpiApp }
  | { method: 'razorpay'; rail: 'upi_collect'; vpa: string }
  | { method: 'razorpay'; rail: 'wallet'; wallet: WalletId }
  | { method: 'razorpay'; rail: 'card' }
  | { method: 'razorpay'; rail: 'netbanking' };

/**
 * ── WHY THIS PAGE IS ORDERED THE WAY IT IS ─────────────────────────────────
 * Razorpay's retail rates (razorpay.com/pricing, checked 2026-11): a flat **2% platform
 * fee + 18% GST on the fee** for every domestic instrument, and **zero MDR on bank-to-bank
 * UPI and RuPay debit by RBI mandate** — so UPI is the cheapest rail we have even though
 * the platform fee is nominally the same. Cards, net banking and wallets: 2%. Pay Later and
 * every EMI variant: 3%. Corporate cards: 2.15%. Amex/Diners: 3%.
 *
 * Hence the order below: UPI first (cheapest for us, fewest steps for the customer), then
 * cards / net banking / wallets, then Pay Later last — which stays disabled until it is
 * switched on in the Razorpay dashboard.
 *
 * What is deliberately NOT on this screen: a fee percentage beside a tile. Those are
 * *merchant* costs and we do not surcharge anyone, so printing "2%" would invent a charge
 * the customer never pays. The single fee claim we do make — "Zero Fee" on UPI — is a
 * promise about their bill, and it is true.
 */
/**
 * Wallets we offer, in the order Razorpay lists them for us.
 *
 * This list is a *claim about our Razorpay account*: a wallet that is not enabled on
 * the account will fail at the gateway even though it appears here. Trim this array in
 * one place — never branch on a wallet name anywhere else in the app.
 */
export const WALLETS: ReadonlyArray<{ id: WalletId; brand: string }> = [
  { id: 'amazonpay', brand: 'Zaff Quick Wallet' },
  { id: 'mobikwik', brand: 'Prepaid Cash Wallet' },
  { id: 'freecharge', brand: 'Rewards Balance' },
  { id: 'airtelmoney', brand: 'Digital Account' },
];

const INK = SURFACE_CREAM.textPrimary;
const INK_MUTED = SURFACE_CREAM.textMuted;

function line(t: T, key: string, fallback: string): string {
  const value = (t as unknown as Record<string, unknown>)[key];
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

/**
 * The four UPI rails, in the order the page shows them.
 */
type UpiTile = {
  key: string;
  app: UpiApp;
  labelKey: 'payTileInstant' | 'payTileScan' | 'payTileApp' | 'payTileId';
  mark: 'paytm' | 'gpay' | 'phonepe' | 'bhim';
};

const UPI_TILES: ReadonlyArray<UpiTile> = [
  { key: 'gpay', app: 'googlepay', labelKey: 'payTileInstant', mark: 'paytm' },
  { key: 'phonepe', app: 'other', labelKey: 'payTileScan', mark: 'gpay' },
  { key: 'paytm', app: 'paytm', labelKey: 'payTileApp', mark: 'phonepe' },
  { key: 'bhim', app: 'other', labelKey: 'payTileId', mark: 'bhim' },
];

type Props = {
  visible: boolean;
  amountLabel: string;
  codEnabled: boolean;
  codBlockedReason?: string | null;
  submitting?: boolean;
  t: T;
  /** Zaff Coins, when checkout has a balance to spend. */
  coins?: { availableLabel: string; applied: boolean; onToggle: (applied: boolean) => void };
  onClose: () => void;
  onChoose: (choice: PaymentChoice) => void;
};

export function PaymentMethodsPage({
  visible,
  amountLabel,
  codEnabled,
  codBlockedReason,
  submitting = false,
  t,
  coins,
  onClose,
  onChoose,
}: Props) {
  const [vpa, setVpa] = useState('');
  /* Zaffy's line follows the app language and never repeats until the list is used up;
   * tapping the bubble shuffles it, which is the only "animation" a quote needs. */
  const zaffy = useZaffyPaymentLine(zaffyLanguageFor(useAppStore((state) => state.language)));
  const [walletOpen, setWalletOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const vpaValid = useMemo(() => isValidVpa(vpa), [vpa]);

  const close = () => {
    if (submitting) return;
    onClose();
  };

  const choose = (choice: PaymentChoice) => {
    if (submitting) return;
    onChoose(choice);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={close}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={line(t, 'paySheetDismiss', 'Back to checkout')}
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={22} color={INK} />
          </Pressable>
          <View style={styles.brand}>
            <Image
              source={require('../../../../assets/payment/ic-infinity.webp')}
              style={styles.brandMark}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
            <Text style={styles.brandText}>ZAFF-IT</Text>
          </View>
          <Text style={styles.headerTag}>{line(t, 'payPageTag', 'PAYMENT')}</Text>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* ── Zaffy, the amount, and the promise ─────────────────────── */}
          {/*
           * The banner is the founder's art (`assets/payment/hero-payment.webp`, cropped
           * from hero_zaffy_v1_yellow_blank.png), drawn with a *blank* bubble and a
           * *blank* board on purpose: the line and the amount are live views, so they can
           * change language and price without a new image. Overlay positions come from
           * the kit's README (bubble top 10% / left 50% / width 43%, board top 41% / left
           * 42% / width 54%) and are percentages, so they hold at any width.
           */}
          <View style={styles.hero}>
            <Image
              source={require('../../../../assets/payment/hero-payment.webp')}
              style={styles.heroArt}
              resizeMode="cover"
              accessibilityIgnoresInvertColors
            />
            <Pressable
              onPress={zaffy.shuffle}
              accessibilityRole="button"
              accessibilityLabel={zaffy.line}
              style={({ pressed }) => [styles.bubble, pressed && styles.pressed]}
            >
              <Text style={styles.bubbleText} numberOfLines={2} adjustsFontSizeToFit>
                {zaffy.line}
              </Text>
            </Pressable>

            <View style={styles.board}>
              <Text style={styles.boardLabel}>{line(t, 'payTotalToPay', 'Total to Pay')}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.boardAmount}>
                {amountLabel}
              </Text>
              <View style={styles.safeChip}>
                <Image
                  source={require('../../../../assets/payment/ic-shield.webp')}
                  style={styles.safeChipIcon}
                  accessibilityIgnoresInvertColors
                />
                <Text style={styles.safeChipText}>
                  {line(t, 'paySecurePayments', 'Secure Payments')}
                </Text>
              </View>
            </View>
          </View>

          {/* ── Zaff Coins ─────────────────────────────────────────────── */}
          {coins ? (
            <>
              <View style={styles.coinsRow}>
                <Image
                  source={require('../../../../assets/payment/ic-coin.webp')}
                  style={styles.coinDisc}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                />
                <Text style={styles.coinsText} numberOfLines={1} adjustsFontSizeToFit>
                  {line(t, 'payUseCoins', 'Use Zaff Coins')} • {coins.availableLabel}{' '}
                  {line(t, 'payAvailable', 'available')}
                </Text>
                <Switch
                  value={coins.applied}
                  onValueChange={coins.onToggle}
                  disabled={submitting}
                  trackColor={{ false: SURFACE_CREAM.borderStrong, true: BRAND_COLORS.goldSoft }}
                  thumbColor={coins.applied ? BRAND_COLORS.goldenYellow : SURFACE_CREAM.surface1}
                  accessibilityLabel={line(t, 'payUseCoins', 'Use Zaff Coins')}
                />
              </View>
              {/* Only shown while there is something to redeem, because the sentence
               * quotes the cap in rupees — a "you can redeem up to ₹0" note is worse
               * than no note. */}
              {coins.applied ? (
                <View style={styles.coinsNote}>
                  <Image
                    source={require('../../../../assets/payment/ic-offer.webp')}
                    style={styles.noteIcon}
                    accessibilityIgnoresInvertColors
                  />
                  <Text style={styles.coinsNoteText}>
                    {line(t, 'payCoinsNote', 'You can redeem up to 10%')} ({coins.availableLabel}){' '}
                    {line(t, 'payCoinsNoteTail', 'of your order value')}
                  </Text>
                </View>
              ) : null}
            </>
          ) : null}

          {/* ── UPI ────────────────────────────────────────────────────── */}
          <View style={styles.upiBlock}>
            <View style={styles.upiHead}>
              <View style={styles.upiMark}>
                <Text style={styles.upiWord}>UPI</Text>
                <View style={styles.upiWordBar} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.blockTitle}>{line(t, 'payUpiTitle', 'UPI - Instant Pay')}</Text>
                <Text style={styles.blockMeta}>
                  {line(t, 'payUpiMeta', 'Pay using any UPI app')}
                </Text>
              </View>
              <View style={styles.popularBadge}>
                <Text style={styles.popularText}>{line(t, 'payUpiPopular', 'Most Popular')}</Text>
              </View>
              <View style={styles.checkDisc}>
                <Ionicons name="checkmark" size={15} color={SURFACE_CREAM.onPrimary} />
              </View>
            </View>

            <View style={styles.appRow}>
              {UPI_TILES.map((tile) => {
                const tileLabel = t[tile.labelKey];
                return (
                  <Pressable
                    key={tile.key}
                    disabled={submitting}
                    accessibilityState={{ disabled: submitting, busy: submitting }}
                    onPress={() =>
                      choose({ method: 'razorpay', rail: 'upi_intent', app: tile.app })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={tileLabel}
                    style={({ pressed }) => [styles.appTile, pressed && styles.pressed]}
                  >
                    {tile.mark === 'paytm' ? (
                      <Ionicons name="flash-outline" size={24} color={INK} />
                    ) : null}
                    {tile.mark === 'gpay' ? (
                      <Ionicons name="qr-code-outline" size={24} color={INK} />
                    ) : null}
                    {tile.mark === 'phonepe' ? <AnyUpiMark size={24} color={INK} /> : null}
                    {tile.mark === 'bhim' ? (
                      <Ionicons name="at-outline" size={22} color={INK} />
                    ) : null}
                    <Text style={styles.appTileText}>{tileLabel}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* ── Cash on delivery ───────────────────────────────────────── */}
          <Pressable
            disabled={submitting || !codEnabled}
            onPress={() => choose({ method: 'cod' })}
            accessibilityRole="button"
            accessibilityLabel={line(t, 'paySheetCod', 'Cash on Delivery')}
            accessibilityState={{ disabled: submitting || !codEnabled }}
            style={({ pressed }) => [
              styles.codRow,
              (!codEnabled || submitting) && styles.dim,
              pressed && styles.pressed,
            ]}
          >
            <Image
              source={require('../../../../assets/payment/ic-cod.webp')}
              style={styles.codIcon}
              accessibilityIgnoresInvertColors
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.codTitle}>{line(t, 'paySheetCod', 'Cash on Delivery')}</Text>
              <Text style={styles.codMeta}>
                {codEnabled
                  ? line(t, 'paySheetCodMeta', 'Pay by cash or UPI at your door')
                  : (codBlockedReason ?? line(t, 'paySheetCodOff', 'Not available for this order'))}
              </Text>
            </View>
            <View style={styles.radio} />
          </Pressable>

          {/* ── Everything else, folded away ───────────────────────────── */}
          <Pressable
            disabled={submitting}
            onPress={() => setMoreOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{ expanded: moreOpen }}
            accessibilityLabel={line(t, 'payMoreWays', 'More Payment Options')}
            style={({ pressed }) => [styles.moreRow, pressed && styles.pressed]}
          >
            <Image
              source={require('../../../../assets/payment/ic-cards.webp')}
              style={styles.moreIcon}
              accessibilityIgnoresInvertColors
            />
            <Image
              source={require('../../../../assets/payment/ic-netbanking.webp')}
              style={styles.moreIcon}
              accessibilityIgnoresInvertColors
            />
            <Text style={styles.moreText}>{line(t, 'payMoreWays', 'More Payment Options')}</Text>
            <Ionicons name={moreOpen ? 'chevron-up' : 'chevron-down'} size={18} color={INK} />
          </Pressable>

          {moreOpen ? (
            <>
              {/* Cheapest rail first (Razorpay: 2% platform fee everywhere, but UPI carries
               * zero MDR by RBI mandate and is the only one we advertise as fee-free for the
               * customer), then cards / net banking / wallets, then the 3% rails last. */}
              <View style={styles.grid}>
                <Pressable
                  disabled={submitting}
                  accessibilityState={{ disabled: submitting, busy: submitting }}
                  onPress={() => setWalletOpen((open) => !open)}
                  accessibilityRole="button"
                  accessibilityLabel={line(t, 'paySheetWallets', 'Wallets')}
                  style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
                >
                  <Image
                    source={require('../../../../assets/payment/ic-wallet.webp')}
                    style={styles.tileIcon}
                    accessibilityIgnoresInvertColors
                  />
                  <Text style={styles.tileTitle}>{line(t, 'paySheetWallets', 'Wallets')}</Text>
                  <Text style={styles.tileMeta}>
                    {line(t, 'payWalletsMeta', 'Wallet balance & UPI apps')}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={submitting}
                  accessibilityState={{ disabled: submitting, busy: submitting }}
                  onPress={() => choose({ method: 'razorpay', rail: 'card' })}
                  accessibilityRole="button"
                  accessibilityLabel={line(t, 'paySheetCard', 'Cards & EMI')}
                  style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
                >
                  <Image
                    source={require('../../../../assets/payment/ic-cards.webp')}
                    style={styles.tileIcon}
                    accessibilityIgnoresInvertColors
                  />
                  <Text style={styles.tileTitle}>{line(t, 'payCardEmi', 'Cards & EMI')}</Text>
                  <Text style={styles.tileMeta}>
                    {line(t, 'payCardsMeta', 'Visa · RuPay · Debit/Credit')}
                  </Text>
                </Pressable>

                <View style={[styles.tile, styles.dim]}>
                  <Image
                    source={require('../../../../assets/payment/ic-paylater.webp')}
                    style={styles.tileIcon}
                    accessibilityIgnoresInvertColors
                  />
                  <Text style={styles.tileTitle}>{line(t, 'payLater', 'Pay Later')}</Text>
                  <Text style={styles.tileMeta}>
                    {line(t, 'payLaterSoon', 'Pay Later options • coming soon')}
                  </Text>
                </View>

                <Pressable
                  disabled={submitting}
                  accessibilityState={{ disabled: submitting, busy: submitting }}
                  onPress={() => choose({ method: 'razorpay', rail: 'netbanking' })}
                  accessibilityRole="button"
                  accessibilityLabel={line(t, 'payNetBanking', 'Net Banking')}
                  style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
                >
                  <Image
                    source={require('../../../../assets/payment/ic-netbanking.webp')}
                    style={styles.tileIcon}
                    accessibilityIgnoresInvertColors
                  />
                  <Text style={styles.tileTitle}>{line(t, 'payNetBanking', 'Net Banking')}</Text>
                  <Text style={styles.tileMeta}>
                    {line(t, 'payBanksMeta', 'SBI · HDFC · All banks')}
                  </Text>
                </Pressable>
              </View>

              {/* Manual UPI ID: still the only way in when no app is installed, but the
               * mock keeps the primary block to four taps, so it lives here. */}
              <View style={styles.vpaWrap}>
                <Text style={styles.vpaLabel}>{line(t, 'paySheetVpaLabel', 'Your UPI ID')}</Text>
                <View style={styles.vpaRow}>
                  <TextInput
                    value={vpa}
                    onChangeText={setVpa}
                    placeholder={line(t, 'paySheetVpaPlaceholder', 'name@upi')}
                    placeholderTextColor={INK_MUTED}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    style={styles.vpaInput}
                    accessibilityLabel={line(t, 'paySheetVpaLabel', 'Your UPI ID')}
                    onSubmitEditing={() =>
                      vpaValid &&
                      choose({ method: 'razorpay', rail: 'upi_collect', vpa: vpa.trim() })
                    }
                  />
                  <Pressable
                    disabled={!vpaValid || submitting}
                    onPress={() =>
                      choose({ method: 'razorpay', rail: 'upi_collect', vpa: vpa.trim() })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={line(t, 'payVerify', 'Verify')}
                    accessibilityState={{ disabled: !vpaValid || submitting }}
                    style={({ pressed }) => [
                      styles.verifyBtn,
                      (!vpaValid || submitting) && styles.verifyOff,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.verifyText}>{line(t, 'payVerify', 'Verify')}</Text>
                  </Pressable>
                </View>
                {vpa.length > 0 && !vpaValid ? (
                  <Text style={styles.vpaHint}>
                    {line(t, 'paySheetVpaBad', 'Type the full ID, like name@okhdfcbank.')}
                  </Text>
                ) : null}
              </View>

              {walletOpen ? (
                <View style={styles.walletList}>
                  {WALLETS.map((wallet) => (
                    <Pressable
                      key={wallet.id}
                      disabled={submitting}
                      accessibilityState={{ disabled: submitting, busy: submitting }}
                      onPress={() =>
                        choose({ method: 'razorpay', rail: 'wallet', wallet: wallet.id })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={wallet.brand}
                      style={({ pressed }) => [styles.walletRow, pressed && styles.pressed]}
                    >
                      <View
                        style={[styles.walletDot, { backgroundColor: BRAND_COLORS.goldenYellow }]}
                      />
                      <Text style={styles.walletLabel}>{wallet.brand}</Text>
                      <Ionicons name="chevron-forward" size={16} color={INK_MUTED} />
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>

        {/* ── Trust, the CTA, and the venture line ─────────────────────── */}
        <View style={styles.footer}>
          <View style={styles.trustCard}>
            <View style={styles.trustCol}>
              <Image
                source={require('../../../../assets/payment/ic-shield.webp')}
                style={styles.trustIcon}
                accessibilityIgnoresInvertColors
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.trustTitle}>
                  {line(t, 'payTrustSecureTitle', 'Your payment is 100% secure')}
                </Text>
                <Text style={styles.trustMeta}>
                  {line(t, 'cartSafeGuarantee', '100% Safe Payment • Instant Refund Guarantee')}
                </Text>
              </View>
            </View>
            <View style={styles.trustDivider} />
            <View style={styles.trustCol}>
              <Image
                source={require('../../../../assets/payment/ic-bolt.webp')}
                style={styles.trustIcon}
                accessibilityIgnoresInvertColors
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.trustTitle} numberOfLines={1}>
                  {line(t, 'payTrustFastTitle', 'Fast & Reliable')}
                </Text>
                <Text style={styles.trustMeta}>
                  {line(t, 'payTrustFastMeta', 'Order in Minutes')}
                </Text>
              </View>
            </View>
          </View>

          <Pressable
            testID="payment-pay-cta"
            disabled={submitting}
            accessibilityState={{ disabled: submitting, busy: submitting }}
            onPress={() => choose({ method: 'razorpay', rail: 'card' })}
            accessibilityRole="button"
            accessibilityLabel={`${line(t, 'payNowCta', 'Pay')} ${amountLabel}`}
            style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
          >
            <Image
              source={require('../../../../assets/payment/ic-infinity.webp')}
              style={styles.ctaMark}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
            <Text numberOfLines={1} style={styles.ctaText}>
              {line(t, 'payNowCta', 'Pay')} {amountLabel}
            </Text>
            <Ionicons name="chevron-forward" size={20} color={BRAND_COLORS.goldenYellow} />
          </Pressable>

          <View style={styles.footLine}>
            <Ionicons name="lock-closed" size={11} color={INK_MUTED} />
            <Text style={styles.trustText}>
              {line(t, 'payTrustLine', '100% Safe & Secure Payments')}
            </Text>
            <View style={styles.footDivider} />
            <Image
              source={require('../../../../assets/payment/ic-zaffy.webp')}
              style={styles.footMark}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
            <Text numberOfLines={1} style={styles.trustText}>
              {line(t, 'payVentureLine', 'ZaffmIND Technologies')}
            </Text>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: SURFACE_CREAM.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.lg ?? 18,
    paddingVertical: 10,
  },
  backBtn: { width: 34, height: 34, alignItems: 'flex-start', justifyContent: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  brandMark: { width: 30, height: 18 },
  brandText: { fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: 0.4, color: INK },
  headerTag: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 2,
    color: INK_MUTED,
  },
  scroll: { paddingHorizontal: SPACING.lg ?? 18, paddingBottom: 10 },

  /* The banner is a 16:9 bitmap with a blank bubble and a blank board; everything the
   * customer reads is a live view positioned over those two blanks. Percentages come
   * from the asset kit's README, so the overlay holds at any width. */
  hero: {
    width: '100%',
    aspectRatio: 1344 / 656,
    borderRadius: RADII.xl ?? 24,
    overflow: 'hidden',
  },
  heroArt: { width: '100%', height: '100%' },
  bubble: {
    position: 'absolute',
    top: '3%',
    left: '50.1%',
    width: '43.2%',
    height: '24%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  bubbleText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    color: INK,
    textAlign: 'center',
  },
  board: {
    position: 'absolute',
    top: '39.7%',
    left: '42.3%',
    width: '54%',
    height: '59%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  boardLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
    color: INK_MUTED,
  },
  boardAmount: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: INK,
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  safeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: SURFACE_CREAM.greenChipBg,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 2,
  },
  safeChipIcon: { width: 12, height: 12 },
  safeChipText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    color: SURFACE_CREAM.greenChipText,
  },

  coinsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 46,
    borderRadius: RADII.lg ?? 16,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldSoft,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  coinDisc: { width: 24, height: 26 },
  noteIcon: { width: 14, height: 14 },
  coinsText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '700', color: INK },
  coinsNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.md ?? 12,
    backgroundColor: SURFACE_CREAM.greenChipBg,
  },
  coinsNoteText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    color: SURFACE_CREAM.greenChipText,
  },

  /* Gold border, not green: gold is "our" recommendation, green is reserved for the
   * zero-fee promise in the badge. */
  upiBlock: {
    marginTop: 18,
    padding: 14,
    borderRadius: RADII.xl ?? 24,
    borderWidth: 2,
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  upiHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  upiMark: { width: 30, alignItems: 'center', justifyContent: 'center' },
  upiWord: { fontSize: 15, lineHeight: 18, fontWeight: '800', fontStyle: 'italic', color: INK },
  upiWordBar: {
    width: 26,
    height: 2,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    marginTop: 1,
  },
  blockTitle: { fontSize: 15, lineHeight: 20, fontWeight: '800', color: INK },
  blockMeta: { fontSize: 11, lineHeight: 15, color: INK_MUTED, marginTop: 1 },
  popularBadge: {
    backgroundColor: SURFACE_CREAM.greenChipBg,
    borderRadius: RADII.full,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  popularText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    color: SURFACE_CREAM.greenChipText,
  },
  checkDisc: {
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },

  appRow: { flexDirection: 'row', gap: 9, marginTop: 12 },
  appTile: {
    flex: 1,
    minHeight: 64,
    borderRadius: RADII.md ?? 12,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    backgroundColor: SURFACE_CREAM.surface1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  appTileText: { fontSize: 13, lineHeight: 17, fontWeight: '700', color: INK },
  upiRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: SURFACE_CREAM.border,
    marginVertical: 8,
  },
  vpaWrap: { marginTop: 10 },
  vpaLabel: { fontSize: 11, lineHeight: 15, fontWeight: '700', color: INK_MUTED, marginBottom: 4 },
  vpaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  vpaInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.borderStrong,
    borderRadius: RADII.md ?? 12,
    paddingHorizontal: 12,
    fontSize: 15,
    color: INK,
  },
  verifyBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: RADII.md ?? 12,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyOff: { opacity: 0.4 },
  verifyText: { fontSize: 15, fontWeight: '700', color: SURFACE_CREAM.onPrimary },
  vpaHint: { fontSize: 13, lineHeight: 17, color: INK_MUTED, marginTop: 6 },

  codRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: RADII.lg ?? 16,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  codIcon: { width: 28, height: 28 },
  codTitle: { fontSize: 15, lineHeight: 20, fontWeight: '800', color: INK },
  codMeta: { fontSize: 13, lineHeight: 17, color: INK_MUTED, marginTop: 1 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    borderWidth: 1.5,
    borderColor: SURFACE_CREAM.borderStrong,
  },

  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: RADII.lg ?? 16,
    backgroundColor: SURFACE_CREAM.surface3,
  },
  moreIcon: { width: 20, height: 20 },
  moreText: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '700', color: INK },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  tile: {
    width: '48.4%',
    minHeight: 74,
    padding: 12,
    gap: 3,
    borderRadius: RADII.lg ?? 16,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  tileIcon: { width: 24, height: 24 },
  tileTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: INK, marginTop: 2 },
  tileMeta: { fontSize: 11, lineHeight: 15, color: INK_MUTED },
  dim: { opacity: 0.55 },
  pressed: { opacity: 0.72 },

  walletList: { marginTop: 10, gap: 8 },
  walletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: RADII.md ?? 12,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  walletDot: { width: 12, height: 12, borderRadius: RADII.full },
  walletLabel: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600', color: INK },

  footer: {
    paddingHorizontal: SPACING.lg ?? 18,
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: SURFACE_CREAM.background,
  },
  trustCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: RADII.lg ?? 16,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    backgroundColor: SURFACE_CREAM.surface1,
    marginBottom: 10,
  },
  trustCol: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  trustDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    backgroundColor: SURFACE_CREAM.border,
    marginHorizontal: 10,
  },
  trustIcon: { width: 22, height: 22 },
  trustTitle: { fontSize: 11, lineHeight: 15, fontWeight: '700', color: INK },
  trustMeta: { fontSize: 11, lineHeight: 14, color: INK_MUTED },

  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 58,
    paddingHorizontal: 18,
    borderRadius: RADII.lg ?? 16,
    borderWidth: 2,
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
  ctaMark: { width: 40, height: 22 },
  ctaText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '800',
    color: SURFACE_CREAM.surface1,
  },
  footLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 5,
  },
  footMark: { width: 13, height: 14 },
  trustText: { flexShrink: 1, minWidth: 0, fontSize: 11, lineHeight: 14, color: INK_MUTED },
  footDivider: {
    width: StyleSheet.hairlineWidth,
    height: 12,
    backgroundColor: SURFACE_CREAM.borderStrong,
    marginHorizontal: 4,
  },
});
