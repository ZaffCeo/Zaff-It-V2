/**
 * The payment page that follows a completed checkout button.
 *
 * ── WHAT IT IS ─────────────────────────────────────────────────────────────
 * One page, in the order a customer actually decides: what they owe, then UPI
 * (apps and their own handle, because that is how India pays), then cash at the
 * door, then everything else folded into four tiles. Zaffy stands at the top with
 * the amount on a card — the mascot does the reassurance, the number does the work.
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
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TextInput } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { AnyUpiMark, GooglePayMark, PaytmMark, UPI_APP_LABEL, type UpiApp } from './upiAppMarks';
import { isValidVpa } from './vpa';
import { WALLET_TINT, type WalletId } from './upiMarksTheme';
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
  | { method: 'razorpay'; rail: 'netbanking' }
  | { method: 'razorpay'; rail: 'qr' };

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
export const WALLETS: ReadonlyArray<{ id: WalletId; label: string }> = [
  { id: 'amazonpay', label: 'Amazon Pay' },
  { id: 'mobikwik', label: 'MobiKwik' },
  { id: 'freecharge', label: 'Freecharge' },
  { id: 'airtelmoney', label: 'Airtel Money' },
];

const INK = SURFACE_CREAM.textPrimary;
const INK_MUTED = SURFACE_CREAM.textMuted;

function line(t: T, key: string, fallback: string): string {
  const value = (t as unknown as Record<string, unknown>)[key];
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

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
            <Ionicons name="infinite" size={20} color={BRAND_COLORS.goldenYellow} />
            <Text style={styles.brandText}>ZAFF-IT</Text>
          </View>
          <Text style={styles.headerTag}>{line(t, 'payPageTag', 'PAYMENT')}</Text>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* ── Zaffy, the amount, and the promise ─────────────────────── */}
          <View style={styles.hero}>
            <Pressable
              onPress={zaffy.shuffle}
              accessibilityRole="button"
              accessibilityLabel={zaffy.line}
              style={({ pressed }) => [styles.heroBubble, pressed && styles.pressed]}
            >
              <Text style={styles.heroBubbleText} numberOfLines={2} adjustsFontSizeToFit>
                {zaffy.line}
              </Text>
            </Pressable>
            <View style={styles.heroRow}>
              <Image
                source={require('../../../../assets/zaffy-mascot-v2.webp')}
                style={styles.heroMascot}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
              />
              <View style={styles.heroCard}>
                <Text style={styles.heroCardLabel}>{line(t, 'payTotalToPay', 'TOTAL TO PAY')}</Text>
                <Text numberOfLines={1} style={styles.heroAmount}>
                  {amountLabel}
                </Text>
                <View style={styles.safeChip}>
                  <Ionicons name="lock-closed" size={11} color={SURFACE_CREAM.greenChipText} />
                  <Text style={styles.safeChipText}>
                    {line(t, 'paySafeChip', '100% Safe & Secure')}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* ── Zaff Coins ─────────────────────────────────────────────── */}
          {coins ? (
            <View style={styles.coinsRow}>
              <View style={styles.coinDisc}>
                <Text style={styles.coinDiscText}>Z</Text>
              </View>
              <Text style={styles.coinsText}>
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
          ) : null}

          {/* ── UPI ────────────────────────────────────────────────────── */}
          <View style={styles.upiBlock}>
            <View style={styles.upiTitleRow}>
              <Text style={styles.blockTitle}>{line(t, 'payUpiTitle', 'UPI · Instant Pay')}</Text>
              <View style={styles.recoBadge}>
                <Text style={styles.recoText}>
                  {line(t, 'payUpiBadge', 'Recommended • Zero Fee')}
                </Text>
              </View>
            </View>

            <View style={styles.appRow}>
              {(['other', 'googlepay', 'paytm'] as UpiApp[]).map((app) => (
                <Pressable
                  key={app}
                  disabled={submitting}
                  onPress={() => choose({ method: 'razorpay', rail: 'upi_intent', app })}
                  accessibilityRole="button"
                  accessibilityLabel={UPI_APP_LABEL[app]}
                  style={({ pressed }) => [styles.appChip, pressed && styles.pressed]}
                >
                  {app === 'paytm' ? <PaytmMark size={18} /> : null}
                  {app === 'googlepay' ? <GooglePayMark size={18} /> : null}
                  {app === 'other' ? <AnyUpiMark size={18} color={INK} /> : null}
                  <Text style={styles.appChipText}>{UPI_APP_LABEL[app]}</Text>
                </Pressable>
              ))}
              <Pressable
                disabled={submitting}
                onPress={() => choose({ method: 'razorpay', rail: 'upi_intent', app: 'other' })}
                accessibilityRole="button"
                accessibilityLabel="BHIM"
                style={({ pressed }) => [styles.appChip, pressed && styles.pressed]}
              >
                <View style={styles.letterDisc}>
                  <Text style={styles.letterDiscText}>B</Text>
                </View>
                <Text style={styles.appChipText}>BHIM</Text>
              </Pressable>
            </View>

            <View style={styles.upiRule} />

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
                  vpaValid && choose({ method: 'razorpay', rail: 'upi_collect', vpa: vpa.trim() })
                }
              />
              <Pressable
                disabled={!vpaValid || submitting}
                onPress={() => choose({ method: 'razorpay', rail: 'upi_collect', vpa: vpa.trim() })}
                accessibilityRole="button"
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

          {/* ── Cash on delivery ───────────────────────────────────────── */}
          <Pressable
            disabled={submitting || !codEnabled}
            onPress={() => choose({ method: 'cod' })}
            accessibilityRole="button"
            accessibilityState={{ disabled: submitting || !codEnabled }}
            style={({ pressed }) => [
              styles.codRow,
              (!codEnabled || submitting) && styles.dim,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="cash" size={26} color={BRAND_COLORS.electricGreen} />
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

          {/* ── Everything else ────────────────────────────────────────── */}
          <Text style={styles.sectionLabel}>{line(t, 'payMoreWays', 'More ways to pay')}</Text>

          {/* Cheapest rail first (Razorpay: 2% platform fee everywhere, but UPI carries
           * zero MDR by RBI mandate and is the only one we advertise as fee-free for the
           * customer), then cards / net banking / wallets, then the 3% rails last. */}
          <View style={styles.grid}>
            <Pressable
              disabled={submitting}
              onPress={() => choose({ method: 'razorpay', rail: 'card' })}
              accessibilityRole="button"
              accessibilityLabel={line(t, 'paySheetCard', 'Cards & EMI')}
              style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
            >
              <Ionicons name="card" size={20} color={INK} />
              <Text style={styles.tileTitle}>{line(t, 'payCardEmi', 'Cards & EMI')}</Text>
              <Text style={styles.tileMeta}>
                {line(t, 'payCardsMeta', 'Visa · RuPay · Debit/Credit')}
              </Text>
            </Pressable>

            <Pressable
              disabled={submitting}
              onPress={() => choose({ method: 'razorpay', rail: 'netbanking' })}
              accessibilityRole="button"
              accessibilityLabel={line(t, 'payNetBanking', 'Net Banking')}
              style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
            >
              <Ionicons name="business" size={20} color={INK} />
              <Text style={styles.tileTitle}>{line(t, 'payNetBanking', 'Net Banking')}</Text>
              <Text style={styles.tileMeta}>
                {line(t, 'payBanksMeta', 'SBI · HDFC · All banks')}
              </Text>
            </Pressable>

            <Pressable
              disabled={submitting}
              onPress={() => setWalletOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityLabel={line(t, 'paySheetWallets', 'Wallets')}
              style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
            >
              <Ionicons name="wallet" size={20} color={INK} />
              <Text style={styles.tileTitle}>{line(t, 'paySheetWallets', 'Wallets')}</Text>
              <Text style={styles.tileMeta}>
                {line(t, 'payWalletsMeta', 'Amazon Pay · MobiKwik')}
              </Text>
            </Pressable>

            <View style={[styles.tile, styles.dim]}>
              <Ionicons name="calendar" size={20} color={INK} />
              <Text style={styles.tileTitle}>{line(t, 'payLater', 'Pay Later')}</Text>
              <Text style={styles.tileMeta}>
                {line(t, 'payLaterSoon', 'Simpl · LazyPay · coming soon')}
              </Text>
            </View>
          </View>

          {walletOpen ? (
            <View style={styles.walletList}>
              {WALLETS.map((wallet) => (
                <Pressable
                  key={wallet.id}
                  disabled={submitting}
                  onPress={() => choose({ method: 'razorpay', rail: 'wallet', wallet: wallet.id })}
                  accessibilityRole="button"
                  accessibilityLabel={wallet.label}
                  style={({ pressed }) => [styles.walletRow, pressed && styles.pressed]}
                >
                  <View style={[styles.walletDot, { backgroundColor: WALLET_TINT[wallet.id] }]} />
                  <Text style={styles.walletLabel}>{wallet.label}</Text>
                  <Ionicons name="chevron-forward" size={16} color={INK_MUTED} />
                </Pressable>
              ))}
            </View>
          ) : null}

          <Pressable
            disabled={submitting}
            onPress={() => choose({ method: 'razorpay', rail: 'qr' })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.qrLink, pressed && styles.pressed]}
          >
            <Ionicons name="qr-code" size={16} color={INK_MUTED} />
            <Text style={styles.qrLinkText}>
              {line(t, 'payQrInstead', 'Scan a QR for this amount instead')}
            </Text>
          </Pressable>
        </ScrollView>

        {/* ── The CTA and the trust line ───────────────────────────────── */}
        <View style={styles.footer}>
          <Pressable
            disabled={submitting}
            onPress={() => choose({ method: 'razorpay', rail: 'card' })}
            accessibilityRole="button"
            accessibilityLabel={`${line(t, 'payProceedCta', 'Proceed to Pay')} ${amountLabel}`}
            style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
          >
            <Text numberOfLines={1} style={styles.ctaText}>
              ∞ {line(t, 'payProceedCta', 'Proceed to Pay')} • {amountLabel}
            </Text>
            <Ionicons name="chevron-forward" size={20} color={BRAND_COLORS.goldenYellow} />
          </Pressable>
          <View style={styles.trustRow}>
            <Ionicons name="lock-closed" size={11} color={INK_MUTED} />
            <Text style={styles.trustText}>
              {line(t, 'payTrustLine', '100% Safe & Secure Payments')}
            </Text>
          </View>
          <View style={styles.trustRow}>
            <Ionicons name="infinite" size={13} color={INK_MUTED} />
            <Text style={styles.trustText}>
              {line(t, 'payVentureLine', 'A ZaffmIND Technologies Venture')}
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: SURFACE_CREAM.border,
  },
  backBtn: { width: 30, height: 30, alignItems: 'flex-start', justifyContent: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  brandText: { fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: 0.4, color: INK },
  headerTag: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 2,
    color: INK_MUTED,
  },
  scroll: { paddingHorizontal: SPACING.lg ?? 18, paddingTop: SPACING.md ?? 14, paddingBottom: 8 },

  hero: { borderRadius: RADII.xl ?? 20, backgroundColor: SURFACE_CREAM.cream, padding: 12 },
  heroBubble: {
    alignSelf: 'flex-end',
    maxWidth: '66%',
    backgroundColor: SURFACE_CREAM.surface1,
    borderRadius: RADII.md ?? 14,
    borderBottomRightRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: -6,
  },
  heroBubbleText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: INK },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  heroMascot: { width: 118, height: 150 },
  heroCard: {
    flex: 1,
    backgroundColor: SURFACE_CREAM.surface1,
    borderRadius: RADII.lg ?? 18,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginBottom: 6,
  },
  heroCardLabel: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: INK_MUTED,
  },
  heroAmount: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  safeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SURFACE_CREAM.greenChipBg,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 4,
  },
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
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.lg ?? 16,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldSoft,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  coinDisc: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: BRAND_COLORS.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinDiscText: { fontSize: 12, fontWeight: '800', color: INK },
  coinsText: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: '600', color: INK },

  upiBlock: {
    marginTop: 14,
    padding: 14,
    borderRadius: RADII.lg ?? 18,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.electricGreen,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  upiTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  blockTitle: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: INK },
  recoBadge: {
    backgroundColor: SURFACE_CREAM.greenChipBg,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  recoText: { fontSize: 11, lineHeight: 15, fontWeight: '700', color: SURFACE_CREAM.greenChipText },

  appRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  appChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    minHeight: 40,
    borderRadius: RADII.md ?? 12,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  appChipText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: INK },
  letterDisc: {
    width: 18,
    height: 18,
    borderRadius: 4,
    backgroundColor: SURFACE_CREAM.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterDiscText: { fontSize: 11, fontWeight: '800', color: INK },

  upiRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: SURFACE_CREAM.border,
    marginVertical: 12,
  },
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
    paddingHorizontal: 16,
    borderRadius: RADII.md ?? 12,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyOff: { opacity: 0.4 },
  verifyText: { fontSize: 14, fontWeight: '700', color: SURFACE_CREAM.onPrimary },
  vpaHint: { fontSize: 12, lineHeight: 16, color: INK_MUTED, marginTop: 6 },

  codRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: RADII.lg ?? 16,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  codTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: INK },
  codMeta: { fontSize: 12, lineHeight: 16, color: INK_MUTED, marginTop: 1 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: SURFACE_CREAM.borderStrong,
  },

  sectionLabel: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: INK,
    marginTop: 18,
    marginBottom: 8,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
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
  tileTitle: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: INK, marginTop: 2 },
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
  walletDot: { width: 12, height: 12, borderRadius: 6 },
  walletLabel: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: '600', color: INK },

  qrLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, minHeight: 44 },
  qrLinkText: { fontSize: 12, lineHeight: 16, color: INK_MUTED, textDecorationLine: 'underline' },

  footer: {
    paddingHorizontal: SPACING.lg ?? 18,
    paddingTop: 8,
    paddingBottom: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: SURFACE_CREAM.border,
    backgroundColor: SURFACE_CREAM.background,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    paddingHorizontal: 18,
    borderRadius: RADII.md ?? 14,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
  ctaText: { fontSize: 16, lineHeight: 21, fontWeight: '800', color: SURFACE_CREAM.surface1 },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 6,
  },
  trustText: { fontSize: 11, lineHeight: 15, color: INK_MUTED },
});
