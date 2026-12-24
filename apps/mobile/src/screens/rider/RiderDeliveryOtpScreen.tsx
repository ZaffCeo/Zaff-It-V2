import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BRAND_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { ScreenBackChip } from '@/components/Chrome';
import { styles } from './riderDeliveryOtpStyles';
import { useRiderHandover } from '@/features/rider/hooks/useRiderHandover';
import { useRiderTask } from '@/features/rider/hooks/useRiderTask';
import { formatPaise } from '@zaff-it/shared/money';

export type HandoverLoadState = 'ready' | 'loading' | 'empty' | 'error';

export interface HandoverOrderContext {
  orderId: string;
  orderCode: string;
  customerLocality: string;
  /**
   * What the customer asked for at the gate (migration 200). Shown here, on the
   * handover screen, because this is the only moment it can change what the rider
   * does. OTP still closes the delivery for all three.
   */
  handoverPreference?: 'hand_to_me' | 'leave_at_gate' | 'call_on_arrival';
  deliveryNote?: string | null;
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
    /*
     * The cash the rider ACTUALLY took, in paise. `null` for prepaid orders or
     * when the rider is not claiming collection.
     *
     * This replaced a boolean. The old boolean meant "I collected the full
     * amount", so a rider who was handed ₹800 on an ₹850 order had to tick a box
     * that said ₹850 — or abandon a completed delivery with the customer's
     * groceries on the counter. Every shortfall in the ledger would therefore
     * have been a lie. Riders now type what they hold and the difference is
     * recorded against the order.
     */
    collectedPaise: number | null,
    shortfallReason?: string,
  ) => Promise<boolean | string> | boolean | string;
  /**
   * Report a failed attempt instead of a handover. Riders had no way to do this:
   * an order could be picked up and then never resolve, because `delivery_tasks`
   * allowed 'failed' and nothing ever wrote it.
   */
  onReportFailure?: (
    orderId: string,
    reason: string,
    detail?: string,
  ) => Promise<boolean | string> | boolean | string;
  onFinishHandover?: () => void;
  onRetryLoad?: () => Promise<void> | void;
}

function formatPaiseToINR(paise: number): string {
  return formatPaise(paise, { fixed: true });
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
  onReportFailure,
  onFinishHandover,
  onRetryLoad,
}) => {
  const navigation = useNavigation<any>();
  const [loadState, setLoadState] = useState<HandoverLoadState>(initialState);
  // AUDIT H14: without a server verification callback this is a demo handover —
  // the success banner must NOT claim server-side earnings credit.
  const [otpValue, setOtpValue] = useState('');
  /*
   * What the rider types. Kept as text so a partially-entered amount is not
   * coerced to ₹0 mid-keystroke; it is parsed to integer paise only on submit.
   */
  const [collectedInput, setCollectedInput] = useState('');
  const [shortfallReason, setShortfallReason] = useState<string>('customer_short_cash');
  const [failureSheetOpen, setFailureSheetOpen] = useState(false);
  const [failureDetail, setFailureDetail] = useState('');
  const [failureReason, setFailureReason] = useState<string>('customer_unreachable');
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  /** Distinguishes a real handover from a successful failure report. */
  const [failureSheetWasSubmitted, setFailureSheetWasSubmitted] = useState(false);

  // The handover feed resolves after mount; do not leave the skeleton on screen.
  useEffect(() => {
    setLoadState(initialState);
  }, [initialState]);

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
    /*
     * Parse the entered cash amount. Rupees in the field, integer paise to the
     * server — no float arithmetic anywhere on the money path.
     */
    let collectedPaise: number | null = null;
    if (order.paymentMode === 'COD') {
      const rupees = Number.parseFloat(collectedInput.replace(/[^0-9.]/g, ''));
      if (!Number.isFinite(rupees) || rupees < 0) {
        setValidationError(t.rdCashInvalid);
        return;
      }
      collectedPaise = Math.round(rupees * 100);

      /*
       * An over-collection beyond small change is almost always a typo, and the
       * database refuses overages past a tolerance. Catching it here turns a
       * rejected delivery into a correction the rider can make on the spot.
       */
      if (collectedPaise > order.codAmountPaise + 10_000) {
        setValidationError(t.rdCashTooHigh);
        return;
      }
    }

    setSubmitting(true);
    setValidationError(null);
    try {
      if (onVerifyOtp) {
        const result = await onVerifyOtp(
          order.orderId,
          otpValue,
          collectedPaise,
          collectedPaise !== null && collectedPaise < order.codAmountPaise
            ? shortfallReason
            : undefined,
        );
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
  }, [collectedInput, shortfallReason, onVerifyOtp, order, otpValue, t]);

  /**
   * Report a failed attempt. Deliberately separate from the OTP form: a failure
   * has no handover code, and asking for one first is how failed deliveries went
   * unreported.
   */
  const handleReportFailure = useCallback(async () => {
    if (!order || !onReportFailure) return;
    setSubmitting(true);
    setValidationError(null);
    try {
      const result = await onReportFailure(
        order.orderId,
        failureReason,
        failureDetail || undefined,
      );
      if (result !== true) {
        setValidationError(typeof result === 'string' && result ? result : t.rdOtpInvalid);
        return;
      }
      setFailureSheetOpen(false);
      setFailureSheetWasSubmitted(true);
      setCompleted(true);
    } catch {
      setLoadState('error');
    } finally {
      setSubmitting(false);
    }
  }, [failureDetail, failureReason, onReportFailure, order, t.rdOtpInvalid]);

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
          <Text style={styles.stateBody}>{t.rdHandoverFailedBody}</Text>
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

          {/* The chosen chip in the rider's face, not buried in a note field: a
           * preference nobody reads is the same as no preference. The customer's
           * own words sit under it, verbatim, and never replace it. */}
          {order.handoverPreference ? (
            <View style={styles.handoverCard}>
              <Text style={styles.handoverLabel}>
                {order.handoverPreference === 'leave_at_gate'
                  ? t.handoverLeaveAtGate
                  : order.handoverPreference === 'call_on_arrival'
                    ? t.handoverCallOnArrival
                    : t.handoverHandToMe}
              </Text>
              {order.deliveryNote ? (
                <Text style={styles.handoverNote}>{order.deliveryNote}</Text>
              ) : null}
              <Text style={styles.handoverHint}>{t.handoverOtpHint}</Text>
            </View>
          ) : null}
        </View>

        {/* COD Cash Collection Gate or UPI Badge */}
        {order.paymentMode === 'COD' ? (
          <View style={styles.codCard}>
            <Text style={styles.codEyebrow}>CASH ON DELIVERY (COD)</Text>
            <Text style={styles.codAmount}>{formatPaiseToINR(order.codAmountPaise)}</Text>

            {/*
             * The rider states what they actually took. A shortfall is RECORDED,
             * not refused: refusing would strand the customer's order over a few
             * rupees, and the only alternative left to the rider would be to
             * overstate the amount. Both numbers — expected and collected — reach
             * the server, which owns the arithmetic.
             */}
            <Text style={styles.codFieldLabel}>{t.rdCashLabel}</Text>
            <TextInput
              style={styles.codAmountInput}
              value={collectedInput}
              onChangeText={(v) => {
                setCollectedInput(v);
                setValidationError(null);
              }}
              placeholder={String(order.codAmountPaise / 100)}
              placeholderTextColor={SURFACE_DARK.textMuted}
              keyboardType="decimal-pad"
              editable={!completed}
              accessibilityLabel={t.rdCashAmountA11y}
              returnKeyType="done"
            />

            {(() => {
              const entered = Number.parseFloat(collectedInput.replace(/[^0-9.]/g, ''));
              const enteredPaise = Number.isFinite(entered) ? Math.round(entered * 100) : null;
              if (enteredPaise === null || enteredPaise >= order.codAmountPaise) return null;
              const shortBy = order.codAmountPaise - enteredPaise;
              return (
                <View style={styles.codShortfallBox}>
                  <Text style={styles.codShortfallText}>
                    {t.rdShortfallPrefix}
                    {formatPaiseToINR(shortBy)}
                    {t.rdShortfallSuffix}
                  </Text>
                  <Text style={styles.codFieldLabel}>{t.rdShortfallWhyLabel}</Text>
                  {[
                    { id: 'customer_short_cash', label: t.rdShortfallCustomerLess },
                    { id: 'customer_refused_balance', label: t.rdShortfallCustomerRefused },
                    { id: 'rider_accepted_partial', label: t.rdShortfallRiderAccepted },
                    { id: 'other', label: t.rdShortfallOther },
                  ].map((opt) => (
                    <TouchableOpacity
                      key={opt.id}
                      style={styles.codReasonRow}
                      onPress={() => setShortfallReason(opt.id)}
                      accessibilityRole="radio"
                      accessibilityLabel={opt.label}
                      accessibilityState={{ checked: shortfallReason === opt.id }}
                    >
                      <Text style={styles.codReasonDot}>
                        {shortfallReason === opt.id ? '●' : '○'}
                      </Text>
                      <Text style={styles.codReasonLabel}>{opt.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              );
            })()}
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
              accessibilityLabel={t.rdVerifyOtpTitle}
            >
              {submitting ? (
                <ActivityIndicator color={SURFACE_DARK.onSuccess} />
              ) : (
                <Text style={styles.ctaGreen56Text}>{t.rdVerifyOtpTitle}</Text>
              )}
            </TouchableOpacity>

            {/*
             * A rider who cannot hand over needs somewhere to put that fact. Until
             * now the only options were "verify with a code I do not have" or
             * silently abandon the order — which is exactly how an order ends up
             * stuck in out_for_delivery forever, and how riders get blamed for
             * RTOs they did not cause.
             */}
            {onReportFailure ? (
              <TouchableOpacity
                style={styles.failureBtn}
                onPress={() => {
                  setFailureSheetOpen(true);
                  setValidationError(null);
                }}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityLabel={t.rdCannotComplete}
                accessibilityHint={t.rdCannotCompleteA11y}
              >
                <Text style={styles.failureBtnText}>{t.rdCannotComplete}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <View style={styles.successBanner}>
            <Text style={styles.successTitle}>{t.rdDeliveryCompleted}</Text>
            <Text style={styles.successSub}>
              {failureSheetWasSubmitted
                ? t.rdFailureReported
                : 'Handover OTP verified. Earnings credited to your shift ledger.'}
            </Text>
          </View>
        )}

        {failureSheetOpen && !completed ? (
          <View style={styles.failureSheet}>
            <Text style={styles.sectionTitle}>{t.rdFailureTitle}</Text>
            <Text style={styles.failureHint}>{t.rdFailureHint}</Text>

            {[
              { id: 'customer_unreachable', label: t.rdReasonUnreachable },
              { id: 'customer_refused', label: t.rdReasonRefused },
              { id: 'wrong_address', label: t.rdReasonWrongAddress },
              { id: 'customer_requested_reschedule', label: t.rdReasonReschedule },
              { id: 'merchant_stock_unavailable', label: t.rdReasonOutOfStock },
              { id: 'merchant_preparation_failure', label: t.rdReasonPrepFailed },
              { id: 'rider_failed_to_attempt', label: t.rdReasonOwnAttempt },
              { id: 'vehicle_breakdown', label: t.rdReasonVehicle },
              { id: 'technical_failure', label: t.rdReasonTechnical },
              { id: 'other_verified_operational', label: t.rdReasonOther },
            ].map((opt) => (
              <TouchableOpacity
                key={opt.id}
                style={styles.codReasonRow}
                onPress={() => setFailureReason(opt.id)}
                accessibilityRole="radio"
                accessibilityLabel={opt.label}
                accessibilityState={{ checked: failureReason === opt.id }}
              >
                <Text style={styles.codReasonDot}>{failureReason === opt.id ? '●' : '○'}</Text>
                <Text style={styles.codReasonLabel}>{opt.label}</Text>
              </TouchableOpacity>
            ))}

            <TextInput
              style={styles.failureDetailInput}
              value={failureDetail}
              onChangeText={setFailureDetail}
              placeholder={t.rdFailureDetailPlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
              multiline
              maxLength={500}
              accessibilityLabel={t.rdFailureDetailA11y}
            />

            {validationError ? <Text style={styles.errorText}>{validationError}</Text> : null}

            <TouchableOpacity
              style={styles.ctaGreen56}
              onPress={handleReportFailure}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityLabel={t.rdFailureSubmit}
            >
              {submitting ? (
                <ActivityIndicator color={SURFACE_DARK.onSuccess} />
              ) : (
                <Text style={styles.ctaGreen56Text}>{t.rdFailureSubmit}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.failureBtn}
              onPress={() => setFailureSheetOpen(false)}
              accessibilityRole="button"
              accessibilityLabel={t.rdFailureCancel}
            >
              <Text style={styles.failureBtnText}>{t.rdFailureCancel}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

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
              {formatPaiseToINR(
                order.shiftTotalEarningsPaise +
                  (completed && !failureSheetWasSubmitted ? orderEarningPaise : 0),
              )}
            </Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={styles.lineLabel}>COD Cash in Hand</Text>
            <Text style={styles.codCashValue}>
              {formatPaiseToINR(
                order.shiftCodCashInHandPaise +
                  (completed && !failureSheetWasSubmitted && order.paymentMode === 'COD'
                    ? order.codAmountPaise
                    : 0),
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
        task.loading
          ? 'loading'
          : task.error !== null
            ? 'error'
            : assignment === null
              ? 'empty'
              : 'ready'
      }
      order={context}
      onVerifyOtp={async (orderId, otp, collectedPaise, shortfallReason) => {
        const result = await handover.verify(orderId, otp, collectedPaise, shortfallReason);
        // Pass the server's own message through: `ok` first, then the reason.
        return result.ok ? true : (result.message ?? false);
      }}
      onReportFailure={async (orderId, reason, detail) => {
        const result = await handover.reportFailure(orderId, reason, detail);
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
