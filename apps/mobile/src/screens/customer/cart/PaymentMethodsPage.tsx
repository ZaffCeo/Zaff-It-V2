/**
 * The payment page that follows a completed slide.
 *
 * ── WHAT IT IS ─────────────────────────────────────────────────────────────
 * The slide is consent to pay, not a payment. Once the plate is released this
 * page asks *how*: an app tile (Paytm / Google Pay / any other UPI app), the
 * customer's own UPI ID, a card, a QR for the exact amount, or cash on delivery.
 *
 * ── WHAT IT DOES NOT DO ────────────────────────────────────────────────────
 * It collects a choice and hands it back as a `PaymentChoice`. It never talks to
 * a gateway, never says "paid", and never touches card data — Razorpay's own
 * checkout owns card entry, which is also what keeps us out of PCI scope. The
 * screen decides what a choice means; this file stays a pure view.
 *
 * ── COPY ───────────────────────────────────────────────────────────────────
 * Labels come from the `t` catalogue when a key exists and fall back to the
 * English string otherwise, so the sheet can ship before the four-language pass
 * without inventing keys that no translator owns yet.
 */
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TextInput } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RADII, SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';

/* Ink comes from the cream surface ramp, not from a hex, so the sheet follows the theme
 * the way the rest of checkout does. */
const INK = SURFACE_CREAM.textPrimary;
const INK_MUTED = SURFACE_CREAM.textMuted;
import { getTranslation } from '@/i18n';
import { AnyUpiMark, GooglePayMark, PaytmMark, UPI_APP_LABEL, type UpiApp } from './upiAppMarks';
import { isValidVpa } from './vpa';
import { WALLET_TINT, type WalletId } from './upiMarksTheme';

type T = ReturnType<typeof getTranslation>;

/**
 * Wallets we offer, in the order Razorpay lists them for us.
 *
 * This list is a *claim about our Razorpay account*: a wallet that is not enabled on the
 * account will fail at the gateway even though it appears here. Trim this array in one
 * place — never branch on a wallet name anywhere else in the app.
 */
export type { WalletId };

export const WALLETS: ReadonlyArray<{ id: WalletId; label: string }> = [
  { id: 'amazonpay', label: 'Amazon Pay' },
  { id: 'mobikwik', label: 'MobiKwik' },
  { id: 'freecharge', label: 'Freecharge' },
  { id: 'airtelmoney', label: 'Airtel Money' },
];

export type PaymentChoice =
  | { method: 'cod' }
  | { method: 'razorpay'; rail: 'upi_intent'; app: UpiApp }
  | { method: 'razorpay'; rail: 'upi_collect'; vpa: string }
  | { method: 'razorpay'; rail: 'wallet'; wallet: WalletId }
  | { method: 'razorpay'; rail: 'card' }
  | { method: 'razorpay'; rail: 'qr' };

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
  onClose,
  onChoose,
}: Props) {
  const [vpaOpen, setVpaOpen] = useState(false);
  const [vpa, setVpa] = useState('');
  const vpaValid = useMemo(() => isValidVpa(vpa), [vpa]);

  const close = () => {
    if (submitting) return;
    setVpaOpen(false);
    onClose();
  };

  const choose = (choice: PaymentChoice) => {
    if (submitting) return;
    onChoose(choice);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        {/* A page has a back, not a close. The customer got here by finishing the slide,
         * so leaving has to put them on the basket with their choice untouched. */}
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
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{line(t, 'paySheetTitle', 'Choose payment method')}</Text>
            <Text style={styles.amount}>{amountLabel}</Text>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: SPACING.lg ?? 18 }}
        >
          <Text style={styles.sectionLabel}>
            {line(t, 'paySheetUpiApps', 'Pay with a UPI app')}
          </Text>
          <View style={styles.appRow}>
            {(['paytm', 'googlepay', 'other'] as UpiApp[]).map((app) => (
              <Pressable
                key={app}
                disabled={submitting}
                onPress={() => choose({ method: 'razorpay', rail: 'upi_intent', app })}
                accessibilityRole="button"
                accessibilityLabel={`${UPI_APP_LABEL[app]} — ${amountLabel}`}
                style={({ pressed }) => [styles.appTile, pressed && styles.pressed]}
              >
                <View style={styles.appMark}>
                  {app === 'paytm' ? <PaytmMark size={26} /> : null}
                  {app === 'googlepay' ? <GooglePayMark size={26} /> : null}
                  {app === 'other' ? <AnyUpiMark size={26} color={INK} /> : null}
                </View>
                <Text style={styles.appLabel} numberOfLines={2}>
                  {UPI_APP_LABEL[app]}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>
            {line(
              t,
              'paySheetUpiHint',
              'Your app opens, you enter the UPI PIN there, and we confirm the payment with the bank.',
            )}
          </Text>

          <View style={styles.rule} />

          <Text style={styles.sectionLabel}>{line(t, 'paySheetWallets', 'Wallets')}</Text>
          <View style={styles.appRow}>
            {WALLETS.map((wallet) => (
              <Pressable
                key={wallet.id}
                disabled={submitting}
                onPress={() => choose({ method: 'razorpay', rail: 'wallet', wallet: wallet.id })}
                accessibilityRole="button"
                accessibilityLabel={`${wallet.label} wallet — ${amountLabel}`}
                style={({ pressed }) => [styles.walletTile, pressed && styles.pressed]}
              >
                <View style={[styles.walletDot, { backgroundColor: WALLET_TINT[wallet.id] }]} />
                <Text style={styles.walletLabel} numberOfLines={1}>
                  {wallet.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>
            {line(
              t,
              'paySheetWalletHint',
              'You sign in to the wallet and pay from its balance. Wallets must be switched on for your account.',
            )}
          </Text>

          <View style={styles.rule} />

          {!vpaOpen ? (
            <Pressable
              disabled={submitting}
              onPress={() => setVpaOpen(true)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Ionicons name="at-outline" size={19} color={INK} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {line(t, 'paySheetOwnUpi', 'Pay with your own UPI ID')}
                </Text>
                <Text style={styles.rowMeta}>
                  {line(t, 'paySheetOwnUpiMeta', 'We send a collect request to your VPA')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={INK_MUTED} />
            </Pressable>
          ) : (
            <View style={styles.vpaBox}>
              <Text style={styles.rowTitle}>
                {line(t, 'paySheetOwnUpi', 'Pay with your own UPI ID')}
              </Text>
              <TextInput
                value={vpa}
                onChangeText={setVpa}
                placeholder="yourname@bank"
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
              <Text style={styles.hint}>
                {vpaValid
                  ? line(
                      t,
                      'paySheetVpaOk',
                      'A collect request will appear in your UPI app — approve it there.',
                    )
                  : line(t, 'paySheetVpaBad', 'Type the full ID, like name@okhdfcbank.')}
              </Text>
              <Pressable
                disabled={!vpaValid || submitting}
                onPress={() => choose({ method: 'razorpay', rail: 'upi_collect', vpa: vpa.trim() })}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.primary,
                  (!vpaValid || submitting) && styles.primaryOff,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryText}>
                  {line(t, 'paySheetSendRequest', 'Send request')}
                </Text>
              </Pressable>
            </View>
          )}

          <Pressable
            disabled={submitting}
            onPress={() => choose({ method: 'razorpay', rail: 'card' })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Ionicons name="card-outline" size={19} color={INK} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{line(t, 'paySheetCard', 'Card')}</Text>
              <Text style={styles.rowMeta}>
                {line(t, 'paySheetCardMeta', 'Credit or debit — entered inside the bank checkout')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={INK_MUTED} />
          </Pressable>

          <Pressable
            disabled={submitting}
            onPress={() => choose({ method: 'razorpay', rail: 'qr' })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Ionicons name="qr-code-outline" size={19} color={INK} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>
                {line(t, 'paySheetQr', 'QR code for this amount')}
              </Text>
              <Text style={styles.rowMeta}>
                {line(
                  t,
                  'paySheetQrMeta',
                  'Scan from any UPI app, then scan-to-pay confirms itself',
                )}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={INK_MUTED} />
          </Pressable>

          <Pressable
            disabled={submitting || !codEnabled}
            onPress={() => choose({ method: 'cod' })}
            accessibilityRole="button"
            accessibilityState={{ disabled: submitting || !codEnabled }}
            style={({ pressed }) => [
              styles.row,
              (!codEnabled || submitting) && styles.rowOff,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="cash-outline" size={19} color={INK} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{line(t, 'paySheetCod', 'Cash on delivery')}</Text>
              <Text style={styles.rowMeta}>
                {codEnabled
                  ? line(t, 'paySheetCodMeta', 'Pay the rider when the order arrives')
                  : (codBlockedReason ?? line(t, 'paySheetCodOff', 'Not available for this order'))}
              </Text>
            </View>
            {codEnabled ? (
              <Ionicons name="chevron-forward" size={17} color={INK_MUTED} />
            ) : (
              <Ionicons name="lock-closed-outline" size={15} color={INK_MUTED} />
            )}
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: SURFACE_CREAM.background, paddingHorizontal: SPACING.lg ?? 18 },
  backBtn: { width: 34, height: 34, alignItems: 'flex-start', justifyContent: 'center' },
  walletTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    borderRadius: RADII.md ?? 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  walletDot: { width: 12, height: 12, borderRadius: 6 },
  walletLabel: { flex: 1, fontSize: 13, lineHeight: 17, fontWeight: '600', color: INK },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: SPACING.md ?? 14 },
  title: { fontSize: 19, lineHeight: 25, fontWeight: '700', color: SURFACE_CREAM.textPrimary },
  amount: {
    fontSize: 14,
    lineHeight: 20,
    color: SURFACE_CREAM.textMuted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  sectionLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: SURFACE_CREAM.textMuted,
    textTransform: 'uppercase',
    marginBottom: SPACING.sm ?? 8,
  },
  appRow: { flexDirection: 'row', gap: 10 },
  appTile: {
    flex: 1,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    borderRadius: RADII.md ?? 16,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 6,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  appMark: { height: 30, justifyContent: 'center' },
  appLabel: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    color: SURFACE_CREAM.textPrimary,
    textAlign: 'center',
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: SURFACE_CREAM.textMuted,
    marginTop: SPACING.sm ?? 8,
  },
  rule: { height: 1, backgroundColor: SURFACE_CREAM.border, marginVertical: SPACING.md ?? 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: RADII.md ?? 14,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    marginBottom: 10,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  rowOff: { opacity: 0.55 },
  rowTitle: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: SURFACE_CREAM.textPrimary },
  rowMeta: { fontSize: 12, lineHeight: 16, color: SURFACE_CREAM.textMuted, marginTop: 1 },
  pressed: { opacity: 0.72 },
  vpaBox: {
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    borderRadius: RADII.md ?? 14,
    padding: 12,
    marginBottom: 10,
  },
  vpaInput: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.borderStrong,
    borderRadius: RADII.sm ?? 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: SURFACE_CREAM.textPrimary,
  },
  primary: {
    marginTop: 10,
    backgroundColor: INK,
    borderRadius: RADII.md ?? 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryOff: { opacity: 0.4 },
  primaryText: { color: SURFACE_CREAM.surface1, fontSize: 15, fontWeight: '700' },
});
