import React, { useCallback, useEffect, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import type { CustomerStackParamList } from '@/navigation/types';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { formatPaise } from '@zaff-it/shared/money';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { styles } from './RatingTipScreenStyles';

type Props = NativeStackScreenProps<CustomerStackParamList, 'RatingTip'>;

/**
 * W3 (Stitch `customer_rating_rider_tip_zaff_it_coin_reward`):
 * Doorstep proof & delivery experience — rate the rider (stars + tags),
 * add a tip (100% to rider, settled with the rider's weekly payout — no fake
 * online-payment claim), thumbs for the store, +20 Z-Coins reward on submit.
 * Backend authority: one RPC `submit_delivery_feedback` validates ownership,
 * delivered status and one-rating-per-order.
 */

const TAGS = [
  { key: 'lightning_fast', emoji: '⚡', labelKey: 'rtTagLightning' as const },
  { key: 'polite', emoji: '🤝', labelKey: 'rtTagPolite' as const },
  { key: 'packaging', emoji: '📦', labelKey: 'rtTagPackaging' as const },
  { key: 'communication', emoji: '📞', labelKey: 'rtTagCommunication' as const },
  { key: 'address', emoji: '📍', labelKey: 'rtTagAddress' as const },
];

const QUICK_LABEL: Record<number, string> = {
  1: 'Bahut kharab',
  2: 'Theek-thaak',
  3: 'Achha',
  4: 'Bahut achha!',
  5: 'Superfast & Polite! 🎉',
};

const TIP_PRESETS = [
  { paise: 1000, label: '₹10', sub: 'Chai ☕' },
  { paise: 2000, label: '₹20', sub: 'Sharbat 🥤', popular: true },
  { paise: 3000, label: '₹30', sub: 'Nashta 🍱' },
  { paise: 5000, label: '₹50', sub: 'Hero Tip 🌟' },
];

interface RatingInfo {
  orderNumber: string;
  deliveredAt: string | null;
  riderName: string | null;
  riderAvgStars: number | null;
  riderDeliveries: number | null;
  storeName: string | null;
  alreadyRated: boolean;
}

export const RatingTipScreen: React.FC<Props> = ({ navigation, route }) => {
  const language = useAppStore((s) => s.language);
  const orderId = route.params?.orderId ?? '';
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream
  const t = getTranslation(useAppStore((s) => s.language));

  const [info, setInfo] = useState<RatingInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [tipPaise, setTipPaise] = useState(0);
  const [customTip, setCustomTip] = useState('');
  const [thumbsUp, setThumbsUp] = useState<boolean | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ coins: number; tipPaise: number } | null>(null);

  const fetchInfo = useCallback(async () => {
    if (!isSupabaseConfigured() || !orderId) {
      setError('Could not load the order. Please try again.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      /* Bounded: the rate screen waits on this one call; an answer that never
         comes used to leave it blank rather than saying the order could not be read. */
      const { data: orderRow, error: ordErr } = await withTimeout(
        supabase
          .from('orders')
          .select('id, order_number, status, store_id, delivered_at, stores(name)')
          .eq('id', orderId)
          .maybeSingle(),
      ).catch(() => ({ data: null, error: new Error('timeout') }));
      if (ordErr !== null || orderRow === null) {
        setError('Order not found.');
        setLoading(false);
        return;
      }
      const o = orderRow as unknown as {
        id: string;
        order_number: string;
        status: string;
        store_id: string;
        delivered_at: string | null;
        stores: { name: string } | null;
      };
      const { data: rated } = await withTimeout(
        supabase.from('rider_ratings').select('id').eq('order_id', orderId).maybeSingle(),
      ).catch(() => ({ data: null }));
      let riderName: string | null = null;
      let riderAvg: number | null = null;
      let riderCount: number | null = null;
      const { data: task } = await withTimeout(
        supabase.from('delivery_tasks').select('rider_id').eq('order_id', orderId).maybeSingle(),
      ).catch(() => ({ data: null }));
      const riderId = (task as { rider_id: string | null } | null)?.rider_id ?? null;
      if (riderId !== null) {
        const { data: riderRow } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', riderId)
          .maybeSingle();
        riderName = (riderRow as { full_name: string | null } | null)?.full_name ?? null;
        const { data: agg } = await supabase
          .from('rider_ratings')
          .select('stars')
          .eq('rider_id', riderId);
        const rows = (agg ?? []) as Array<{ stars: number }>;
        if (rows.length > 0) {
          riderCount = rows.length;
          riderAvg = rows.reduce((s, r) => s + r.stars, 0) / rows.length;
        }
      }
      setInfo({
        orderNumber: o.order_number,
        deliveredAt: o.delivered_at,
        riderName,
        riderAvgStars: riderAvg,
        riderDeliveries: riderCount,
        storeName: o.stores?.name ?? null,
        alreadyRated: (rated ?? null) !== null,
      });
    } catch {
      setError('Network issue. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void fetchInfo();
  }, [fetchInfo]);

  const toggleTag = (key: string) => {
    setTags((prev) =>
      prev.includes(key) ? prev.filter((t) => t !== key) : prev.length >= 5 ? prev : [...prev, key],
    );
  };

  const pickTip = (paise: number) => {
    setTipPaise(paise);
    setCustomTip('');
  };

  const onCustomTip = (text: string) => {
    setCustomTip(text);
    const rupees = Number(text.replace(/[^0-9]/g, ''));
    setTipPaise(Number.isFinite(rupees) && rupees > 0 ? Math.min(rupees * 100, 200000) : 0);
  };

  const submit = async () => {
    if (submitting || stars === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('submit_delivery_feedback', {
        p_order_id: orderId,
        p_stars: stars,
        p_tags: tags,
        p_comment: comment.trim().length > 0 ? comment.trim().slice(0, 300) : null,
        p_tip_paise: tipPaise,
        p_store_thumbs_up: thumbsUp,
      });
      if (rpcErr !== null) {
        const msg = String(rpcErr.message);
        setError(
          msg.includes('already_rated')
            ? 'This order has already been rated.'
            : msg.includes('order_not_delivered')
              ? 'This order has not been delivered yet.'
              : 'Could not submit. Please try again in a moment.',
        );
        return;
      }
      const res = (data ?? {}) as { coins_awarded?: number; tip_recorded_paise?: number };
      setDone({
        coins: Number(res.coins_awarded ?? 0),
        tipPaise: Number(res.tip_recorded_paise ?? 0),
      });
    } catch {
      setError('Network issue. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const goHome = () => navigation.navigate('CustomerTabs', { screen: 'HomeTab' } as never);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else goHome();
          }}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
        >
          <Ionicons name="arrow-back" size={20} color={surface.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>
            {t.rtDeliveryExperience}
          </Text>
          {info !== null ? (
            <Text style={[styles.headerSub, { color: surface.textMuted }]}>
              #{info.orderNumber}
            </Text>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={styles.centerWrap}>
          <ActivityIndicator size="large" color={BRAND_COLORS.goldenYellow} />
        </View>
      ) : error !== null && info === null ? (
        <View style={styles.centerWrap}>
          <Ionicons name="alert-circle" size={40} color="#FF6B6B" />
          <Text style={[styles.errorText, { color: surface.textSecondary }]}>{error}</Text>
          <Pressable
            onPress={() => void fetchInfo()}
            accessibilityRole="button"
            accessibilityLabel={t.rtTryAgain}
            style={[styles.retryBtn, { backgroundColor: BRAND_COLORS.goldenYellow }]}
          >
            <Text style={styles.submitText}>{t.rtTryAgain}</Text>
          </Pressable>
        </View>
      ) : done !== null ? (
        <View style={styles.centerWrap}>
          <View style={styles.doneCoinBadge}>
            <ZaffyMark size={20} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.doneCoinText}>+{done.coins} Z-Coins Unlocked!</Text>
          </View>
          <Text style={[styles.doneTitle, { color: surface.textPrimary }]}>{t.rtThankYou}</Text>
          <Text style={[styles.doneSub, { color: surface.textSecondary }]}>
            {done.tipPaise > 0
              ? `${formatPaise(done.tipPaise)} tip is added to the rider weekly settlement — 100% to the rider, no platform fee.`
              : 'Your feedback improves the rider rating.'}
          </Text>
          <Pressable
            onPress={goHome}
            accessibilityRole="button"
            accessibilityLabel={t.rtGoHome}
            style={[styles.submitBtn, { backgroundColor: BRAND_COLORS.goldenYellow }]}
          >
            <Text style={styles.submitText}>{t.rtGoHome}</Text>
            <Ionicons name="arrow-forward" size={16} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </View>
      ) : info !== null && info.alreadyRated ? (
        <View style={styles.centerWrap}>
          <Ionicons name="checkmark-circle" size={44} color={BRAND_COLORS.electricGreen} />
          <Text style={[styles.doneTitle, { color: surface.textPrimary }]}>{t.rtAlreadyRated}</Text>
          <Text style={[styles.doneSub, { color: surface.textSecondary }]}>
            {t.rtAlreadyRatedBody}
          </Text>
          <Pressable
            onPress={goHome}
            accessibilityRole="button"
            accessibilityLabel={t.rtGoHome}
            style={[styles.submitBtn, { backgroundColor: BRAND_COLORS.goldenYellow }]}
          >
            <Text style={styles.submitText}>{t.rtGoHome}</Text>
          </Pressable>
        </View>
      ) : info !== null ? (
        <KeyboardAvoidingView
          style={styles.flex1}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {/* Delivered banner + rider */}
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.deliveredRow}>
                <View style={styles.deliveredIcon}>
                  <Ionicons name="checkmark" size={18} color={BRAND_COLORS.electricGreen} />
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.deliveredLabel, { color: BRAND_COLORS.electricGreen }]}>
                    DELIVERED
                    {info.deliveredAt !== null
                      ? ` · ${new Date(info.deliveredAt).toLocaleString()}`
                      : ''}
                  </Text>
                  <Text style={[styles.deliveredTitle, { color: surface.textPrimary }]}>
                    {t.rtOrderDelivered}
                  </Text>
                </View>
              </View>
              <View style={[styles.riderRow, { backgroundColor: surface.surface2 }]}>
                <View style={styles.riderAvatar}>
                  <Text style={styles.riderAvatarText}>
                    {(info.riderName ?? 'R').slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.riderName, { color: surface.textPrimary }]}>
                    {info.riderName ?? 'Zaff Rider'}
                  </Text>
                  <Text style={[styles.riderMeta, { color: surface.textMuted }]}>
                    {info.riderDeliveries !== null
                      ? `${info.riderDeliveries}+ swift deliveries · Makrana zone`
                      : 'Zaff delivery captain'}
                  </Text>
                </View>
                {info.riderAvgStars !== null ? (
                  <View style={styles.riderAvgBadge}>
                    <Ionicons name="star" size={12} color={BRAND_COLORS.goldenYellow} />
                    <Text style={styles.riderAvgText}>{info.riderAvgStars.toFixed(1)}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* STEP 1 — stars + tags */}
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <Text style={[styles.stepLabel, { color: surface.textMuted }]}>STEP 1 OF 2</Text>
              <Text style={[styles.stepTitle, { color: surface.textPrimary }]}>{t.rtRateHero}</Text>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable
                    key={n}
                    onPress={() => setStars(n)}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('{x0} star', language, { x0: n })}
                    style={styles.starBtn}
                  >
                    <Ionicons
                      name={n <= stars ? 'star' : 'star-outline'}
                      size={34}
                      color={BRAND_COLORS.goldenYellow}
                    />
                  </Pressable>
                ))}
              </View>
              {stars > 0 ? (
                <View style={styles.quickLabelWrap}>
                  <Text style={styles.quickLabelText}>{QUICK_LABEL[stars]}</Text>
                </View>
              ) : null}
              <Text style={[styles.sectionQ, { color: surface.textSecondary }]}>
                {t.rtWhatMadeItAwesome}
              </Text>
              <View style={styles.tagWrap}>
                {TAGS.map((tag) => {
                  const active = tags.includes(tag.key);
                  return (
                    <Pressable
                      key={tag.key}
                      onPress={() => toggleTag(tag.key)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${tag.emoji} ${t[tag.labelKey]}`}
                      style={[
                        styles.tagChip,
                        { backgroundColor: active ? BRAND_COLORS.charcoalBlack : surface.surface2 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tagText,
                          { color: active ? BRAND_COLORS.pureWhite : surface.textSecondary },
                        ]}
                      >
                        {tag.emoji} {t[tag.labelKey]} {active ? '✓' : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                value={comment}
                onChangeText={setComment}
                placeholder={t.rtAnythingToAdd}
                placeholderTextColor={surface.textMuted}
                style={[
                  styles.commentInput,
                  {
                    backgroundColor: surface.surface2,
                    color: surface.textPrimary,
                    borderColor: surface.border,
                  },
                ]}
                multiline
                maxLength={300}
              />
            </View>

            {/* STEP 2 — tip */}
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.tipHeadRow}>
                <View style={styles.flex1}>
                  <Text style={[styles.stepLabel, { color: surface.textMuted }]}>STEP 2 OF 2</Text>
                  <Text style={[styles.stepTitle, { color: surface.textPrimary }]}>
                    {t.rtSayThanksTip}
                  </Text>
                </View>
                <View style={styles.toRiderBadge}>
                  <Text style={styles.toRiderText}>100% to Rider</Text>
                </View>
              </View>
              <Text style={[styles.tipNote, { color: surface.textSecondary }]}>
                The tip goes straight into the rider weekly settlement with no platform fee.
              </Text>
              <View style={styles.tipGrid}>
                {TIP_PRESETS.map((preset) => {
                  const active = tipPaise === preset.paise && customTip === '';
                  return (
                    <Pressable
                      key={preset.paise}
                      onPress={() => pickTip(preset.paise)}
                      style={[
                        styles.tipCard,
                        {
                          backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface2,
                          borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={translateTemplate(t.rtTipAmount, language, {
                        amount: formatPaise(preset.paise),
                      })}
                    >
                      {preset.popular ? (
                        <View style={styles.popularBadge}>
                          <Text style={styles.popularText}>{t.rtPopular}</Text>
                        </View>
                      ) : null}
                      <Text
                        style={[
                          styles.tipAmount,
                          { color: active ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
                        ]}
                      >
                        {preset.label}
                      </Text>
                      <Text
                        style={[
                          styles.tipSub,
                          { color: active ? 'rgba(18,20,22,0.7)' : surface.textMuted },
                        ]}
                      >
                        {preset.sub}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View
                style={[
                  styles.customTipRow,
                  { backgroundColor: surface.surface2, borderColor: surface.border },
                ]}
              >
                <Ionicons name="pencil" size={14} color={surface.textMuted} />
                <TextInput
                  value={customTip}
                  onChangeText={onCustomTip}
                  placeholder={t.rtCustomAmount}
                  placeholderTextColor={surface.textMuted}
                  keyboardType="number-pad"
                  style={[styles.customTipInput, { color: surface.textPrimary }]}
                  maxLength={6}
                />
                <Text style={[styles.customTipUnit, { color: surface.textMuted }]}>Other</Text>
              </View>
              <View style={styles.settleNoteRow}>
                <Ionicons name="bulb-outline" size={13} color={surface.textMuted} />
                <Text style={[styles.settleNote, { color: surface.textMuted }]}>
                  The tip is settled with the rider payout; on cash-on-delivery orders the rider
                  collects it.
                </Text>
              </View>
            </View>

            {/* Store thumbs */}
            <View
              style={[
                styles.card,
                styles.storeRowCard,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <Ionicons name="storefront-outline" size={18} color={surface.textPrimary} />
              <View style={styles.flex1}>
                <Text style={[styles.storeName, { color: surface.textPrimary }]}>
                  {info.storeName ?? 'Store'}
                </Text>
                <Text style={[styles.storeQ, { color: surface.textMuted }]}>
                  {t.rtStoreExperience}
                </Text>
              </View>
              <Pressable
                onPress={() => setThumbsUp(true)}
                style={[styles.thumbBtn, thumbsUp === true && styles.thumbActive]}
                accessibilityRole="button"
                accessibilityLabel={t.rtStoreLiked}
              >
                <Ionicons
                  name="thumbs-up"
                  size={18}
                  color={thumbsUp === true ? BRAND_COLORS.electricGreen : surface.textMuted}
                />
              </Pressable>
              <Pressable
                onPress={() => setThumbsUp(false)}
                style={[styles.thumbBtn, thumbsUp === false && styles.thumbActive]}
                accessibilityRole="button"
                accessibilityLabel={t.rtStoreDisliked}
              >
                <Ionicons
                  name="thumbs-down"
                  size={18}
                  color={thumbsUp === false ? BRAND_COLORS.coralRed : surface.textMuted}
                />
              </Pressable>
            </View>

            {error !== null ? <Text style={styles.submitError}>{error}</Text> : null}

            {/* Submit */}
            <Pressable
              onPress={() => void submit()}
              disabled={submitting || stars === 0}
              accessibilityState={{ disabled: submitting || stars === 0 }}
              style={({ pressed }) => [
                styles.submitBtn,
                {
                  backgroundColor: BRAND_COLORS.goldenYellow,
                  opacity: pressed || submitting || stars === 0 ? 0.6 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t.rtSubmit}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
              ) : (
                <>
                  <Text style={styles.submitText}>
                    {tipPaise > 0
                      ? `Submit Review & Send ${formatPaise(tipPaise)} Tip`
                      : 'Submit Review'}
                  </Text>
                  <Ionicons name="arrow-forward" size={16} color={BRAND_COLORS.charcoalBlack} />
                </>
              )}
            </Pressable>
            <Pressable
              onPress={goHome}
              style={styles.skipBtn}
              accessibilityRole="button"
              accessibilityLabel={t.rtGoHome}
            >
              <Text style={[styles.skipText, { color: surface.textMuted }]}>
                Maybe Later / Skip to Home
              </Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}
    </SafeAreaView>
  );
};
