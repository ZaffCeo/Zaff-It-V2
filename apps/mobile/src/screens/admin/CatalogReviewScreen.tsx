import React, { useCallback, useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import {
  Pressable,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  brandAlpha,
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { ConfirmSheet, ScreenEmptyState, ScreenErrorState, ScreenSkeleton } from '@/shared/ui';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { CatalogModerationPanels } from '@/features/admin/components/CatalogModerationPanels';

/**
 * Admin Catalog Review — closes the catalog autonomy loop.
 * Lists products the ingest worker flagged as `needs_review` and lets an
 * admin approve (→ admin_verified + auto ZP-ID) or reject them.
 * Access is RLS-guarded: catalog_review_queue is security_invoker and only
 * admins see non-active products; approve_catalog_product re-checks is_admin().
 */

type ReviewRow = {
  id: string;
  zaff_product_id: string | null;
  name: string;
  brand: string | null;
  barcode: string | null;
  image_url: string | null;
  source_system: string | null;
  unit_label: string | null;
  created_at: string;
};

type LoadState = 'loading' | 'ready' | 'empty' | 'error';

const SOURCE_LABELS: Record<string, string> = {
  open_food_facts: 'Open Food Facts',
  wikimedia_commons: 'Wikimedia Commons',
  seller: 'Seller',
};

export const CatalogReviewScreen: React.FC = () => {
  const t = getTranslation(useAppStore((s) => s.language));
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<any>();
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDecision, setPendingDecision] = useState<{
    row: ReviewRow;
    decision: 'approve' | 'reject';
  } | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setState('error');
      return;
    }
    setState((prev) => (prev === 'ready' ? prev : 'loading'));
    const { data, error } = await supabase
      .from('catalog_review_queue')
      .select(
        'id, zaff_product_id, name, brand, barcode, image_url, source_system, unit_label, created_at',
      )
      .order('created_at', { ascending: true })
      .limit(50);

    if (error) {
      setState('error');
      return;
    }
    setRows((data ?? []) as ReviewRow[]);
    setState((data ?? []).length ? 'ready' : 'empty');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmDecision = useCallback(async () => {
    if (!pendingDecision) return;
    const { row, decision } = pendingDecision;
    setBusyId(row.id);
    setNotice(null);
    const { error } = await supabase.rpc('approve_catalog_product', {
      p_product_id: row.id,
      p_decision: decision,
      p_note:
        decision === 'approve'
          ? 'admin approved via catalog review'
          : 'admin rejected via catalog review',
    });
    setBusyId(null);
    setPendingDecision(null);
    if (error) {
      setNotice({ tone: 'danger', text: error.message || t.adminCatActionFailed });
      return;
    }
    setRows((prev) => {
      const next = prev.filter((r) => r.id !== row.id);
      if (next.length === 0) setState('empty');
      return next;
    });
    if (decision === 'approve') {
      setNotice({ tone: 'success', text: `${row.name} · ${t.adminCatLiveNotice}` });
    }
  }, [pendingDecision, t.adminCatActionFailed, t.adminCatLiveNotice]);

  const handleBulkApprove = useCallback(async () => {
    if (rows.length === 0 || bulkBusy || busyId !== null) return;
    if (!isSupabaseConfigured()) {
      const count = rows.length;
      setRows([]);
      setNotice({ tone: 'success', text: `${count} · ${t.adminCatLiveNotice}` });
      return;
    }
    setBulkBusy(true);
    setNotice(null);
    const { data, error } = await supabase.rpc('approve_catalog_products', {
      p_ids: rows.map((r) => r.id),
      p_decision: 'approve',
      p_note: 'catalog_review_bulk_approved',
    });
    setBulkBusy(false);
    if (error) {
      setNotice({ tone: 'danger', text: error.message || t.adminCatActionFailed });
      return;
    }
    const summaryRow = Array.isArray(data)
      ? (data[0] as { decided?: number; failed?: number } | undefined)
      : (data as { decided?: number; failed?: number } | null);
    const decidedCount = Number(summaryRow?.decided ?? rows.length);
    setNotice({ tone: 'success', text: `${decidedCount} · ${t.adminCatLiveNotice}` });
    await load();
  }, [bulkBusy, busyId, load, rows, t.adminCatActionFailed, t.adminCatLiveNotice]);

  const renderRow = (row: ReviewRow) => {
    const busy = busyId === row.id;
    return (
      <View key={row.id} style={styles.card}>
        <View style={styles.cardTop}>
          {row.image_url ? (
            <Image source={{ uri: row.image_url }} style={styles.thumb} resizeMode="cover" />
          ) : (
            <View style={[styles.thumb, styles.thumbPlaceholder]}>
              <Ionicons name="image-outline" size={22} color={SURFACE_DARK.textMuted} />
            </View>
          )}
          <View style={styles.cardMeta}>
            <Text style={styles.name} numberOfLines={2}>
              {row.name}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {[row.brand, row.unit_label].filter(Boolean).join(' · ') || '—'}
            </Text>
            <View style={styles.chipRow}>
              <View style={styles.chip}>
                <Text style={styles.chipText}>
                  {SOURCE_LABELS[row.source_system ?? ''] ?? row.source_system ?? 'unknown'}
                </Text>
              </View>
              {row.barcode ? (
                <View style={[styles.chip, styles.chipAlt]}>
                  <Text style={styles.chipText} numberOfLines={1}>
                    {row.barcode}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
        <View style={styles.actionRow}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.btn, styles.btnApprove, busy && styles.btnBusy]}
            disabled={busy}
            accessibilityState={{ disabled: busy, busy: busy }}
            onPress={() => setPendingDecision({ row, decision: 'approve' })}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Approve {x0}', language, { x0: row.name })}
          >
            <Ionicons name="checkmark-circle" size={18} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.btnApproveText}>{t.adminCatApproveBtn}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.btn, styles.btnReject, busy && styles.btnBusy]}
            disabled={busy}
            accessibilityState={{ disabled: busy, busy: busy }}
            onPress={() => setPendingDecision({ row, decision: 'reject' })}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Reject {x0}', language, { x0: row.name })}
          >
            <Ionicons name="close-circle" size={18} color={STATUS_COLORS.errorBright} />
            <Text style={styles.btnRejectText}>{t.adminCatRejectBtn}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const bottomBarHeight = useBottomBarHeight();

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable
          hitSlop={2}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={20} color={BRAND_COLORS.goldenYellow} />
        </Pressable>
        <View style={styles.headerIcon}>
          <Ionicons name="shield-checkmark" size={20} color={BRAND_COLORS.goldenYellow} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t.crTitle}</Text>
          <Text style={styles.subtitle}>
            Products flagged by the AI worker — approve to issue a Zaff product ID
          </Text>
        </View>
      </View>

      {notice ? (
        <View
          style={{
            marginHorizontal: SPACING.md,
            marginTop: SPACING.sm,
            padding: SPACING.sm,
            borderRadius: RADII.md,
            backgroundColor:
              notice.tone === 'success' ? STATUS_COLORS.successBgDark : STATUS_COLORS.errorBgDark,
          }}
        >
          <Text
            style={{
              ...TYPOGRAPHY.bodySm,
              color:
                notice.tone === 'success' ? STATUS_COLORS.successBright : STATUS_COLORS.errorBright,
            }}
          >
            {notice.text}
          </Text>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={[styles.list, { paddingBottom: bottomBarHeight }]}
        refreshControl={
          <RefreshControl
            refreshing={state === 'loading'}
            onRefresh={load}
            tintColor={BRAND_COLORS.goldenYellow}
          />
        }
      >
        {state === 'loading' ? <ScreenSkeleton rows={3} rowHeight={112} /> : null}
        {state === 'error' ? (
          <ScreenErrorState
            title={t.crLoadFailed}
            body={t.crLoadFailed}
            retryLabel={t.retryBtn}
            onRetry={() => void load()}
            mode="dark"
          />
        ) : null}
        {state === 'empty' ? (
          <ScreenEmptyState
            icon="checkmark-done-circle-outline"
            title={t.crTitle}
            body="Queue clear — no products pending review."
            mode="dark"
          />
        ) : null}
        {state !== 'error' && state !== 'empty' && rows.length > 1 ? (
          <TouchableOpacity
            onPress={() => void handleBulkApprove()}
            disabled={bulkBusy || busyId !== null}
            accessibilityRole="button"
            accessibilityLabel={t.crBulkApproveBtn.replace('{n}', String(rows.length))}
            accessibilityState={{ disabled: bulkBusy || busyId !== null, busy: bulkBusy }}
            style={[styles.btn, styles.btnApprove, (bulkBusy || busyId !== null) && styles.btnBusy]}
          >
            <Text style={styles.btnApproveText}>
              {t.crBulkApproveBtn.replace('{n}', String(rows.length))}
            </Text>
          </TouchableOpacity>
        ) : null}
        {state !== 'error' && state !== 'empty' ? rows.map(renderRow) : null}
        <CatalogModerationPanels t={t} />
      </ScrollView>

      <ConfirmSheet
        visible={pendingDecision !== null}
        mode="dark"
        tone={pendingDecision?.decision === 'approve' ? 'success' : 'danger'}
        title={
          pendingDecision?.decision === 'approve' ? t.adminCatApproveTitle : t.adminCatRejectTitle
        }
        body={
          pendingDecision
            ? `${pendingDecision.row.name}\n\n${
                pendingDecision.decision === 'approve'
                  ? t.adminCatApproveBody
                  : t.adminCatRejectBody
              }`
            : undefined
        }
        confirmLabel={
          pendingDecision?.decision === 'approve' ? t.adminCatApproveBtn : t.adminCatRejectBtn
        }
        cancelLabel={t.cancelBtn}
        closeLabel={t.a11yCloseSheet}
        loading={busyId !== null}
        onConfirm={() => void confirmDecision()}
        onCancel={() => setPendingDecision(null)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SURFACE_DARK.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    backgroundColor: brandAlpha(0.1),
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: brandAlpha(0.12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary },
  subtitle: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted, marginTop: 2 },
  list: { padding: SPACING.md, gap: SPACING.sm, paddingBottom: SPACING.xl },
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: RADII.lg,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: brandAlpha(0.18),
  },
  cardTop: { flexDirection: 'row', gap: SPACING.sm },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  cardMeta: { flex: 1, gap: 2 },
  name: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  sub: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  chipRow: { flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  chip: {
    backgroundColor: brandAlpha(0.1),
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipAlt: { backgroundColor: 'rgba(255,255,255,0.08)' },
  chipText: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.brandOnDark },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  btn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    maxHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  btnApprove: { backgroundColor: BRAND_COLORS.goldenYellow },
  btnReject: {
    backgroundColor: 'rgba(248,113,113,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.35)',
  },
  btnBusy: { opacity: 0.5 },
  btnApproveText: { ...TYPOGRAPHY.labelMd, color: BRAND_COLORS.charcoalBlack },
  btnRejectText: { ...TYPOGRAPHY.labelMd, color: STATUS_COLORS.errorBright },
});
