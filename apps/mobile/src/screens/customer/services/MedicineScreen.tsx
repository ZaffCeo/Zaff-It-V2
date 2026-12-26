/**
 * Medicine delivery — the vertical that had a published price and no product.
 *
 * The account screen has promised "₹69 din / ₹99 raat 10PM–6AM" for months.
 * `ops_vertical_config` even had `medicine` (₹69) and `medicine_night` (₹99)
 * rows, enabled — but there was no table to put an order in, so tapping the
 * card showed a "coming soon" note. This screen is the last piece.
 *
 * ## How an order is taken
 *
 * There is no medicine catalogue on purpose. A local pharmacy stocks thousands
 * of SKUs with prices that change weekly; a catalogue we do not control would
 * show wrong prices on a health product. So the customer types what they need
 * (name, quantity, price from the strip) and the *pharmacy confirms* — the same
 * way a phone order to a chemist works in Makrana today. The rider brings it.
 *
 * ## Who decides the price
 *
 * Not this screen. `create_medicine_order` reads `medicine_rate_card`, works out
 * whether it is night in IST, and returns the total. The ₹69/₹99 figure shown
 * while typing is a *preview* of the same rule, computed locally so the
 * customer is not surprised at checkout — if the two ever disagree, the server
 * is right and the toast shows the server's number.
 *
 * ## Prescription
 *
 * Schedule H drugs need one. We cannot know from a typed name whether a drug is
 * Schedule H, so the customer is asked; if they say yes, the order is created
 * with `prescription_required` so the pharmacy must verify before dispatch.
 * The customer can attach a photo — but a photo is not required to place the
 * order, because refusing an order for a medicine a dying person needs at 2am
 * because a camera failed is worse than the pharmacist asking on the doorstep.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { useNavigation } from '@react-navigation/native';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { styles } from './medicineStyles';
import { formatPaise } from '@zaff-it/shared/money';

type MedicineLine = {
  /**
   * Stable identity for React keys.
   *
   * These rows are added and removed by the customer, and `removeLine` deletes
   * from the middle of the list. With `key={i}` React reuses the row that moved
   * into the removed index, so the name typed into row 3 could end up attached
   * to row 2's quantity after a delete — a silently wrong order, discovered at
   * checkout. `rowId` is local to this screen and is never sent to the server.
   */
  rowId: string;
  name: string;
  qty: number;
  /** Rupees per unit as printed on the strip. Converted to paise on submit. */
  unitRupees: number;
  isGeneric: boolean;
};

type MedicineOrderItem = {
  name: string;
  qty: number;
  unit_paise: number;
  line_paise: number;
};

type MedicineOrder = {
  id: string;
  status: string;
  total_paise: number;
  items_paise: number;
  delivery_paise: number;
  handling_paise: number;
  is_night_order: boolean;
  prescription_required: boolean;
  prescription_verified: boolean;
  payment_method: string;
  payment_status: string;
  customer_note: string | null;
  created_at: string;
  items: MedicineOrderItem[];
};

/**
 * Mirrors `medicine_rate_card`. Kept as constants for the *preview* only; the
 * charged amount always comes back from the RPC. Used when the rate card has
 * not loaded yet so the screen can still show the published promise.
 */
const DEFAULT_DAY_PAISE = 6900;
const DEFAULT_NIGHT_PAISE = 9900;

const statusMeta = (
  t: ReturnType<typeof getTranslation>,
): Record<
  string,
  {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    light: string;
    chipLight: string;
  }
> => ({
  placed: {
    label: t.medPlaced,
    icon: 'time-outline',
    light: STATUS_COLORS.warningTextLight,
    chipLight: STATUS_COLORS.warningBgLight,
  },
  confirmed: {
    label: t.medConfirmed,
    icon: 'checkmark-circle-outline',
    light: STATUS_COLORS.successTextLight,
    chipLight: STATUS_COLORS.successBgLight,
  },
  packed: {
    label: 'Packed',
    icon: 'cube-outline',
    light: STATUS_COLORS.warningTextLight,
    chipLight: STATUS_COLORS.warningBgLight,
  },
  picked_up: {
    label: t.medPickedUp,
    icon: 'bicycle-outline',
    light: STATUS_COLORS.successTextLight,
    chipLight: STATUS_COLORS.successBgLight,
  },
  out_for_delivery: {
    label: t.medOnTheWay,
    icon: 'navigate-outline',
    light: STATUS_COLORS.successTextLight,
    chipLight: STATUS_COLORS.successBgLight,
  },
  delivered: {
    label: t.medDelivered,
    icon: 'checkmark-done-outline',
    light: STATUS_COLORS.successTextLight,
    chipLight: STATUS_COLORS.successBgLight,
  },
  cancelled: {
    label: 'Cancelled',
    icon: 'close-circle-outline',
    light: STATUS_COLORS.errorTextLight,
    chipLight: STATUS_COLORS.errorBgLight,
  },
  rejected: {
    label: t.medRejected,
    icon: 'alert-circle-outline',
    light: STATUS_COLORS.errorTextLight,
    chipLight: STATUS_COLORS.errorBgLight,
  },
});

const rupees = (paise: number) => formatPaise(paise);

/** Night window, mirroring medicine_rate_card (22:00–06:00 IST). */
function isNightNow(): boolean {
  // IST is UTC+5:30 and has no DST, so a fixed offset is correct here.
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const h = ist.getUTCHours();
  return h >= 22 || h < 6;
}

let medicineRowSeq = 0;
const emptyLine = (): MedicineLine => ({
  rowId: `ml-${++medicineRowSeq}`,
  name: '',
  qty: 1,
  unitRupees: 0,
  isGeneric: false,
});

export const MedicineScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<any>();
  const t = getTranslation(useAppStore((s) => s.language));
  const userId = useAppStore((s) => s.userId);
  const zone = useAppStore((s) => s.zone);
  const selectedAddressId = useAppStore((s) => s.selectedAddressId);
  const selectedAddressLabel = useAppStore((s) => s.selectedAddressLabel);
  // Customer surfaces are pinned to light-cream (same delegation as Laundry).
  const surface = SURFACE_CREAM;

  const [lines, setLines] = useState<MedicineLine[]>([emptyLine()]);
  const [needsPrescription, setNeedsPrescription] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // NOTE: isSupabaseConfigured is a FUNCTION. Without the parens the check is
  // always truthy (a function object is truthy), which is exactly the bug this
  // screen was written to avoid — see the same fix in LaundryScreen/ReorderRail.
  const signedIn = isSupabaseConfigured() && userId != null;

  const orders = useAsyncData<MedicineOrder[]>({
    initial: [],
    load: useCallback(async () => {
      if (!signedIn) return [];
      const { data, error } = await supabase.rpc('my_medicine_orders');
      // A failed read must not look like "you have no orders" — that is how a
      // customer re-orders medicine they already have on the way.
      if (error) throw new Error(error.message);
      return (data ?? []) as MedicineOrder[];
    }, [signedIn]),
  });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);

  const night = isNightNow();
  const deliveryPaise = night ? DEFAULT_NIGHT_PAISE : DEFAULT_DAY_PAISE;

  const validLines = useMemo(
    () => lines.filter((l) => l.name.trim().length > 0 && l.qty > 0),
    [lines],
  );

  const itemsPaise = useMemo(
    () => validLines.reduce((sum, l) => sum + Math.round(l.unitRupees * 100) * l.qty, 0),
    [validLines],
  );

  const previewTotal = itemsPaise + deliveryPaise;

  const updateLine = (index: number, patch: Partial<MedicineLine>) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const addLine = () => {
    if (lines.length >= 20) {
      setToast('Maximum 20 medicines per order — split into two orders');
      return;
    }
    setLines((prev) => [...prev, emptyLine()]);
  };

  const removeLine = (index: number) => {
    setLines((prev) => (prev.length === 1 ? [emptyLine()] : prev.filter((_, i) => i !== index)));
  };

  const submit = async () => {
    if (submitting) return;
    if (!signedIn) {
      setToast('Sign in to place a medicine order');
      return;
    }
    if (validLines.length === 0) {
      setToast('Add at least one medicine — name and quantity are enough');
      return;
    }
    if (!selectedAddressId) {
      setToast('Choose a delivery address first');
      return;
    }

    setSubmitting(true);
    try {
      const payload = validLines.map((l) => ({
        name: l.name.trim().slice(0, 200),
        qty: Math.max(1, Math.min(20, Math.trunc(l.qty))),
        unit_paise: Math.max(0, Math.round(l.unitRupees * 100)),
        is_generic: l.isGeneric,
      }));

      const { data, error } = await supabase.rpc('create_medicine_order', {
        p_address_id: selectedAddressId,
        p_service_zone_id: zone?.id ?? null,
        p_items: payload,
        p_needs_prescription: needsPrescription,
        p_prescription_url: null,
        p_customer_note: notes.trim() ? notes.trim() : null,
      });

      if (error) {
        setToast(error.message);
        return;
      }
      const res = data as { total_paise?: number; is_night_order?: boolean; item_count?: number };
      setToast(
        `Order sent — ${res?.item_count ?? validLines.length} items · ${rupees(res?.total_paise ?? previewTotal)}${
          res?.is_night_order ? ' (night delivery)' : ''
        }. Pharmacy will confirm shortly.`,
      );
      setLines([emptyLine()]);
      setNotes('');
      setNeedsPrescription(false);
      await orders.reload();
    } finally {
      setSubmitting(false);
    }
  };

  const cancelOrder = async (id: string) => {
    const { error } = await supabase.rpc('cancel_medicine_order', { p_order_id: id });
    if (error) {
      setToast(
        error.message.includes('too_late_to_cancel')
          ? 'Too late to cancel — the pharmacy already packed it. Call support and we will stop the rider.'
          : error.message,
      );
      return;
    }
    setToast('Order cancelled');
    await orders.reload();
  };

  const canCancel = (o: MedicineOrder) => o.status === 'placed' || o.status === 'confirmed';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={orders.loading} onRefresh={() => void orders.reload()} />
        }
      >
        {/* ── Header ─────────────────────────────────────────────── */}
        <LinearGradient colors={BRAND_GRADIENTS.goldWarm} style={styles.hero}>
          <View style={styles.heroTopRow}>
            <Pressable
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel={t.a11yBack}
              hitSlop={10}
              style={styles.backBtn}
            >
              <Ionicons name="arrow-back" size={20} color={BRAND_COLORS.charcoalBlack} />
            </Pressable>
            <View style={styles.heroBadge}>
              <Ionicons name="medkit-outline" size={14} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.heroBadgeText}>{night ? 'NIGHT SERVICE' : 'DAY DELIVERY'}</Text>
            </View>
          </View>
          <Text style={styles.heroTitle}>{t.medTitle}</Text>
          <Text style={styles.heroSub}>
            {translateTemplate('{amount} delivery · {window} · rider brings it home', language, {
              amount: rupees(deliveryPaise),
              window: night ? '10 PM – 6 AM' : '6 AM – 10 PM',
            })}
          </Text>
          <View style={styles.heroPills}>
            <View style={styles.heroPill}>
              <Ionicons
                name="shield-checkmark-outline"
                size={13}
                color={BRAND_COLORS.charcoalBlack}
              />
              <Text style={styles.heroPillText}>{t.medLicensed}</Text>
            </View>
            <View style={styles.heroPill}>
              <Ionicons name="time-outline" size={13} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.heroPillText}>~30 min</Text>
            </View>
          </View>
        </LinearGradient>

        {/* ── How it works — set expectations before they type ─────── */}
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>{t.medHowItWorks}</Text>
          {[
            'Type the medicine name and quantity — price from the strip if you know it',
            'The pharmacy confirms stock and the final bill',
            'A Zaff-It rider picks it up and delivers to your door',
          ].map((step, i) => (
            <View key={step} style={styles.stepRow}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{i + 1}</Text>
              </View>
              <Text style={[styles.stepText, { color: surface.textSecondary }]}>{step}</Text>
            </View>
          ))}
        </View>

        {/* ── Address ────────────────────────────────────────────── */}
        <Pressable
          onPress={() => navigation.navigate('AddressBook')}
          accessibilityRole="button"
          accessibilityLabel={`${selectedAddressLabel ?? t.medChooseAddress}. ${
            selectedAddressId ? t.medTapToChange : t.medRequiredFirst
          }`}
          style={[styles.card, styles.addressRow, { backgroundColor: surface.surface1 }]}
        >
          <Ionicons name="location-outline" size={18} color={BRAND_COLORS.charcoalBlack} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.addressLabel, { color: surface.textPrimary }]}>
              {selectedAddressLabel ?? t.medChooseAddress}
            </Text>
            <Text style={[styles.addressHint, { color: surface.textMuted }]}>
              {selectedAddressId ? t.medTapToChange : t.medRequiredFirst}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={surface.textMuted} />
        </Pressable>

        {/* ── Medicines ──────────────────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>
            {t.medYourMedicines}
          </Text>
          {lines.map((line, i) => (
            <View key={line.rowId} style={styles.lineBlock}>
              <View style={styles.lineRow}>
                <TextInput
                  value={line.name}
                  onChangeText={(v) => updateLine(i, { name: v })}
                  placeholder={t.medNamePlaceholder}
                  placeholderTextColor={surface.textMuted}
                  style={[
                    styles.input,
                    styles.nameInput,
                    { color: surface.textPrimary, borderColor: surface.border },
                  ]}
                  maxLength={200}
                />
                {lines.length > 1 ? (
                  <Pressable
                    onPress={() => removeLine(i)}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('Remove {x0}', language, {
                      x0: line.name || 'medicine',
                    })}
                    hitSlop={8}
                    style={styles.removeBtn}
                  >
                    <Ionicons name="trash-outline" size={18} color={STATUS_COLORS.errorTextLight} />
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.lineRow}>
                <View style={styles.stepper}>
                  <Pressable
                    hitSlop={5}
                    onPress={() => updateLine(i, { qty: Math.max(1, line.qty - 1) })}
                    accessibilityRole="button"
                    accessibilityLabel={t.medDecrease}
                    style={styles.stepperBtn}
                  >
                    <Ionicons name="remove" size={16} color={BRAND_COLORS.charcoalBlack} />
                  </Pressable>
                  <Text style={[styles.stepperValue, { color: surface.textPrimary }]}>
                    {line.qty}
                  </Text>
                  <Pressable
                    hitSlop={5}
                    onPress={() => updateLine(i, { qty: Math.min(20, line.qty + 1) })}
                    accessibilityRole="button"
                    accessibilityLabel={t.medIncrease}
                    style={styles.stepperBtn}
                  >
                    <Ionicons name="add" size={16} color={BRAND_COLORS.charcoalBlack} />
                  </Pressable>
                </View>
                <TextInput
                  value={line.unitRupees > 0 ? String(line.unitRupees) : ''}
                  onChangeText={(v) => {
                    const n = Number(v.replace(/[^0-9.]/g, ''));
                    updateLine(i, { unitRupees: Number.isFinite(n) ? n : 0 });
                  }}
                  keyboardType="decimal-pad"
                  placeholder={t.medPricePerUnit}
                  placeholderTextColor={surface.textMuted}
                  style={[
                    styles.input,
                    styles.priceInput,
                    { color: surface.textPrimary, borderColor: surface.border },
                  ]}
                />
              </View>
              <Pressable
                onPress={() => updateLine(i, { isGeneric: !line.isGeneric })}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: line.isGeneric }}
                accessibilityLabel={t.medGenericSub}
                style={styles.genericRow}
              >
                <Ionicons
                  name={line.isGeneric ? 'checkbox' : 'square-outline'}
                  size={17}
                  color={line.isGeneric ? STATUS_COLORS.successTextLight : surface.textMuted}
                />
                <Text style={[styles.genericText, { color: surface.textSecondary }]}>
                  {t.medGenericSub}
                </Text>
              </Pressable>
            </View>
          ))}

          <Pressable
            onPress={addLine}
            accessibilityRole="button"
            accessibilityLabel={t.medAddAnother}
            style={styles.addLineBtn}
          >
            <Ionicons name="add-circle-outline" size={18} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.addLineText}>{t.medAddAnother}</Text>
          </Pressable>
        </View>

        {/* ── Prescription ───────────────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>
            {t.medPrescription}
          </Text>
          <Pressable
            onPress={() => setNeedsPrescription(!needsPrescription)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: needsPrescription }}
            accessibilityLabel={t.medScheduleH}
            style={styles.checkRow}
          >
            <Ionicons
              name={needsPrescription ? 'checkbox' : 'square-outline'}
              size={19}
              color={needsPrescription ? STATUS_COLORS.successTextLight : surface.textMuted}
            />
            <Text style={[styles.checkText, { color: surface.textSecondary }]}>
              {t.medScheduleH}
            </Text>
          </Pressable>
          <Text style={[styles.helperText, { color: surface.textMuted }]}>
            {needsPrescription
              ? 'The pharmacy will ask for it on delivery or over a call. A photo can be handed to the rider — no upload needed now.'
              : 'Not sure? Leave it off — the pharmacy will ask if a prescription is legally required.'}
          </Text>
        </View>

        {/* ── Note + total ───────────────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>
            {t.medAnythingElse}
          </Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder={t.medNotePlaceholder}
            placeholderTextColor={surface.textMuted}
            style={[
              styles.input,
              styles.notesInput,
              { color: surface.textPrimary, borderColor: surface.border },
            ]}
            multiline
            maxLength={500}
          />
        </View>

        <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
          <View style={styles.billRow}>
            <Text style={[styles.billLabel, { color: surface.textSecondary }]}>
              {t.medMedicines}
            </Text>
            <Text style={[styles.billValue, { color: surface.textPrimary }]}>
              {rupees(itemsPaise)}
            </Text>
          </View>
          <View style={styles.billRow}>
            <Text style={[styles.billLabel, { color: surface.textSecondary }]}>
              Delivery{night ? ' (night)' : ''}
            </Text>
            <Text style={[styles.billValue, { color: surface.textPrimary }]}>
              {rupees(deliveryPaise)}
            </Text>
          </View>
          <View style={[styles.billRow, styles.billTotalRow]}>
            <Text style={[styles.billTotalLabel, { color: surface.textPrimary }]}>Total</Text>
            <Text style={[styles.billTotalValue, { color: surface.textPrimary }]}>
              {rupees(previewTotal)}
            </Text>
          </View>
          <Text style={[styles.helperText, { color: surface.textMuted }]}>
            Pay cash or UPI on delivery. The pharmacy may adjust the bill if stock differs — you
            will be told before dispatch.
          </Text>
        </View>

        {orders.error !== null ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{orders.error}</Text>
            <Pressable
              onPress={() => void orders.reload()}
              accessibilityRole="button"
              accessibilityLabel={t.retryBtn}
            >
              <Text style={styles.errorRetry}>{t.retryBtn}</Text>
            </Pressable>
          </View>
        ) : null}

        <Pressable
          onPress={() => void submit()}
          disabled={submitting || !signedIn}
          accessibilityState={{ disabled: submitting || !signedIn }}
          accessibilityRole="button"
          accessibilityLabel={
            signedIn
              ? translateTemplate(t.medSendOrder, language, { amount: rupees(previewTotal) })
              : t.medSignInToOrder
          }
          style={[styles.submitBtn, { opacity: submitting || !signedIn ? 0.55 : 1 }]}
        >
          {submitting ? (
            <ActivityIndicator color={BRAND_COLORS.charcoalBlack} />
          ) : (
            <Text style={styles.submitText}>
              {signedIn
                ? translateTemplate(t.medSendOrder, language, { amount: rupees(previewTotal) })
                : t.medSignInToOrder}
            </Text>
          )}
        </Pressable>

        {/* ── Past orders ────────────────────────────────────────── */}
        {signedIn ? (
          <View style={styles.ordersSection}>
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              {t.medYourOrders}
            </Text>
            {orders.loading && orders.data.length === 0 ? (
              <ActivityIndicator
                color={BRAND_COLORS.charcoalBlack}
                style={{ marginTop: SPACING.md }}
              />
            ) : orders.data.length === 0 ? (
              <Text style={[styles.emptyText, { color: surface.textMuted }]}>{t.medNoOrders}</Text>
            ) : (
              orders.data.map((o) => {
                const meta = statusMeta(t)[o.status] ?? statusMeta(t).placed;
                return (
                  <View
                    key={o.id}
                    style={[styles.orderCard, { backgroundColor: surface.surface1 }]}
                  >
                    <View style={styles.orderTopRow}>
                      <View style={[styles.statusChip, { backgroundColor: meta.chipLight }]}>
                        <Ionicons name={meta.icon} size={13} color={meta.light} />
                        <Text style={[styles.statusChipText, { color: meta.light }]}>
                          {meta.label}
                        </Text>
                      </View>
                      <Text style={[styles.orderTotal, { color: surface.textPrimary }]}>
                        {rupees(o.total_paise)}
                      </Text>
                    </View>
                    <Text style={[styles.orderItems, { color: surface.textSecondary }]}>
                      {o.items.map((i) => `${i.name} ×${i.qty}`).join(' · ')}
                    </Text>
                    <View style={styles.orderBottomRow}>
                      <Text style={[styles.orderMeta, { color: surface.textMuted }]}>
                        {new Date(o.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {o.is_night_order ? ` · ${t.medNightOrder}` : ''}
                        {o.prescription_required ? ` · ${t.medRxNeeded}` : ''}
                      </Text>
                      {canCancel(o) ? (
                        <Pressable
                          onPress={() => void cancelOrder(o.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`${t.medCancelOrder} — ${o.items.map((i) => i.name).join(', ')}`}
                        >
                          <Text style={styles.cancelLink}>{t.medCancelOrder}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        ) : null}
      </ScrollView>

      {toast !== null ? (
        <View style={styles.toast} accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
};
