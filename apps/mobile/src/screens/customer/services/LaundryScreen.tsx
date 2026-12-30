/**
 * Laundry — per-piece booking (Stitch: book_karigar_instant_schedule_area_flow +
 * pickup_status_token pattern). Makrana market model (founder pricing, 2026-11-28):
 * Pair ₹40 (wash+press), Single ₹20, Press-only ₹10, Saree/Bedsheet ₹40, Blanket ₹80.
 * No minimum order · free doorstep pickup.
 *
 * Server truth: create_laundry_order prices from laundry_item_rates — the client
 * total is display-only and never trusted by the backend.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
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
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { formatPaise } from '@zaff-it/shared/money';
import { styles } from './laundryStyles';

type RateItem = {
  item_key: string;
  label: string;
  label_hi: string;
  category: 'regular' | 'press' | 'special';
  price_paise: number;
  sort_order: number;
};

type LaundryOrder = {
  id: string;
  status: string;
  pickup_slot: string;
  items_json: Array<{ item_key: string; qty: number }>;
  item_count: number;
  price_paise: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

const slots = (
  t: ReturnType<typeof getTranslation>,
): Array<{ key: string; label: string; icon: keyof typeof Ionicons.glyphMap }> => [
  { key: 'today_evening', label: t.ldTodayEvening, icon: 'sunny-outline' },
  { key: 'tomorrow_morning', label: t.ldTomorrowMorning, icon: 'partly-sunny-outline' },
  { key: 'tomorrow_evening', label: t.ldTomorrowEvening, icon: 'moon-outline' },
];

const statusMeta = (
  t: ReturnType<typeof getTranslation>,
): Record<
  string,
  {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    dark: string;
    light: string;
    chipDark: string;
    chipLight: string;
  }
> => ({
  pending_pickup: {
    label: t.ldStatusPending,
    icon: 'time-outline',
    dark: STATUS_COLORS.warningBright,
    light: STATUS_COLORS.warningTextLight,
    chipDark: STATUS_COLORS.warningBgDark,
    chipLight: STATUS_COLORS.warningBgLight,
  },
  picked_up: {
    label: t.ldStatusPickedUp,
    icon: 'checkmark-circle-outline',
    dark: STATUS_COLORS.successBright,
    light: STATUS_COLORS.successTextLight,
    chipDark: STATUS_COLORS.successBgDark,
    chipLight: STATUS_COLORS.successBgLight,
  },
  in_wash: {
    label: 'In wash',
    icon: 'water-outline',
    dark: STATUS_COLORS.warningBright,
    light: STATUS_COLORS.warningTextLight,
    chipDark: STATUS_COLORS.warningBgDark,
    chipLight: STATUS_COLORS.warningBgLight,
  },
  out_for_delivery: {
    label: t.ldStatusReturning,
    icon: 'bicycle-outline',
    dark: STATUS_COLORS.successBright,
    light: STATUS_COLORS.successTextLight,
    chipDark: STATUS_COLORS.successBgDark,
    chipLight: STATUS_COLORS.successBgLight,
  },
  delivered: {
    label: t.ldStatusDelivered,
    icon: 'checkmark-done-outline',
    dark: STATUS_COLORS.success,
    light: STATUS_COLORS.successTextLight,
    chipDark: STATUS_COLORS.successBgDark,
    chipLight: STATUS_COLORS.successBgLight,
  },
  cancelled: {
    label: 'Cancelled',
    icon: 'close-circle-outline',
    dark: STATUS_COLORS.errorBright,
    light: STATUS_COLORS.errorTextLight,
    chipDark: STATUS_COLORS.errorBgDark,
    chipLight: STATUS_COLORS.errorBgLight,
  },
});

const CATEGORY_LABELS: Record<RateItem['category'], string> = {
  regular: 'Wash and press (press included free)',
  press: 'Press only (washed items)',
  special: 'Large items — home linen',
};

const buildPublicLaundryRates = (t: ReturnType<typeof getTranslation>): RateItem[] => [
  {
    item_key: 'pair',
    label: t.ldRatePair,
    label_hi: '',
    category: 'regular',
    price_paise: 4000,
    sort_order: 10,
  },
  {
    item_key: 'single',
    label: t.ldRateSingle,
    label_hi: '',
    category: 'regular',
    price_paise: 2000,
    sort_order: 20,
  },
  {
    item_key: 'press',
    label: t.ldRatePress,
    label_hi: '',
    category: 'press',
    price_paise: 1000,
    sort_order: 30,
  },
  {
    item_key: 'saree',
    label: t.ldRateSaree,
    label_hi: '',
    category: 'special',
    price_paise: 4000,
    sort_order: 40,
  },
  {
    item_key: 'bedsheet',
    label: t.ldRateBedsheet,
    label_hi: '',
    category: 'special',
    price_paise: 4000,
    sort_order: 50,
  },
  {
    item_key: 'blanket',
    label: t.ldRateBlanket,
    label_hi: '',
    category: 'special',
    price_paise: 8000,
    sort_order: 60,
  },
];

const rupees = (paise: number) => formatPaise(paise);

export const LaundryScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<any>();
  const t = getTranslation(useAppStore((s) => s.language));
  const userId = useAppStore((s) => s.userId);
  const zone = useAppStore((s) => s.zone);
  const selectedAddressId = useAppStore((s) => s.selectedAddressId);
  const selectedAddressLabel = useAppStore((s) => s.selectedAddressLabel);
  // W29 P7: customer surfaces pinned to light-cream (delegated); dark branches resolve light
  const dark = false;
  const surface = SURFACE_CREAM;

  const [qtys, setQtys] = useState<Record<string, number>>({});
  const [slot, setSlot] = useState('today_evening');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const demo = !isSupabaseConfigured() || !userId;
  const defaultRates = useMemo(() => buildPublicLaundryRates(t), [t]);

  type LaundryData = { rates: RateItem[]; orders: LaundryOrder[] };

  const laundry = useAsyncData<LaundryData>({
    initial: { rates: defaultRates, orders: [] },
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) return { rates: defaultRates, orders: [] };
      if (!userId) {
        const { data: pubRates, error: pubErr } = await supabase.rpc('public_laundry_rates');
        const list =
          !pubErr && Array.isArray(pubRates) && pubRates.length > 0
            ? (pubRates as RateItem[])
            : defaultRates;
        return { rates: list, orders: [] };
      }
      const [ratesRes, ordersRes] = await Promise.all([
        supabase
          .from('laundry_item_rates')
          .select('item_key,label,label_hi,category,price_paise,sort_order')
          .eq('is_active', true)
          .order('sort_order'),
        supabase.rpc('my_laundry_orders'),
      ]);
      const ratesList =
        !ratesRes.error && Array.isArray(ratesRes.data) && ratesRes.data.length > 0
          ? (ratesRes.data as RateItem[])
          : defaultRates;
      return {
        rates: ratesList,
        orders: (ordersRes.data ?? []) as LaundryOrder[],
      };
    }, [defaultRates, userId]),
  });
  const rates = laundry.data.rates;
  const orders = laundry.data.orders;
  const loading = laundry.loading;
  const fetchData = laundry.reload;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const bump = (key: string, delta: number) =>
    setQtys((q) => ({ ...q, [key]: Math.max(0, Math.min(50, (q[key] ?? 0) + delta)) }));

  const displayTotal = useMemo(
    () => rates.reduce((sum, r) => sum + r.price_paise * (qtys[r.item_key] ?? 0), 0),
    [rates, qtys],
  );

  const selectedLines = useMemo(
    () => rates.filter((r) => (qtys[r.item_key] ?? 0) > 0),
    [rates, qtys],
  );

  const submit = async () => {
    if (submitting || demo || selectedLines.length === 0) return;
    setSubmitting(true);
    try {
      const items = selectedLines.map((r) => ({ item_key: r.item_key, qty: qtys[r.item_key] }));
      const { data, error } = await supabase.rpc('create_laundry_order', {
        p_service_zone_id: zone.id,
        p_address_id: selectedAddressId ?? null,
        p_items: items,
        p_pickup_slot: slot,
        p_notes: notes.trim() ? notes.trim() : null,
      });
      if (error) {
        setToast(error.message);
        return;
      }
      const res = data as { price_paise?: number; item_count?: number };
      setToast(
        `Pickup booked — ${res?.item_count ?? ''} pieces · ${rupees(res?.price_paise ?? 0)} — rider ${slots(t).find((s) => s.key === slot)?.label ?? ''} aayega`,
      );
      setQtys({});
      setNotes('');
      await fetchData();
    } finally {
      setSubmitting(false);
    }
  };

  const cancelOrder = async (id: string) => {
    const { error } = await supabase.rpc('cancel_laundry_order', { p_order_id: id });
    if (error) {
      setToast(error.message);
      return;
    }
    setToast('Order cancelled');
    await fetchData();
  };

  const grouped = useMemo(() => {
    const g: Record<RateItem['category'], RateItem[]> = { regular: [], press: [], special: [] };
    rates.forEach((r) => g[r.category]?.push(r));
    return g;
  }, [rates]);

  const renderRateRow = (r: RateItem) => {
    const qty = qtys[r.item_key] ?? 0;
    return (
      <View key={r.item_key} style={[styles.rateRow, { backgroundColor: surface.surface1 }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.rateLabel, { color: surface.textPrimary }]}>{r.label}</Text>
          {r.label_hi ? (
            <Text style={[styles.rateSub, { color: surface.textMuted }]}>{r.label_hi}</Text>
          ) : null}
        </View>
        <Text style={[styles.ratePrice, { color: STATUS_COLORS.successTextLight }]}>
          {rupees(r.price_paise)}
        </Text>
        <View style={styles.stepperRow}>
          <Pressable
            accessibilityLabel={translateTemplate('Decrease {x0}', language, { x0: r.label })}
            onPress={() => bump(r.item_key, -1)}
            style={[
              styles.stepBtn,
              { backgroundColor: qty === 0 ? surface.surface2 : surface.surface3 },
            ]}
            hitSlop={8}
          >
            <Ionicons
              name="remove"
              size={16}
              color={qty === 0 ? surface.textMuted : surface.textPrimary}
            />
          </Pressable>
          <Text style={[styles.qtyText, { color: surface.textPrimary }]}>{qty}</Text>
          <Pressable
            accessibilityLabel={translateTemplate('Increase {x0}', language, { x0: r.label })}
            onPress={() => bump(r.item_key, 1)}
            style={[styles.stepBtn, { backgroundColor: BRAND_COLORS.goldenYellow }]}
            hitSlop={8}
          >
            <Ionicons name="add" size={16} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: surface.canvasLowest }]} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={() => void fetchData()} />
          }
        >
          {/* Hero — golden brand band */}
          <LinearGradient colors={[...BRAND_GRADIENTS.goldWarm]} style={styles.hero}>
            <View style={styles.heroRow}>
              <Pressable
                onPress={() => {
                  if (navigation.canGoBack()) navigation.goBack();
                  else navigation.navigate('CustomerTabs');
                }}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                style={styles.heroBack}
              >
                <Ionicons name="arrow-back" size={22} color={BRAND_COLORS.charcoalBlack} />
              </Pressable>
              <Ionicons name="shirt-outline" size={34} color={BRAND_COLORS.charcoalBlack} />
              <View style={{ flex: 1, marginLeft: SPACING.sm }}>
                <Text style={styles.heroTitle}>Laundry — Wash + Press</Text>
                <Text style={styles.heroSub}>Pair at ₹40 · ₹50 in the bazaar — you save ₹10</Text>
              </View>
            </View>
            <View style={styles.heroPillRow}>
              <View style={styles.heroPill}>
                <Ionicons name="bicycle-outline" size={12} color={BRAND_COLORS.goldenYellow} />
                <Text style={styles.heroPillText}>
                  {translateTemplate('Free pickup + delivery', language, {})}
                </Text>
              </View>
              <View style={styles.heroPill}>
                <Ionicons name="receipt-outline" size={12} color={BRAND_COLORS.goldenYellow} />
                <Text style={styles.heroPillText}>
                  {translateTemplate('Piece-wise billing', language, {})}
                </Text>
              </View>
              <View style={styles.heroPill}>
                <Ionicons
                  name="checkmark-done-outline"
                  size={12}
                  color={BRAND_COLORS.goldenYellow}
                />
                <Text style={styles.heroPillText}>
                  {translateTemplate('No minimum', language, {})}
                </Text>
              </View>
            </View>
          </LinearGradient>

          {demo && (
            <View style={[styles.demoCard, { backgroundColor: surface.surface1 }]}>
              <Ionicons name="information-circle-outline" size={18} color={surface.textMuted} />
              <Text style={[styles.demoText, { color: surface.textMuted, flex: 1 }]}>
                {t.ldRateGuideBadge} · {t.ldSignInToBook}
              </Text>
            </View>
          )}

          {/* Zone + address context */}
          {!demo && (
            <View style={[styles.ctxCard, { backgroundColor: surface.surface1 }]}>
              <Ionicons name="location-outline" size={16} color={STATUS_COLORS.successTextLight} />
              <Text style={[styles.ctxText, { color: surface.textPrimary }]} numberOfLines={1}>
                {zone.name} · {selectedAddressLabel || 'Select an address (Profile)'}
              </Text>
            </View>
          )}

          {/* Rate card + steppers */}
          {(['regular', 'press', 'special'] as const).map((cat) =>
            grouped[cat].length > 0 ? (
              <View key={cat}>
                <Text style={[styles.sectionLabel, { color: surface.textMuted }]}>
                  {CATEGORY_LABELS[cat]}
                </Text>
                {grouped[cat].map(renderRateRow)}
              </View>
            ) : null,
          )}

          {/* Pickup slots */}
          <Text style={[styles.sectionLabel, { color: surface.textMuted }]}>
            {t.ldPreferredPickup}
          </Text>
          <View style={styles.slotRow}>
            {slots(t).map((s) => {
              const active = slot === s.key;
              return (
                <Pressable
                  key={s.key}
                  onPress={() => setSlot(s.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={s.label}
                  style={[
                    styles.slotChip,
                    {
                      backgroundColor: active ? BRAND_COLORS.charcoalBlack : surface.surface1,
                      borderColor: active ? BRAND_COLORS.charcoalBlack : surface.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={s.icon}
                    size={14}
                    color={active ? BRAND_COLORS.goldenYellow : surface.textMuted}
                  />
                  <Text
                    style={[
                      styles.slotText,
                      { color: active ? BRAND_COLORS.goldenYellow : surface.textPrimary },
                    ]}
                  >
                    {s.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Notes */}
          <Text style={[styles.sectionLabel, { color: surface.textMuted }]}>Note (optional)</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Include the geyser shirt, leave it at the gate…"
            placeholderTextColor={surface.textMuted}
            style={[
              styles.notesInput,
              {
                backgroundColor: surface.surface1,
                color: surface.textPrimary,
                borderColor: surface.border,
              },
            ]}
            multiline
          />

          {/* Total + CTA */}
          <View
            style={[
              styles.ctaCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <View>
              <Text style={[styles.totalLabel, { color: surface.textMuted }]}>Total (display)</Text>
              <Text style={[styles.totalValue, { color: surface.textPrimary }]}>
                {rupees(displayTotal)}
              </Text>
              <Text style={[styles.totalNote, { color: surface.textMuted }]}>
                {t.ldFinalPriceNote}
              </Text>
            </View>
            <Pressable
              onPress={() => void submit()}
              disabled={selectedLines.length === 0 || submitting || demo}
              accessibilityRole="button"
              accessibilityLabel={t.ldBookPickup}
              accessibilityState={{
                disabled: selectedLines.length === 0 || submitting || demo,
              }}
              style={[styles.ctaBtn, { opacity: selectedLines.length === 0 || demo ? 0.5 : 1 }]}
            >
              {submitting ? (
                <ActivityIndicator color={BRAND_COLORS.charcoalBlack} />
              ) : (
                <>
                  <Ionicons name="bag-check-outline" size={18} color={BRAND_COLORS.charcoalBlack} />
                  <Text style={styles.ctaText}>{t.ldBookPickup}</Text>
                </>
              )}
            </Pressable>
          </View>

          {/* {t.ldMyLaundry} */}
          <View style={styles.ordersHeader}>
            <Text style={[styles.ordersTitle, { color: surface.textPrimary }]}>
              {t.ldMyLaundry}
            </Text>
            {orders.length > 0 && (
              <Text style={[styles.ordersCount, { color: surface.textMuted }]}>
                {orders.length} orders
              </Text>
            )}
          </View>
          {!demo && orders.length === 0 && !loading && (
            <Text style={[styles.emptyText, { color: surface.textSecondary }]}>
              No laundry orders yet. Choose your pieces above and book your first pickup.
            </Text>
          )}
          {orders.map((o) => {
            const meta = statusMeta(t)[o.status] ?? statusMeta(t).pending_pickup;
            const chipColor = dark ? meta.chipDark : meta.chipLight;
            const fgColor = dark ? meta.dark : meta.light;
            const cancellable = o.status === 'pending_pickup';
            return (
              <View key={o.id} style={[styles.orderCard, { backgroundColor: surface.surface1 }]}>
                <View style={styles.orderTopRow}>
                  <View style={[styles.statusChip, { backgroundColor: chipColor }]}>
                    <Ionicons name={meta.icon} size={13} color={fgColor} />
                    <Text style={[styles.statusText, { color: fgColor }]}>{meta.label}</Text>
                  </View>
                  <Text style={[styles.orderPrice, { color: surface.textPrimary }]}>
                    {rupees(o.price_paise)}
                  </Text>
                </View>
                <Text style={[styles.orderItems, { color: surface.textSecondary }]}>
                  {o.items_json.length > 0
                    ? o.items_json
                        .map((it) => {
                          const r = rates.find((x) => x.item_key === it.item_key);
                          return `${r?.label ?? it.item_key} × ${it.qty}`;
                        })
                        .join(' · ')
                    : translateTemplate(t.ldPieceCount, language, { count: o.item_count })}
                </Text>
                <View style={styles.orderBottomRow}>
                  <Text style={[styles.orderMeta, { color: surface.textMuted }]}>
                    {slots(t).find((s) => s.key === o.pickup_slot)?.label ?? o.pickup_slot}
                    {o.notes ? ` · ${o.notes}` : ''}
                  </Text>
                  {cancellable && (
                    <Pressable
                      onPress={() => void cancelOrder(o.id)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`${t.ldCancelOrder} — ${o.items_json?.[0]?.item_key ?? o.id}`}
                    >
                      <Text style={styles.cancelText}>{t.ldCancelOrder}</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}

          {toast && (
            <View style={[styles.toastCard, { backgroundColor: surface.surface1 }]}>
              <Ionicons name="checkmark-circle" size={16} color={STATUS_COLORS.successTextLight} />
              <Text style={[styles.toastText, { color: surface.textPrimary }]}>{toast}</Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};
