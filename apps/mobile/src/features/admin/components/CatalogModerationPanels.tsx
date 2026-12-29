import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { TranslationDictionary } from '@/i18n';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

interface BarcodeProposalRow {
  id: string;
  barcode: string;
  external_name: string | null;
  external_brand: string | null;
  quantity: string | null;
  source: string;
}

interface MissingHsnRow {
  product_id: string;
  sku: string;
  name: string;
  gst_bps: number;
  category: string | null;
}

export const CatalogModerationPanels: React.FC<{ t: TranslationDictionary }> = ({ t }) => {
  const [proposals, setProposals] = useState<BarcodeProposalRow[]>([]);
  const [hsnRows, setHsnRows] = useState<MissingHsnRow[]>([]);
  const [skuInput, setSkuInput] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const [pRes, hRes] = await Promise.all([
      supabase
        .from('catalogue_barcode_proposals')
        .select('id, barcode, external_name, external_brand, quantity, source')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(20),
      supabase.rpc('products_needing_hsn', { p_limit: 20 }),
    ]);
    if (!pRes.error && Array.isArray(pRes.data)) setProposals(pRes.data as BarcodeProposalRow[]);
    if (!hRes.error && Array.isArray(hRes.data)) setHsnRows(hRes.data as MissingHsnRow[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decideBarcode = async (id: string, decision: 'apply' | 'reject') => {
    setBusyId(id);
    setNotice(null);
    try {
      const sku = (skuInput[id] ?? '').trim();
      const { error } = await supabase.rpc('admin_decide_barcode_proposal', {
        p_id: id,
        p_decision: decision,
        p_sku: decision === 'apply' ? sku : null,
        p_note: decision === 'reject' ? 'Rejected in catalog review' : null,
      });
      if (error) setNotice(error.message);
      else await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  if (proposals.length === 0 && hsnRows.length === 0) return null;

  return (
    <View style={styles.wrap}>
      {proposals.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {t.crBarcodeQueueTitle} ({proposals.length})
          </Text>
          {notice ? <Text style={styles.errText}>{notice}</Text> : null}
          {proposals.map((p) => {
            const skuVal = skuInput[p.id] ?? '';
            return (
              <View key={p.id} style={styles.card}>
                <Text style={styles.itemTitle}>
                  {[p.external_brand, p.external_name].filter(Boolean).join(' ') || p.barcode}
                </Text>
                <Text style={styles.meta}>
                  EAN {p.barcode} · {p.quantity ?? '—'} · {p.source}
                </Text>
                <View style={styles.row}>
                  <TextInput
                    style={styles.skuInput}
                    value={skuVal}
                    onChangeText={(v) => setSkuInput((m) => ({ ...m, [p.id]: v }))}
                    placeholder={t.crMasterSkuHint}
                    placeholderTextColor={SURFACE_DARK.textMuted}
                  />
                  <Pressable
                    onPress={() => void decideBarcode(p.id, 'apply')}
                    disabled={busyId !== null || !skuVal.trim()}
                    accessibilityState={{ disabled: busyId !== null || !skuVal.trim() }}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.crApplyBarcodeBtn} — ${p.barcode}`}
                    style={styles.applyBtn}
                  >
                    <Text style={styles.applyText}>{t.crApplyBarcodeBtn}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void decideBarcode(p.id, 'reject')}
                    disabled={busyId !== null}
                    accessibilityState={{ disabled: busyId !== null }}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.crRejectBarcodeBtn} — ${p.barcode}`}
                    style={styles.rejectBtn}
                  >
                    <Text style={styles.rejectText}>{t.crRejectBarcodeBtn}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {hsnRows.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {t.crHsnAuditTitle} ({hsnRows.length})
          </Text>
          {hsnRows.slice(0, 10).map((h) => (
            <View key={h.product_id} style={styles.hsnRow}>
              <Text style={styles.hsnName} numberOfLines={1}>
                {h.name}
              </Text>
              <Text style={styles.meta}>
                {t.crHsnGstFmt
                  .replace('{sku}', h.sku)
                  .replace('{rate}', (h.gst_bps / 100).toFixed(0))}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.md, marginTop: SPACING.md },
  section: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  sectionTitle: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary, fontWeight: '800' },
  card: {
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
    paddingTop: SPACING.xs,
    gap: 6,
  },
  itemTitle: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textPrimary, fontWeight: '700' },
  meta: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  skuInput: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    borderRadius: RADII.md,
    paddingHorizontal: 8,
    color: SURFACE_DARK.textPrimary,
    ...TYPOGRAPHY.captionMin,
  },
  applyBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  applyText: { ...TYPOGRAPHY.captionMin, color: BRAND_COLORS.charcoalBlack, fontWeight: '900' },
  rejectBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: STATUS_COLORS.errorBgDark,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  rejectText: { ...TYPOGRAPHY.captionMin, color: STATUS_COLORS.errorBright, fontWeight: '800' },
  hsnRow: {
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
    paddingTop: 6,
    gap: 2,
  },
  hsnName: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textPrimary },
  errText: { ...TYPOGRAPHY.captionMin, color: STATUS_COLORS.errorBright, fontWeight: '700' },
});
