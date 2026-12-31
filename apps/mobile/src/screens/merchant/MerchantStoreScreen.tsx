/**
 * MerchantStoreScreen — REAL store settings (Wave-A).
 * Merchant's own stores: open/closed toggle (owner UPDATE policy),
 * timings, prep time, min order, zone, address.
 */
import { useNavigation } from '@react-navigation/native';
import { translateTemplate } from '@/i18n/phrases';
import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, SURFACE_DARK, SURFACE_LIGHT } from '@zaff-it/shared/tokens';
import { APP_VARIANT } from '@/core/config/variant';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { ScreenHeader, SectionCard, type ChromeMode } from '@/components/Chrome';
import { getTranslation } from '@/i18n';
import { SellerOnboardingCard } from '@/features/merchant/components/SellerOnboardingCard';
import { SellerAccountCard } from '@/features/merchant/components/SellerAccountCard';
import { useSellerOnboardingStatus } from '@/features/merchant/hooks/useSellerOnboardingStatus';
import { styles } from './merchantStoreStyles';
import {
  PAISE_PER_RUPEE,
  formatPaise,
  paiseToRupeeInput,
  parseRupeesToPaise,
} from '@zaff-it/shared/money';

type StoreRow = {
  id: string;
  name: string | null;
  address_line1: string | null;
  city: string | null;
  pincode: string | null;
  phone: string | null;
  is_open: boolean | null;
  opens_at: string | null;
  closes_at: string | null;
  prep_time_minutes: number | null;
  min_order_paise: number | null;
  /** GST registration no (optional; format-checked server-side, invoice Phase-2) */
  gstin: string | null;
  fulfillment_type: string | null;
  service_zone_id: string | null;
};

type ZoneRow = { id: string; code: string; name: string | null };

export const MerchantStoreScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);

  const navigation = useNavigation<any>();
  const colorScheme = useAppStore((s) => s.colorScheme);
  const setRole = useAppStore((s) => s.setRole);
  const setActivePersona = useAppStore((s) => s.setActivePersona);
  const onboarding = useSellerOnboardingStatus();
  const mode: ChromeMode = colorScheme;
  const surface = colorScheme === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;

  const [load, setLoad] = useState<'idle' | 'loading' | 'error'>('idle');
  const [stores, setStores] = useState<StoreRow[]>([]);
  const [zones, setZones] = useState<Record<string, ZoneRow>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<StoreRow | null>(null);
  const [editForm, setEditForm] = useState({
    opens: '',
    closes: '',
    prep: '',
    minOrder: '',
    gstin: '',
  });
  const [editErr, setEditErr] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  /** min-order field text at open time — unchanged field keeps stored paise */
  const [initialMinOrder, setInitialMinOrder] = useState('');

  const dismissEdit = () => {
    // Android back / scrim / Cancel must not yank the sheet mid-save
    if (!savingEdit) setEditFor(null);
  };

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setLoad('loading');
    try {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user?.id;
      if (!uid) {
        setLoad('error');
        return;
      }
      // merchant ids owned by this user
      const { data: merchantRows, error: mErr } = await supabase
        .from('merchants')
        .select('id')
        .eq('owner_user_id', uid);
      if (mErr !== null) {
        setLoad('error');
        return;
      }
      const mIds = ((merchantRows ?? []) as { id: string }[]).map((m) => m.id);
      if (mIds.length === 0) {
        setStores([]);
        setLoad('idle');
        return;
      }
      const [{ data: storeRows }, { data: zoneRows }] = await Promise.all([
        supabase
          .from('stores')
          .select(
            'id, name, address_line1, city, pincode, phone, is_open, opens_at, closes_at, prep_time_minutes, min_order_paise, gstin, fulfillment_type, service_zone_id',
          )
          .in('merchant_id', mIds)
          .order('name'),
        supabase.from('service_zones').select('id, code, name'),
      ]);
      const zMap: Record<string, ZoneRow> = {};
      for (const z of (zoneRows ?? []) as ZoneRow[]) {
        zMap[z.id] = z;
      }
      setZones(zMap);
      setStores((storeRows ?? []) as unknown as StoreRow[]);
      setLoad('idle');
    } catch {
      setLoad('error');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleOpen = async (store: StoreRow) => {
    setTogglingId(store.id);
    setNote(null);
    try {
      const next = store.is_open === null ? true : !store.is_open;
      const { error } = await supabase.from('stores').update({ is_open: next }).eq('id', store.id);
      if (error !== null) {
        setNote(`Toggle failed: ${error.message}`);
      } else {
        setStores((rows) => rows.map((r) => (r.id === store.id ? { ...r, is_open: next } : r)));
        setNote(
          `${store.name ?? 'Store'} is now ${next ? 'OPEN' : 'CLOSED'} — customers see it immediately.`,
        );
      }
    } catch (e) {
      setNote(`Toggle failed: ${String(e)}`);
    } finally {
      setTogglingId(null);
    }
  };

  const openEdit = (store: StoreRow) => {
    setEditFor(store);
    setEditErr(null);
    setEditForm({
      opens: store.opens_at !== null ? store.opens_at.slice(0, 5) : '',
      closes: store.closes_at !== null ? store.closes_at.slice(0, 5) : '',
      prep: store.prep_time_minutes === null ? '' : String(store.prep_time_minutes),
      /* paiseToRupeeInput, not Math.round(paise / 100): a stored minimum of
       * ₹1,234.50 used to be opened as '1235' and saved back as ₹1,235 — the
       * merchant lost 50 paise every time they opened the edit sheet, without
       * touching the field. The inverse (parseRupeesToPaise) round-trips it. */
      minOrder: store.min_order_paise === null ? '' : paiseToRupeeInput(store.min_order_paise),
      gstin: store.gstin ?? '',
    });
    setInitialMinOrder(
      store.min_order_paise === null ? '' : paiseToRupeeInput(store.min_order_paise),
    );
  };

  const validateEdit = (): { error: string } | { payload: Record<string, unknown> } => {
    const timeRe = /^([01]\d|2[0-3]):([0-5]\d)$/;
    const opens = editForm.opens.trim();
    const closes = editForm.closes.trim();
    if (opens === '' || !timeRe.test(opens)) {
      return { error: 'Enter opening time as HH:MM (e.g. 07:30)' };
    }
    if (closes === '' || !timeRe.test(closes)) {
      return { error: 'Enter closing time as HH:MM (e.g. 22:00)' };
    }
    const prep = Number(editForm.prep.trim());
    if (!Number.isInteger(prep) || prep < 0 || prep > 240) {
      return { error: 'Prep time must be between 0 and 240 minutes' };
    }
    // untouched min-order field keeps the stored paise value exactly
    const minOrderChanged = editForm.minOrder !== initialMinOrder;
    let minOrderPaise: number | null = editFor !== null ? editFor.min_order_paise : null;
    if (minOrderChanged) {
      /* Parsing and validation are one question now. The old pair —
       * `Number(x)` then `Number.isInteger` — read '12.5' as 12 (a float the
       * guard rejected) and '' as 0 (a valid-looking free minimum order). */
      const parsed = parseRupeesToPaise(editForm.minOrder);
      if (parsed === null || parsed > 5000 * PAISE_PER_RUPEE) {
        return { error: 'Minimum order must be between ₹0 and ₹5,000' };
      }
      minOrderPaise = parsed;
    }
    const gstin = editForm.gstin.trim().toUpperCase();
    const gstinRe = /^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    if (gstin !== '' && !gstinRe.test(gstin)) {
      return { error: 'GSTIN must be in 15-character format (e.g. 08ABCDE1234F1Z5)' };
    }
    return {
      payload: {
        opens_at: `${opens}:00`,
        closes_at: `${closes}:00`,
        prep_time_minutes: prep,
        min_order_paise: minOrderPaise,
        gstin: gstin === '' ? null : gstin,
        updated_at: new Date().toISOString(),
      },
    };
  };

  const saveEdit = async () => {
    if (editFor === null) return;
    const v = validateEdit();
    if ('error' in v) {
      setEditErr(v.error);
      return;
    }
    setSavingEdit(true);
    setEditErr(null);
    try {
      const { data, error } = await supabase
        .from('stores')
        .update(v.payload)
        .eq('id', editFor.id)
        .select('id')
        .single();
      if (error !== null || data === null) {
        // 0 affected rows = RLS blocked (not the owner of this store)
        setEditErr(
          error !== null && error.message !== ''
            ? `Save failed: ${error.message}`
            : 'Save failed — no rows updated. You do not have permission to edit this store.',
        );
      } else {
        setStores((rows) =>
          rows.map((r) =>
            r.id === editFor.id
              ? {
                  ...r,
                  opens_at: String(v.payload.opens_at),
                  closes_at: String(v.payload.closes_at),
                  prep_time_minutes: Number(v.payload.prep_time_minutes),
                  min_order_paise: Number(v.payload.min_order_paise),
                  gstin: (v.payload.gstin as string | null) ?? null,
                }
              : r,
          ),
        );
        setNote(`${editFor.name ?? 'Store'} settings saved`);
        setEditFor(null);
      }
    } catch (e) {
      setEditErr(`Save failed: ${String(e)}`);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScreenHeader
        mode={mode}
        title="My Stores"
        onBack={
          navigation.canGoBack?.()
            ? () => navigation.goBack()
            : APP_VARIANT === 'customer' || APP_VARIANT === 'web'
              ? () => {
                  setActivePersona('customer');
                  setRole('customer');
                  navigation.getParent()?.navigate('HomeTab');
                }
              : undefined
        }
        subtitle="Timings, min order & open status"
        right={
          <Pressable
            onPress={() => {
              void loadData();
              void onboarding.reload();
            }}
            accessibilityRole="button"
            accessibilityLabel={t.msRefreshStoresA11y}
            style={[
              styles.refreshBtn,
              { backgroundColor: surface.surface2, borderColor: surface.border },
            ]}
          >
            <Ionicons name="refresh" size={18} color={surface.textPrimary} />
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={load === 'loading'}
            onRefresh={() => {
              void loadData();
              void onboarding.reload();
            }}
            tintColor={BRAND_COLORS.goldenYellow}
          />
        }
      >
        {/* Store verification & onboarding readiness checklist */}
        <SellerOnboardingCard
          status={onboarding}
          onGoToInventory={() => navigation.navigate('MerchantCatalog')}
        />

        {/* Customer-mode switch — only shown inside multi-role Customer / Web shell */}
        {APP_VARIANT === 'customer' || APP_VARIANT === 'web' ? (
          <Pressable
            onPress={() => {
              setActivePersona('customer');
              setRole('customer');
              navigation.getParent()?.navigate('HomeTab');
            }}
            accessibilityRole="button"
            accessibilityLabel={t.msSwitchA11y}
            style={[
              styles.customerSwitchCard,
              { backgroundColor: surface.surface2, borderColor: BRAND_COLORS.goldBorder },
            ]}
          >
            <Ionicons name="cart-outline" size={18} color={BRAND_COLORS.goldenYellow} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.customerSwitchTitle, { color: surface.textPrimary }]}>
                {t.msShoppingMode}
              </Text>
              <Text style={[styles.customerSwitchSub, { color: surface.textSecondary }]}>
                {t.msSwitchToCustomerHint}
              </Text>
            </View>
            <Ionicons name="swap-horizontal" size={18} color={BRAND_COLORS.goldenYellow} />
          </Pressable>
        ) : null}
        {note !== null ? (
          <View
            style={[
              styles.noteBox,
              { backgroundColor: surface.surface2, borderColor: BRAND_COLORS.goldBorder },
            ]}
          >
            <Ionicons name="checkmark-circle" size={15} color={BRAND_COLORS.goldenYellow} />
            <Text style={[styles.noteText, { color: surface.textSecondary }]}>{note}</Text>
          </View>
        ) : null}

        {load === 'error' ? (
          <Pressable
            onPress={() => void loadData()}
            accessibilityRole="button"
            accessibilityLabel={t.retryBtn}
            style={[
              styles.retryBox,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Ionicons name="refresh" size={18} color={BRAND_COLORS.goldenYellow} />
            <Text style={[styles.retryText, { color: surface.textPrimary }]}>
              Load failed — tap to retry
            </Text>
          </Pressable>
        ) : null}
        {load === 'loading' ? (
          <Text style={[styles.loadingText, { color: surface.textMuted }]}>Loading stores…</Text>
        ) : null}
        {load === 'idle' && stores.length === 0 ? (
          <SectionCard mode={mode}>
            <View style={styles.emptyWrap}>
              <Ionicons name="storefront-outline" size={28} color={surface.textMuted} />
              <Text style={[styles.emptyText, { color: surface.textMuted }]}>
                No store is linked to your account. Stores appear here after store onboarding.
              </Text>
            </View>
          </SectionCard>
        ) : null}

        {stores.map((s) => {
          const zone = s.service_zone_id !== null ? zones[s.service_zone_id] : undefined;
          return (
            <SectionCard mode={mode} key={s.id} style={styles.storeCard}>
              <View style={styles.storeTop}>
                <View style={styles.storeNameWrap}>
                  <Text
                    numberOfLines={1}
                    style={[styles.storeName, { color: surface.textPrimary }]}
                  >
                    {s.name ?? 'Store'}
                  </Text>
                  <Text style={[styles.storeSub, { color: surface.textMuted }]}>
                    {zone !== undefined ? `${zone.code} · ` : ''}
                    {s.address_line1 ?? '—'}, {s.city ?? 'Makrana'} {s.pincode ?? ''}
                  </Text>
                </View>
                <View style={styles.openToggle}>
                  <Pressable
                    onPress={() => openEdit(s)}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('Edit settings for {x0}', language, {
                      x0: s.name ?? 'store',
                    })}
                    style={[
                      styles.editBtn,
                      { backgroundColor: surface.surface2, borderColor: surface.border },
                    ]}
                  >
                    <Ionicons name="create-outline" size={13} color={BRAND_COLORS.goldenYellow} />
                    <Text style={[styles.editBtnText, { color: surface.textSecondary }]}>Edit</Text>
                  </Pressable>
                  <Text
                    style={[
                      styles.openToggleLabel,
                      {
                        color:
                          (s.is_open ?? false) ? BRAND_COLORS.electricGreen : surface.textMuted,
                        fontWeight: '800',
                      },
                    ]}
                  >
                    {(s.is_open ?? false) ? 'OPEN' : 'CLOSED'}
                  </Text>
                  <Switch
                    value={s.is_open ?? false}
                    onValueChange={() => void toggleOpen(s)}
                    disabled={togglingId !== null}
                    trackColor={{
                      false: surface.surface3,
                      true: BRAND_COLORS.electricGreen,
                    }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>
              <View style={styles.factsRow}>
                <View style={[styles.fact, { backgroundColor: surface.surface2 }]}>
                  <Ionicons name="time-outline" size={14} color={surface.textMuted} />
                  <Text style={[styles.factText, { color: surface.textSecondary }]}>
                    {s.opens_at ?? '—'}–{s.closes_at ?? '—'}
                  </Text>
                </View>
                <View style={[styles.fact, { backgroundColor: surface.surface2 }]}>
                  <Ionicons name="speedometer-outline" size={14} color={surface.textMuted} />
                  <Text style={[styles.factText, { color: surface.textSecondary }]}>
                    {s.prep_time_minutes === null ? '—' : `${s.prep_time_minutes} min prep`}
                  </Text>
                </View>
                <View style={[styles.fact, { backgroundColor: surface.surface2 }]}>
                  <Ionicons name="cash-outline" size={14} color={surface.textMuted} />
                  <Text style={[styles.factText, { color: surface.textSecondary }]}>
                    {s.min_order_paise === null ? '—' : `min ${formatPaise(s.min_order_paise)}`}
                  </Text>
                </View>
                <View style={[styles.fact, { backgroundColor: surface.surface2 }]}>
                  <Ionicons name="receipt-outline" size={14} color={surface.textMuted} />
                  <Text style={[styles.factText, { color: surface.textSecondary }]}>
                    {s.gstin === null || s.gstin === '' ? 'GST: —' : `GST: ${s.gstin}`}
                  </Text>
                </View>
              </View>
            </SectionCard>
          );
        })}
        <SellerAccountCard />
      </ScrollView>

      {/* Store settings edit modal (backlog #5) */}
      <Modal
        visible={editFor !== null}
        animationType="slide"
        transparent
        onRequestClose={dismissEdit}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          {/* The scrim is the sheet's close control, so it is announced as one —
              a backdrop that only responds to a tap is invisible to a screen reader. */}
          <Pressable
            style={styles.editScrim}
            onPress={dismissEdit}
            accessibilityRole="button"
            accessibilityLabel={t.a11yCloseSheet}
          >
            {/* Swallow the tap so a press inside the sheet does not reach the scrim.
                Written as `stopPropagation` rather than `() => undefined` so the next
                reader can tell a deliberate no-op from a handler nobody finished.
                The card holds no action of its own, so it is hidden from assistive
                tech instead of being given a label it would have to invent. */}
            <Pressable
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no"
              style={[
                styles.editSheet,
                {
                  maxHeight: '88%',
                  backgroundColor: colorScheme === 'dark' ? surface.surface1 : '#FFFFFF',
                },
              ]}
              onPress={(e) => e.stopPropagation()}
            >
              <ScrollView
                bounces={false}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: 10 }}
              >
                <Text style={[styles.editTitle, { color: surface.textPrimary }]}>
                  {editFor?.name ?? 'Store'} — settings edit
                </Text>
                <Text style={[styles.editSub, { color: surface.textMuted }]}>
                  Timings (24h HH:MM), prep time, minimum order and GSTIN
                </Text>

                <View style={styles.editRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.editLabel, { color: surface.textMuted }]}>
                      {t.msOpenTime}
                    </Text>
                    <TextInput
                      value={editForm.opens}
                      onChangeText={(txt) => setEditForm((f) => ({ ...f, opens: txt }))}
                      placeholder="07:00"
                      placeholderTextColor={surface.textMuted}
                      keyboardType="numbers-and-punctuation"
                      style={[
                        styles.editInput,
                        {
                          borderColor: surface.border,
                          color: surface.textPrimary,
                          backgroundColor: colorScheme === 'dark' ? surface.surface2 : '#F6F7F9',
                        },
                      ]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.editLabel, { color: surface.textMuted }]}>
                      {t.msCloseTime}
                    </Text>
                    <TextInput
                      value={editForm.closes}
                      onChangeText={(txt) => setEditForm((f) => ({ ...f, closes: txt }))}
                      placeholder="22:30"
                      placeholderTextColor={surface.textMuted}
                      keyboardType="numbers-and-punctuation"
                      style={[
                        styles.editInput,
                        {
                          borderColor: surface.border,
                          color: surface.textPrimary,
                          backgroundColor: colorScheme === 'dark' ? surface.surface2 : '#F6F7F9',
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.editRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.editLabel, { color: surface.textMuted }]}>
                      Prep time (min)
                    </Text>
                    <TextInput
                      value={editForm.prep}
                      onChangeText={(txt) => setEditForm((f) => ({ ...f, prep: txt }))}
                      placeholder="10"
                      placeholderTextColor={surface.textMuted}
                      keyboardType="number-pad"
                      style={[
                        styles.editInput,
                        {
                          borderColor: surface.border,
                          color: surface.textPrimary,
                          backgroundColor: colorScheme === 'dark' ? surface.surface2 : '#F6F7F9',
                        },
                      ]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.editLabel, { color: surface.textMuted }]}>
                      Min order (₹)
                    </Text>
                    <TextInput
                      value={editForm.minOrder}
                      onChangeText={(txt) => setEditForm((f) => ({ ...f, minOrder: txt }))}
                      placeholder="49"
                      placeholderTextColor={surface.textMuted}
                      keyboardType="number-pad"
                      style={[
                        styles.editInput,
                        {
                          borderColor: surface.border,
                          color: surface.textPrimary,
                          backgroundColor: colorScheme === 'dark' ? surface.surface2 : '#F6F7F9',
                        },
                      ]}
                    />
                  </View>
                </View>

                <View>
                  <Text style={[styles.editLabel, { color: surface.textMuted }]}>
                    {t.msGstinLabel}
                  </Text>
                  <TextInput
                    value={editForm.gstin}
                    onChangeText={(txt) => setEditForm((f) => ({ ...f, gstin: txt.toUpperCase() }))}
                    placeholder="08ABCDE1234F1Z5"
                    placeholderTextColor={surface.textMuted}
                    autoCapitalize="characters"
                    style={[
                      styles.editInput,
                      {
                        borderColor: surface.border,
                        color: surface.textPrimary,
                        backgroundColor: colorScheme === 'dark' ? surface.surface2 : '#F6F7F9',
                      },
                    ]}
                  />
                  <Text style={[styles.editHint, { color: surface.textMuted }]}>
                    {t.msGstinHint}
                  </Text>
                </View>

                {editErr !== null ? <Text style={styles.editErr}>{editErr}</Text> : null}

                <View style={styles.editActions}>
                  <Pressable
                    onPress={dismissEdit}
                    accessibilityRole="button"
                    accessibilityLabel={t.msCancelEditA11y}
                    style={[styles.editCancelBtn, { borderColor: surface.border }]}
                  >
                    <Text style={[styles.editCancelText, { color: surface.textSecondary }]}>
                      {t.cancelBtn}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void saveEdit()}
                    disabled={savingEdit}
                    accessibilityState={{ disabled: savingEdit, busy: savingEdit }}
                    accessibilityRole="button"
                    accessibilityLabel={t.msSaveSettingsA11y}
                    style={[
                      styles.editSaveBtn,
                      { backgroundColor: BRAND_COLORS.goldenYellow, opacity: savingEdit ? 0.6 : 1 },
                    ]}
                  >
                    <Text style={[styles.editSaveText, { color: BRAND_COLORS.charcoalBlack }]}>
                      {savingEdit ? t.msSavingBtn : t.msSaveBtn}
                    </Text>
                  </Pressable>
                </View>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};
