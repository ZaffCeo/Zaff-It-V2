/**
 * Payment method selector on checkout.
 *
 * ── WHY THIS IS ITS OWN FILE ───────────────────────────────────────────────
 * It was ~90 lines of options array, per-option copy, badge logic and radio
 * styling inline in a 1197-line screen. The options are *data describing a
 * promise* (Razorpay carries a PIN-free UPI-Lite claim under ₹1,000), so a reader
 * editing that claim should not be scrolling past a cart list and a coupon field
 * to find it.
 *
 * ── THE BADGE IS A REAL RULE, NOT DECORATION ──────────────────────────────
 * The UPI-Lite claim ("PIN-free ≤ ₹1,000") is only true below the RBI threshold.
 * Above it the copy silently changes to "UPI · Fastest checkout" — a promise we
 * can keep. Do not make the threshold a magic string in the JSX; it lives here as
 * UPI_LITE_LIMIT_PAISE so it can be tested and changed once.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { styles } from './styles';
import { getTranslation } from '@/i18n';

type ProcT = ReturnType<typeof getTranslation>;

export type PaymentMethod = 'razorpay' | 'cod';

/**
 * RBI's UPI-Lite PIN-free ceiling: ₹1,000.
 *
 * Paise, so it compares cleanly against the server-validated totals — this screen
 * never does arithmetic on rupees.
 */
export const UPI_LITE_LIMIT_PAISE = 100_000;

/**
 * What the server says about Cash on Delivery for this customer, from the
 * `my_cod_status()` RPC.
 *
 * ── WHY THE CLIENT DOES NOT DECIDE THIS ─────────────────────────────────────────
 * COD availability depends on risk band, active-order count and admin
 * restrictions — all of which live in the database and change while the app is
 * open. Before this, COD was always offered and refused at `create_checkout_order`,
 * so a restricted customer filled in a whole checkout before being told no.
 *
 * `reason` is deliberately a friendly sentence written by the database, not a score
 * or a signal list: the brief forbids exposing detection internals, and a cashier
 * does not need them either.
 */
export interface CodAvailability {
  available: boolean;
  reason?: string | null;
  activeOrders?: number;
  maxOrders?: number;
  /** From `shield_config.cod_high_value_paise`; never hard-coded in the app. */
  highValueThresholdPaise?: number;
}

export interface PaymentSelectorProps {
  selected: PaymentMethod;
  onSelect: (method: PaymentMethod) => void;
  /** Subtotal minus discount, from the server-validated summary. */
  payablePaise: number;
  t: ProcT;
  /**
   * Server verdict on COD. Defaults to available so an older caller, or a failed
   * status fetch, does not silently remove a payment method — the order RPC still
   * refuses at the final gate.
   */
  codAvailability?: CodAvailability;
  /** True when the order is high-value and COD needs an extra confirmation. */
  codNeedsConfirmation?: boolean;
  /**
   * Opens the appeal flow. Shown only when COD is blocked, because that is the
   * only moment the customer needs it — an always-visible "appeal" button would
   * invite people to contest a restriction they have not hit.
   */
  onAppealCod?: () => void;
}

export const PaymentSelector: React.FC<PaymentSelectorProps> = ({
  selected,
  onSelect,
  /* `payablePaise` stays in the props: the caller still passes it, and the next payment
     feature that needs the amount should not have to thread it back through two files.
     Prefixed rather than dropped so the intent is visible where it is unused. */
  payablePaise: _payablePaise,
  t,
  codAvailability,
  codNeedsConfirmation = false,
  onAppealCod,
}) => {
  const surface = SURFACE_CREAM;

  const codAvailable = codAvailability?.available ?? true;

  const options = [
    {
      id: 'razorpay' as PaymentMethod,
      title: t.razorpayTitle,
      subtitle: t.razorpaySubtitle,
      icon: 'card-outline' as const,
      /*
       * No UPI Lite badge.
       *
       * It said "UPI Lite · PIN-free ≤ ₹1,000" under the limit, and there is no UPI Lite
       * flow behind it — Razorpay's standard checkout still asks for the UPI PIN. A badge
       * that promises PIN-free is a promise the customer discovers is false at the exact
       * moment they are paying, which is the worst place in the app to be wrong. The
       * subtitle already says what this is ("Any UPI app, or a debit/credit card").
       */
      badge: 'UPI · Cards',
      disabled: false,
    },
    {
      id: 'cod' as PaymentMethod,
      title: t.codTitle,
      /*
       * The subtitle carries the server's explanation when COD is blocked, and a
       * confirmation hint when the order is high-value. Both come from the server;
       * neither is computed here.
       */
      subtitle: codAvailable
        ? codNeedsConfirmation
          ? `${t.codSubtitle}${t.ccaConfirmationHint}`
          : t.codSubtitle
        : (codAvailability?.reason ?? t.ccaUnavailable),
      icon: 'cash-outline' as const,
      badge: null,
      disabled: !codAvailable,
    },
  ] as const;

  return (
    <View
      style={[
        styles.sectionCard,
        { backgroundColor: surface.surface1, borderColor: surface.border },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
        {t.paymentMethodTitle}
      </Text>

      {options.map((option) => {
        const isSelected = selected === option.id;
        const isDisabled = option.disabled;
        return (
          <Pressable
            key={option.id}
            onPress={() => {
              /*
               * A disabled option stays visible and explains itself. Hiding COD
               * would make a restricted customer think the app is broken; the
               * subtitle carries the server's own wording.
               */
              if (isDisabled) return;
              onSelect(option.id);
            }}
            disabled={isDisabled}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, disabled: isDisabled }}
            accessibilityLabel={option.title}
            accessibilityHint={isDisabled ? option.subtitle : undefined}
            style={[
              styles.paymentOption,
              isDisabled ? styles.paymentOptionDisabled : null,
              {
                backgroundColor: isSelected ? BRAND_COLORS.goldenYellowGlow : surface.surface2,
                borderColor: isSelected ? BRAND_COLORS.goldenYellow : surface.border,
              },
            ]}
          >
            <Ionicons name={option.icon} size={22} color={surface.textPrimary} />
            <View style={styles.paymentTextWrap}>
              <Text style={[styles.paymentTitle, { color: surface.textPrimary }]}>
                {option.title}
              </Text>
              <Text style={[styles.paymentSub, { color: surface.textMuted }]}>
                {option.subtitle}
              </Text>
              {option.badge ? (
                <View style={styles.upiBadge}>
                  <Text style={styles.upiBadgeText}>{option.badge}</Text>
                </View>
              ) : null}
            </View>
            <Ionicons
              name={isSelected ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={isSelected ? BRAND_COLORS.electricGreen : surface.textMuted}
            />
          </Pressable>
        );
      })}

      {/*
       * The way out. A restriction with no visible appeal is a permanent ban in
       * practice, which the brief forbids: every restriction must be reviewable
       * and customer-contestable. The wording explains the consequence and the
       * path, never the signals behind it.
       */}
      {!codAvailable && onAppealCod ? (
        <Pressable
          onPress={onAppealCod}
          accessibilityRole="button"
          accessibilityLabel={t.ccaAppealLink}
          accessibilityHint={t.ccaA11y}
          style={styles.codAppealRow}
        >
          <Text style={[styles.codAppealText, { color: surface.textMuted }]}>
            {t.ccaAppealLink}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};
