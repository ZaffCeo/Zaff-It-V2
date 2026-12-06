import React, { useCallback, useState } from 'react';
import {
  Pressable,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { ScreenBackChip } from '@/components/Chrome';
import { useRiderHandover } from '@/features/rider/hooks/useRiderHandover';
import { useRiderTask } from '@/features/rider/hooks/useRiderTask';

export type HandoverLoadState = 'ready' | 'loading' | 'empty' | 'error';

export interface HandoverOrderContext {
  orderId: string;
  orderCode: string;
  customerLocality: string;
  paymentMode: 'UPI' | 'COD';
  codAmountPaise: number;
  baseFeePaise: number;
  distanceBonusPaise: number;
  tipPaise: number;
  shiftCodCashInHandPaise: number;
  shiftTotalEarningsPaise: number;
}

export interface RiderDeliveryOtpScreenProps {
  /** Dictionary — presentational view, no store read inside. */
  t: ReturnType<typeof getTranslation>;
  initialState?: HandoverLoadState;
  order?: HandoverOrderContext | null;
  /**
   * Returns `true` on success, or the server's rider-facing message on failure.
   * The hook already writes those messages for riders (`useRiderHandover`) —
   * replacing them with a generic "invalid OTP" line told a rider with an
   * expired session to go ask the customer for a code. That is a wrong answer
   * to a real question in the field.
   */
  onVerifyOtp?: (
    orderId: string,
    otp: string,
    codConfirmed: boolean
  ) => Promise<boolean | string> | boolean | string;
  onFinishHandover?: () => void;
  onRetryLoad?: () => Promise<void> | void;
}

function formatPaiseToINR(paise: number): string {
  const rupees = paise / 100;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(rupees);
  } catch {
    return `₹${rupees.toFixed(2)}`;
  }
}

/**
 * Presentational view — prop-driven so the OTP-entry, COD and error states are
 * reachable in tests without a backend.
 */
export const RiderDeliveryOtpView: React.FC<RiderDeliveryOtpScreenProps> = ({
  t,
  initialState = 'ready',
  order = null,
  onVerifyOtp,
  onFinishHandover,
  onRetryLoad,
}) => {
  const navigation = useNavigation<any>();
  const [loadState, setLoadState] = useState<HandoverLoadState>(initialState);
  // AUDIT H14: without a server verification callback this is a demo handover —
  // the success banner must NOT claim server-side earnings credit.
  const isDemoHandover = !onVerifyOtp;
  const [otpValue, setOtpValue] = useState('');
  const [codConfirmed, setCodConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  const handleOtpChange = useCallback((text: string) => {
    const digitsOnly = text.replace(/[^0-9]/g, '').slice(0, 4);
    setOtpValue(digitsOnly);
    setValidationError(null);
  }, []);

  const handleCompleteDelivery = useCallback(async () => {
    if (!order) return;
    if (otpValue.length !== 4) {
      setValidationError(t.rdOtpMissing);
      return;
    }
    if (order.paymentMode === 'COD' && !codConfirmed) {
      setValidationError(
        `Confirm cash collection of ${formatPaiseToINR(order.codAmountPaise)} before completing.`
      );
      return;
    }

    setSubmitting(true);
    setValidationError(null);
    try {
      if (onVerifyOtp) {
        const result = await onVerifyOtp(order.orderId, otpValue, codConfirmed);
        if (result !== true) {
          // A string is the backend's own rider-facing message; a bare `false`
          // means "rejected, no reason given", so only then use the generic line.
          setValidationError(typeof result === 'string' && result ? result : t.rdOtpInvalid);
          return;
        }
      }
      setCompleted(true);
    } catch {
      setLoadState('error');
    } finally {
      setSubmitting(false);
    }
  }, [codConfirmed, onVerifyOtp, order, otpValue, t]);

  if (loadState === 'loading') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip />
        <View style={styles.skeletonWrap}>
          <View style={styles.skeletonCard} />
          <View style={styles.skeletonCard} />
        </View>
      </SafeAreaView>
    );
  }

  if (loadState === 'error') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip />
        <View style={styles.stateContainer}>
          <Text style={styles.stateTitle}>{t.rdHandoverFailed}</Text>
          <Text style={styles.stateBody}>
            {t.rdHandoverFailedBody}
          </Text>
          <TouchableOpacity
            style={styles.ctaPrimary56}
            onPress={() => {
              setLoadState('ready');
              if (onRetryLoad) void onRetryLoad();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.ctaPrimary56Text}>{t.rdRetryHandover}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (loadState === 'empty' || !order) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip />
        <View style={styles.stateContainer}>
          <Text style={styles.stateTitle}>{t.rdNoActiveDelivery}</Text>
          <Text style={styles.stateBody}>
            Accept and pick up an order from your Tasks tab before entering a handover OTP.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const orderEarningPaise = order.baseFeePaise + order.distanceBonusPaise + order.tipPaise;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.headerCard}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel={t.rdBackToTasksA11y}
            style={styles.backChip}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={18} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <Text style={styles.eyebrow}>CUSTOMER HANDOVER</Text>
          <Text style={styles.orderCode}>Order #{order.orderCode}</Text>
          <Text style={styles.localityText}>{order.customerLocality}</Text>
        </View>

        {/* COD Cash Collection Gate or UPI Badge */}
        {order.paymentMode === 'COD' ? (
          <View style={styles.codCard}>
            <Text style={styles.codEyebrow}>CASH ON DELIVERY (COD)</Text>
            <Text style={styles.codAmount}>{formatPaiseToINR(order.codAmountPaise)}</Text>
            <TouchableOpacity
              style={[styles.codCheckBtn, codConfirmed && styles.codCheckBtnConfirmed]}
              onPress={() => {
                setCodConfirmed((prev) => !prev);
                setValidationError(null);
              }}
              disabled={completed}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: codConfirmed }}
            >
              <View style={[styles.checkboxSquare, codConfirmed && styles.checkboxSquareChecked]}>
                {codConfirmed ? <Text style={styles.checkboxTick}>✓</Text> : null}
              </View>
              <Text style={styles.codCheckLabel}>
                I have collected {formatPaiseToINR(order.codAmountPaise)} cash
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.upiBanner}>
            <Text style={styles.upiBannerText}>PREPAID VIA UPI · DO NOT COLLECT CASH</Text>
          </View>
        )}

        {/* 4-Digit OTP Verification */}
        {!completed ? (
          <View style={styles.otpCard}>
            <Text style={styles.sectionTitle}>Enter 4-Digit Customer OTP</Text>
            <Text style={styles.otpHint}>
              Ask the customer for the 4-digit PIN shown on their live tracking screen.
            </Text>

            <View style={styles.otpBoxesRow}>
              {[0, 1, 2, 3].map((idx) => (
                <View
                  key={idx}
                  style={[styles.otpDigitBox, otpValue[idx] ? styles.otpDigitBoxFilled : null]}
                >
                  <Text style={styles.otpDigitText}>{otpValue[idx] ?? '•'}</Text>
                </View>
              ))}
            </View>

            <TextInput
              style={styles.otpInput}
              value={otpValue}
              onChangeText={handleOtpChange}
              keyboardType="number-pad"
              maxLength={4}
              placeholder={t.rdOtpPlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
              accessibilityLabel="4-digit customer handover OTP"
            />

            {validationError ? <Text style={styles.errorText}>{validationError}</Text> : null}

            <TouchableOpacity
              style={styles.ctaGreen56}
              onPress={handleCompleteDelivery}
              disabled={submitting}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator color={SURFACE_DARK.onSuccess} />
              ) : (
                <Text style={styles.ctaGreen56Text}>{t.rdVerifyOtpTitle}</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.successBanner}>
            <Text style={styles.successTitle}>{t.rdDeliveryCompleted}</Text>
            <Text style={styles.successSub}>
              {isDemoHandover
                ? 'Demo handover complete. Server OTP verification and earnings credit are coming.'
                : 'Handover OTP verified. Earnings credited to your shift ledger.'}
            </Text>
          </View>
        )}

        {/* Earnings Summary */}
        <View style={styles.earningsCard}>
          <Text style={styles.sectionTitle}>{t.rdEarningsSummary}</Text>
          <View style={styles.lineRow}>
            <Text style={styles.lineLabel}>{t.rdBaseDeliveryFee}</Text>
            <Text style={styles.lineValue}>{formatPaiseToINR(order.baseFeePaise)}</Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={styles.lineLabel}>Distance / Peak Bonus</Text>
            <Text style={styles.lineValue}>{formatPaiseToINR(order.distanceBonusPaise)}</Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={styles.lineLabel}>{t.rdCustomerTip}</Text>
            <Text style={styles.lineValue}>{formatPaiseToINR(order.tipPaise)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.lineRow}>
            <Text style={styles.totalLabel}>{t.rdOrderPayout}</Text>
            <Text style={styles.totalValue}>{formatPaiseToINR(orderEarningPaise)}</Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={styles.lineLabel}>Shift Earnings (Incl. this order)</Text>
            <Text style={styles.lineValue}>
              {formatPaiseToINR(order.shiftTotalEarningsPaise + (completed ? orderEarningPaise : 0))}
            </Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={styles.lineLabel}>COD Cash in Hand</Text>
            <Text style={styles.codCashValue}>
              {formatPaiseToINR(
                order.shiftCodCashInHandPaise +
                  (completed && order.paymentMode === 'COD' ? order.codAmountPaise : 0)
              )}
            </Text>
          </View>
        </View>

        {completed && (
          <TouchableOpacity
            style={styles.ctaPrimary56}
            onPress={onFinishHandover}
            accessibilityRole="button"
          >
            <Text style={styles.ctaPrimary56Text}>{t.rdBackToRadar}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: SURFACE_DARK.background },
  container: { padding: SPACING.screenPadding, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  backChip: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(18,20,22,0.10)', marginRight: 8 },
  headerCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.xs,
  },
  eyebrow: { ...TYPOGRAPHY.captionMin, color: BRAND_COLORS.goldenYellow },
  orderCode: {
    ...TYPOGRAPHY.headlineLg,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  localityText: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  codCard: {
    backgroundColor: STATUS_COLORS.warningBgDark,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: STATUS_COLORS.warningBright,
    gap: SPACING.md,
  },
  codEyebrow: { ...TYPOGRAPHY.labelMd, color: STATUS_COLORS.warningBright },
  codAmount: {
    ...TYPOGRAPHY.displayLg,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  codCheckBtn: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    gap: SPACING.md,
  },
  codCheckBtnConfirmed: {
    borderColor: BRAND_COLORS.electricGreen,
    backgroundColor: STATUS_COLORS.successBgDark,
  },
  checkboxSquare: {
    width: 24,
    height: 24,
    borderRadius: RADII.xs,
    borderWidth: 2,
    borderColor: SURFACE_DARK.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSquareChecked: {
    backgroundColor: BRAND_COLORS.electricGreen,
    borderColor: BRAND_COLORS.electricGreen,
  },
  checkboxTick: { ...TYPOGRAPHY.labelMd, color: BRAND_COLORS.pureWhite },
  codCheckLabel: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary, flex: 1 },
  upiBanner: {
    backgroundColor: STATUS_COLORS.successBgDark,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
  },
  upiBannerText: { ...TYPOGRAPHY.labelMd, color: BRAND_COLORS.electricGreenLight },
  otpCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  sectionTitle: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  otpHint: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  otpBoxesRow: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.md },
  otpDigitBox: {
    flex: 1,
    height: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigitBoxFilled: { borderColor: BRAND_COLORS.goldenYellow },
  otpDigitText: {
    ...TYPOGRAPHY.headlineLg,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  otpInput: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    paddingHorizontal: SPACING.md,
    color: SURFACE_DARK.textPrimary,
    ...TYPOGRAPHY.titleMd,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  errorText: { ...TYPOGRAPHY.bodySm, color: STATUS_COLORS.errorBright },
  ctaGreen56: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  ctaGreen56Text: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onSuccess },
  ctaPrimary56: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  ctaPrimary56Text: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
  successBanner: {
    backgroundColor: STATUS_COLORS.successBgDark,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: BRAND_COLORS.electricGreen,
    gap: SPACING.xs,
  },
  successTitle: { ...TYPOGRAPHY.headlineMd, color: BRAND_COLORS.electricGreenLight },
  successSub: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary },
  earningsCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.sm,
  },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lineLabel: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  lineValue: {
    ...TYPOGRAPHY.bodyMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  divider: { height: 1, backgroundColor: SURFACE_DARK.border, marginVertical: SPACING.xs },
  totalLabel: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  totalValue: {
    ...TYPOGRAPHY.titleMd,
    color: BRAND_COLORS.goldenYellow,
    fontVariant: ['tabular-nums'],
  },
  codCashValue: {
    ...TYPOGRAPHY.labelLg,
    color: STATUS_COLORS.warningBright,
    fontVariant: ['tabular-nums'],
  },
  stateContainer: {
    flex: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
  },
  stateTitle: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary, textAlign: 'center' },
  stateBody: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary, textAlign: 'center' },
  skeletonWrap: { padding: SPACING.screenPadding, gap: SPACING.md },
  skeletonCard: { height: 160, borderRadius: RADII.lg, backgroundColor: SURFACE_DARK.surface2 },
});

/**
 * The screen the navigator mounts.
 *
 * `RiderDeliveryOtpView` renders the handover for whatever order it is handed.
 * Nothing handed it one, so it used `DEFAULT_ORDER` — order MKR-1042, ₹342 COD,
 * "Jain Nagar, Ward 14" — and accepted ANY four digits as a completed handover,
 * because `onVerifyOtp` was undefined and the view treats that as success.
 *
 * The server was never the problem: `order-lifecycle` verifies the OTP against
 * `delivery_handover_otps` (deny-all RLS), counts failed attempts and locks the
 * task. This wrapper is the call that was missing.
 */
export const RiderDeliveryOtpScreen: React.FC<{ onFinishHandover?: () => void }> = ({
  onFinishHandover,
}) => {
  const task = useRiderTask();
  const t = getTranslation(useAppStore((st) => st.language));
  const handover = useRiderHandover();

  const assignment = task.assignment;
  const context: HandoverOrderContext | null =
    assignment === null
      ? null
      : {
          orderId: assignment.orderId,
          orderCode: assignment.orderCode,
          customerLocality: assignment.customerLocality,
          paymentMode: assignment.paymentMode,
          codAmountPaise: assignment.codAmountPaise,
          // The payout is split for display only; the server records the real
          // amount with the payout ledger. Showing a made-up split would be the
          // same lie this screen is being fixed for.
          baseFeePaise: assignment.payoutPaise,
          distanceBonusPaise: 0,
          tipPaise: 0,
          shiftCodCashInHandPaise: assignment.codAmountPaise,
          shiftTotalEarningsPaise: assignment.payoutPaise,
        };

  return (
    <RiderDeliveryOtpView
      t={t}
      initialState={
        task.loading ? 'loading' : task.error !== null ? 'error' : assignment === null ? 'empty' : 'ready'
      }
      order={context}
      onVerifyOtp={async (orderId, otp, codConfirmed) => {
        const result = await handover.verify(orderId, otp, codConfirmed, assignment?.codAmountPaise ?? 0);
        // Pass the server's own message through: `ok` first, then the reason.
        return result.ok ? true : (result.message ?? false);
      }}
      onFinishHandover={onFinishHandover}
      onRetryLoad={async () => {
        await task.reload();
      }}
    />
  );
};

export default RiderDeliveryOtpScreen;
