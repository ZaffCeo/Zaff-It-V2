import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { SectionCard, StatusChip, type ChromeMode } from '@/components/Chrome';
import type { TranslationDictionary } from '@/i18n';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';

interface CampaignRow {
  id: string;
  placement_type: string;
  headline: string | null;
  keyword: string | null;
  status: string;
  payment_status: string;
  days: number;
}

interface PlanReqRow {
  id: string;
  store_id: string;
  plan_key: string;
  term_months: number;
}

interface AdPricingRow {
  pricing_key: string;
  price_paise: number;
}

export const AdminAdsAndPlansPanel: React.FC<{ mode: ChromeMode; t: TranslationDictionary }> = ({
  mode,
  t,
}) => {
  const surface = mode === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [planReqs, setPlanReqs] = useState<PlanReqRow[]>([]);
  const [pricing, setPricing] = useState<AdPricingRow[]>([]);
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const [cRes, pRes, rateRes] = await Promise.all([
      supabase
        .from('ad_campaigns')
        .select('id, placement_type, headline, keyword, status, payment_status, days')
        .in('status', ['pending_review', 'approved', 'scheduled', 'active', 'paused'])
        .order('created_at', { ascending: false })
        .limit(20),
      supabase
        .from('seller_plan_requests')
        .select('id, store_id, plan_key, term_months')
        .eq('status', 'requested')
        .order('created_at', { ascending: true })
        .limit(20),
      supabase.rpc('get_ad_pricing'),
    ]);
    if (!cRes.error && Array.isArray(cRes.data)) setCampaigns(cRes.data as CampaignRow[]);
    if (!pRes.error && Array.isArray(pRes.data)) setPlanReqs(pRes.data as PlanReqRow[]);
    if (!rateRes.error && Array.isArray(rateRes.data)) setPricing(rateRes.data as AdPricingRow[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (id: string, call: () => Promise<{ error: { message: string } | null }>) => {
    setBusyId(id);
    setNotice(null);
    try {
      const { error } = await call();
      if (error) setNotice(error.message);
      else await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  if (campaigns.length === 0 && planReqs.length === 0 && pricing.length === 0) return null;

  return (
    <SectionCard mode={mode} style={styles.card}>
      <Text style={[styles.title, { color: surface.textPrimary }]}>{t.amAdsAndPlansTitle}</Text>
      {notice ? <Text style={styles.errText}>{notice}</Text> : null}

      {planReqs.map((r) => (
        <View key={r.id} style={styles.rowBlock}>
          <Text style={[styles.itemTitle, { color: surface.textPrimary }]}>
            {t.amPlanReqFmt
              .replace('{plan}', r.plan_key.toUpperCase())
              .replace('{months}', String(r.term_months))
              .replace('{store}', r.store_id.slice(0, 8))}
          </Text>
          <Pressable
            onPress={() =>
              void act(r.id, async () =>
                supabase.rpc('activate_seller_plan', { p_request_id: r.id, p_price_paise: null }),
              )
            }
            disabled={busyId !== null}
            accessibilityState={{ disabled: busyId !== null }}
            accessibilityRole="button"
            accessibilityLabel={`${t.amActivatePlanBtn} — ${r.plan_key.toUpperCase()}`}
            style={styles.goldBtn}
          >
            <Text style={styles.goldBtnText}>{t.amActivatePlanBtn}</Text>
          </Pressable>
        </View>
      ))}

      {campaigns.map((c) => {
        const canReview = c.status === 'pending_review' || c.status === 'approved';
        const adTitle = c.headline || c.keyword || c.placement_type;
        return (
          <View key={c.id} style={styles.rowBlock}>
            <View style={styles.headRow}>
              <Text style={[styles.itemTitle, { color: surface.textPrimary }]}>{adTitle}</Text>
              <StatusChip
                mode={mode}
                label={c.status.toUpperCase()}
                tone={
                  c.status === 'active' ? 'success' : c.status === 'paused' ? 'warning' : 'info'
                }
              />
            </View>
            <Text style={[styles.meta, { color: surface.textMuted }]}>
              {t.amCampaignMetaFmt
                .replace('{type}', c.placement_type)
                .replace('{days}', String(c.days))
                .replace('{pay}', c.payment_status)}
            </Text>
            <View style={styles.actions}>
              {canReview ? (
                <>
                  <Pressable
                    onPress={() =>
                      void act(c.id, async () =>
                        supabase.rpc('review_ad_booking', {
                          p_campaign_id: c.id,
                          p_approve: true,
                          p_note: 'admin_console_approved',
                        }),
                      )
                    }
                    disabled={busyId !== null}
                    accessibilityState={{ disabled: busyId !== null }}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.amApproveAdBtn} — ${adTitle}`}
                    style={styles.goldBtn}
                  >
                    <Text style={styles.goldBtnText}>{t.amApproveAdBtn}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      void act(c.id, async () =>
                        supabase.rpc('review_ad_booking', {
                          p_campaign_id: c.id,
                          p_approve: false,
                          p_note: 'admin_console_rejected',
                        }),
                      )
                    }
                    disabled={busyId !== null}
                    accessibilityState={{ disabled: busyId !== null }}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.amRejectAdBtn} — ${adTitle}`}
                    style={styles.failBtn}
                  >
                    <Text style={styles.failText}>{t.amRejectAdBtn}</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  onPress={() =>
                    void act(c.id, async () =>
                      supabase.rpc('set_ad_campaign_status', {
                        p_campaign_id: c.id,
                        p_status: c.status === 'paused' ? 'active' : 'paused',
                        p_note: 'admin_merchants_toggled',
                      }),
                    )
                  }
                  disabled={busyId !== null}
                  accessibilityState={{ disabled: busyId !== null }}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.status === 'paused' ? t.amApproveAdBtn : t.amPauseAdBtn} — ${adTitle}`}
                  style={styles.goldBtn}
                >
                  <Text style={styles.goldBtnText}>
                    {c.status === 'paused' ? t.amApproveAdBtn : t.amPauseAdBtn}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}

      {pricing.slice(0, 5).map((p) => {
        const draft = priceInputs[p.pricing_key] ?? String(Math.round(p.price_paise / 100));
        return (
          <View key={p.pricing_key} style={styles.priceRow}>
            <Text style={[styles.meta, { color: surface.textSecondary, flex: 1 }]}>
              {p.pricing_key} ({formatPaise(p.price_paise)})
            </Text>
            <TextInput
              style={[
                styles.rateInput,
                { color: surface.textPrimary, borderColor: surface.border },
              ]}
              value={draft}
              onChangeText={(v) => setPriceInputs((m) => ({ ...m, [p.pricing_key]: v }))}
              keyboardType="number-pad"
            />
            <Pressable
              onPress={() =>
                void act(p.pricing_key, async () =>
                  supabase.rpc('upsert_ad_pricing', {
                    p_pricing_key: p.pricing_key,
                    p_price_paise: Math.max(100, Math.round(Number(draft) * 100)),
                  }),
                )
              }
              disabled={busyId !== null}
              accessibilityState={{ disabled: busyId !== null }}
              accessibilityRole="button"
              accessibilityLabel={`${t.amUpdatePriceBtn} — ${p.pricing_key}`}
              style={styles.goldBtn}
            >
              <Text style={styles.goldBtnText}>{t.amUpdatePriceBtn}</Text>
            </Pressable>
          </View>
        );
      })}
    </SectionCard>
  );
};

const styles = StyleSheet.create({
  card: { gap: SPACING.xs },
  title: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  rowBlock: {
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
    paddingTop: SPACING.xs,
    gap: 6,
  },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  itemTitle: { ...TYPOGRAPHY.bodySm, fontWeight: '700', flex: 1 },
  meta: { ...TYPOGRAPHY.captionMin },
  actions: { flexDirection: 'row', gap: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  rateInput: {
    width: 72,
    minHeight: TOUCH_TARGETS.minSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 8,
    ...TYPOGRAPHY.captionMin,
  },
  goldBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  goldBtnText: { ...TYPOGRAPHY.captionMin, color: BRAND_COLORS.charcoalBlack, fontWeight: '900' },
  failBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: STATUS_COLORS.errorBgDark,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  failText: { ...TYPOGRAPHY.captionMin, color: STATUS_COLORS.errorBright, fontWeight: '800' },
  errText: { ...TYPOGRAPHY.captionMin, color: STATUS_COLORS.errorBright, fontWeight: '700' },
});
