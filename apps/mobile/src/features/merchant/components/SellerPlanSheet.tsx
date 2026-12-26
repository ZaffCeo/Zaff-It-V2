/**
 * Plan & trial — the seller's side of docs/product/seller-subscriptions.md.
 *
 * Opened from the "Plan" card on the merchant dashboard and lazy-loaded, because
 * four plans x four terms is a lot of layout that a shopkeeper does not need on
 * every cold start.
 *
 * What it does, and what it deliberately does not:
 *
 *   · **A trial is one tap.** Pro, fourteen days, no card, 0% commission — the
 *     server creates it (`start_seller_trial`) and refuses a second one forever.
 *   · **A paid plan is a request, not a checkout.** There is no Autopay mandate
 *     in this build, so the button says what actually happens: we send a payment
 *     link, and the plan starts the day it is paid. A button that looked like a
 *     purchase but collected nothing would be worse than no button.
 *   · **The price shown is the price charged.** Terms are ex-GST and the sheet
 *     says "+18% GST" on the line, because a seller comparing ₹1,899 with what
 *     leaves the bank needs both numbers.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { formatPaise } from '@zaff-it/shared/money';
import { BRAND_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { styles } from './sellerPlanStyles';

type Term = { months: number; price_paise: number };

export type PlanRow = {
  key: 'starter' | 'growth' | 'pro' | 'elite';
  name: string;
  tagline: string;
  monthly_paise: number;
  sku_limit: number | null;
  eta_days: number;
  ads_budget_paise: number;
  terms: Term[];
};

export type PlanState = {
  status: 'free' | 'trialing' | 'active';
  plan_key: string | null;
  plan_name: string | null;
  ends_at: string | null;
  days_left: number;
  is_trial: boolean;
  trial_used: boolean;
  sku_used: number;
  sku_limit: number;
  pending_request: { plan_key: string; months: number } | null;
  plans: PlanRow[];
};

export interface SellerPlanSheetProps {
  visible: boolean;
  storeId: string;
  onClose: () => void;
  /** Lets the dashboard card refresh without re-fetching the plan itself. */
  onChanged?: () => void;
}

const GST_BPS = 1800;

export const SellerPlanSheet: React.FC<SellerPlanSheetProps> = ({
  visible,
  storeId,
  onClose,
  onChanged,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const [state, setState] = useState<PlanState | null>(null);
  const [load, setLoad] = useState<'idle' | 'loading' | 'error'>('idle');
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    if (!isSupabaseConfigured() || storeId === '') return;
    setLoad('loading');
    try {
      const { data, error } = await supabase.rpc('store_plan_state', { p_store_id: storeId });
      if (error !== null || data === null) {
        setLoad('error');
        return;
      }
      setState(data as unknown as PlanState);
      setLoad('idle');
    } catch {
      setLoad('error');
    }
  }, [storeId]);

  useEffect(() => {
    if (visible) void loadState();
  }, [visible, loadState]);

  const startTrial = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.rpc('start_seller_trial', { p_store_id: storeId });
      if (error !== null) {
        setMessage(error.message.includes('trial_already_used') ? t.spTrialDone : t.spError);
        return;
      }
      setMessage(t.spTrialStarted);
      await loadState();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const requestPlan = async (planKey: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.rpc('request_seller_plan', {
        p_store_id: storeId,
        p_plan_key: planKey,
        p_term_months: months,
        p_note: null,
      });
      if (error !== null) {
        setMessage(error.message.includes('already_requested') ? t.spAlreadyRequested : t.spError);
        return;
      }
      setMessage(t.spRequested);
      await loadState();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const plan = state?.plans.find((p) => p.key === state.plan_key) ?? null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            <Text style={styles.title}>{t.spTitle}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t.spClose}>
              <Ionicons name="close" size={20} color={SURFACE_DARK.textMuted} />
            </Pressable>
          </View>

          {load === 'loading' && state === null ? (
            <ActivityIndicator color={BRAND_COLORS.goldenYellow} style={styles.loader} />
          ) : load === 'error' ? (
            <Text style={styles.errorText}>{t.spError}</Text>
          ) : state === null ? null : (
            <ScrollView contentContainerStyle={styles.scroll}>
              <View style={styles.statusCard}>
                <Text style={styles.statusTitle}>
                  {state.status === 'free'
                    ? t.spFree
                    : state.status === 'trialing'
                      ? t.spTrialLeft.replace('{days}', String(Math.max(state.days_left, 0)))
                      : t.spActiveUntil
                          .replace('{plan}', state.plan_name ?? 'Pro')
                          .replace(
                            '{date}',
                            state.ends_at === null
                              ? ''
                              : new Date(state.ends_at).toLocaleDateString('en-IN'),
                          )}
                </Text>
                <Text style={styles.statusSub}>
                  {state.sku_limit > 100000
                    ? t.spItemsUnlimited.replace('{used}', String(state.sku_used))
                    : t.spItems
                        .replace('{used}', String(state.sku_used))
                        .replace('{limit}', String(state.sku_limit))}
                  {' · '}
                  {state.status === 'free' ? t.spFivePercent : t.spZeroCommission}
                </Text>
              </View>

              {state.status === 'free' && !state.trial_used ? (
                <>
                  <Pressable
                    style={[styles.trialBtn, busy && styles.btnDisabled]}
                    onPress={() => void startTrial()}
                    disabled={busy}
                    accessibilityState={{ disabled: busy, busy: busy }}
                    accessibilityRole="button"
                    accessibilityLabel={t.spStartTrial}
                  >
                    <Text style={styles.trialBtnText}>{busy ? t.spWorking : t.spStartTrial}</Text>
                  </Pressable>
                  <Text style={styles.note}>{t.spTrialNote}</Text>
                </>
              ) : null}

              <Text style={styles.sectionLabel}>{t.spChooseTerm}</Text>
              <View style={styles.termRow}>
                {([1, 3, 6, 12] as const).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setMonths(m)}
                    accessibilityRole="button"
                    accessibilityLabel={t.spMonths.replace('{n}', String(m))}
                    accessibilityState={{ selected: months === m }}
                    style={[styles.termChip, months === m && styles.termChipActive]}
                  >
                    <Text style={[styles.termText, months === m && styles.termTextActive]}>
                      {t.spMonths.replace('{n}', String(m))}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {state.plans.map((p) => {
                const term = p.terms.find((x) => x.months === months);
                const price = term?.price_paise ?? p.monthly_paise;
                const withGst = price + Math.round((price * GST_BPS) / 10000);
                const current = state.plan_key === p.key && state.status !== 'free';
                return (
                  <View key={p.key} style={[styles.planCard, current && styles.planCardCurrent]}>
                    <View style={styles.planTop}>
                      <Text style={styles.planName}>{p.name}</Text>
                      <Text style={styles.planPrice}>{formatPaise(withGst)}</Text>
                    </View>
                    <Text style={styles.planTag}>{p.tagline}</Text>
                    <Text style={styles.planMeta}>
                      {p.sku_limit === null
                        ? t.spSkuUnlimited
                        : t.spSkuLimit.replace('{n}', String(p.sku_limit))}
                      {' · '}
                      {p.eta_days === 0 ? t.spSameDay : t.spEta.replace('{n}', String(p.eta_days))}
                      {' · '}
                      {t.spZeroCommission}
                    </Text>
                    <Text style={styles.planGst}>
                      {t.spExGst.replace('{amount}', formatPaise(price))}
                    </Text>
                    {current ? (
                      <Text style={styles.currentTag}>{t.spCurrent}</Text>
                    ) : (
                      <Pressable
                        style={[styles.planBtn, busy && styles.btnDisabled]}
                        onPress={() => void requestPlan(p.key)}
                        disabled={busy}
                        accessibilityState={{ disabled: busy, busy: busy }}
                        accessibilityRole="button"
                        accessibilityLabel={t.spRequest.replace('{plan}', p.name)}
                      >
                        <Text style={styles.planBtnText}>
                          {busy ? t.spWorking : t.spRequest.replace('{plan}', p.name)}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}

              {message !== null ? <Text style={styles.message}>{message}</Text> : null}
              <Text style={styles.note}>{t.spRequestNote}</Text>
              {plan !== null && state.is_trial ? (
                <Text style={styles.note}>{t.spTrialPlanNote}</Text>
              ) : null}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

export default SellerPlanSheet;
