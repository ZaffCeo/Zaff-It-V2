/**
 * ReUse reports queue — the admin side of `reuse_reports` (migration 252).
 *
 * A customer flags a listing ("already sold", "wrong photo", "phone does not
 * ring", "looks like a scam"). This panel lists the open reports, newest first,
 * and gives the reviewer two decisions:
 *
 *   - Keep listing  → close the report; the listing stays live.
 *   - Remove listing → close the report and close the listing, which hides it
 *     from the public shelf (178's read policy only shows `active` rows).
 *
 * Both calls are SECURITY DEFINER RPCs that re-check `is_admin()` in Postgres;
 * this panel is only a caller. It renders inside AdminApprovalsScreen's scroll
 * view, so it owns no ScrollView of its own.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { getTranslation, type TranslationDictionary } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
  brandAlpha,
} from '@zaff-it/shared/tokens';

type ReportRow = {
  id: string;
  listing_id: string;
  listing_title: string;
  listing_status: string;
  reason: string;
  note: string | null;
  status: string;
  created_at: string;
};

type Props = {
  /** Bumped by the parent's pull-to-refresh to reload the queue. */
  refreshToken: number;
  onToast: (message: string) => void;
};

function reasonLabel(reason: string, t: TranslationDictionary): string {
  switch (reason) {
    case 'sold':
      return t.reuseReportSold;
    case 'wrong_photo':
      return t.reuseReportWrongPhoto;
    case 'no_answer':
      return t.reuseReportNoAnswer;
    case 'scam':
      return t.reuseReportScam;
    default:
      return reason;
  }
}

const timeAgo = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h`;
  return `${Math.floor(mins / 1440)}d`;
};

export const ReuseReportsQueue: React.FC<Props> = ({ refreshToken, onToast }) => {
  const language = useAppStore((s) => s.language);
  const t = useMemo(() => getTranslation(language), [language]);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setFailed(true);
      setLoading(false);
      return;
    }
    setFailed(false);
    try {
      const { data, error } = await supabase.rpc('admin_list_reuse_reports', {
        p_status: 'open',
      });
      if (error) throw new Error(error.message);
      setRows((Array.isArray(data) ? data : []) as ReportRow[]);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const decide = useCallback(
    async (row: ReportRow, decision: 'keep' | 'remove') => {
      if (busyId) return;
      setBusyId(row.id);
      try {
        const { data, error } = await supabase.rpc('admin_resolve_reuse_report', {
          p_report_id: row.id,
          p_decision: decision,
        });
        if (error) throw new Error(error.message);
        const res = (data ?? {}) as { ok?: boolean };
        if (!res.ok) throw new Error('Decision failed');
        onToast(decision === 'remove' ? t.reuseReportsRemoved : t.reuseReportsKept);
        setRows((prev) => prev.filter((r) => r.id !== row.id));
      } catch {
        onToast(t.reuseReportsActionFailed);
      } finally {
        setBusyId(null);
      }
    },
    [busyId, onToast, t.reuseReportsActionFailed, t.reuseReportsKept, t.reuseReportsRemoved],
  );

  if (loading) {
    return (
      <View style={styles.stateBox}>
        <ActivityIndicator color={BRAND_COLORS.goldenYellow} />
      </View>
    );
  }

  if (failed) {
    return (
      <View style={styles.stateBox}>
        <Ionicons name="cloud-offline-outline" size={28} color={SURFACE_DARK.textMuted} />
        <Text style={styles.stateText}>{t.reuseReportsFailed}</Text>
      </View>
    );
  }

  if (rows.length === 0) {
    return (
      <View style={styles.stateBox}>
        <Ionicons
          name="checkmark-done-circle-outline"
          size={30}
          color={BRAND_COLORS.goldenYellow}
        />
        <Text style={styles.stateText}>{t.reuseReportsEmpty}</Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {rows.map((row) => {
        const busy = busyId !== null;
        return (
          <View key={row.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.iconBox}>
                <Ionicons name="flag-outline" size={16} color={BRAND_COLORS.goldenYellow} />
              </View>
              <View style={styles.cardMeta}>
                <Text style={styles.title} numberOfLines={1}>
                  {row.listing_title}
                </Text>
                <Text style={styles.sub}>
                  {row.listing_status} · {timeAgo(row.created_at)}
                </Text>
              </View>
            </View>

            <View style={styles.chipRow}>
              <View style={styles.chip}>
                <Text style={styles.chipText}>{reasonLabel(row.reason, t)}</Text>
              </View>
            </View>

            {row.note ? (
              <Text style={styles.note} numberOfLines={3}>
                “{row.note}”
              </Text>
            ) : null}

            <View style={styles.actionRow}>
              <Pressable
                disabled={busy}
                accessibilityState={{ disabled: busy, busy: busy }}
                onPress={() => void decide(row, 'keep')}
                accessibilityRole="button"
                accessibilityLabel={t.reuseReportsKeep}
                style={[styles.actionBtn, styles.keepBtn, busy && styles.busy]}
              >
                <Ionicons name="checkmark" size={16} color={BRAND_COLORS.goldenYellow} />
                <Text style={styles.keepText}>{t.reuseReportsKeep}</Text>
              </Pressable>
              <Pressable
                disabled={busy}
                accessibilityState={{ disabled: busy, busy: busy }}
                onPress={() => void decide(row, 'remove')}
                accessibilityRole="button"
                accessibilityLabel={t.reuseReportsRemove}
                style={[styles.actionBtn, styles.removeBtn, busy && styles.busy]}
              >
                <Ionicons name="close" size={16} color={SURFACE_DARK.textPrimary} />
                <Text style={styles.removeText}>{t.reuseReportsRemove}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  list: { gap: SPACING.sm },
  stateBox: { alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.xl },
  stateText: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textMuted, textAlign: 'center' },
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: brandAlpha(0.18),
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brandAlpha(0.12),
  },
  cardMeta: { flex: 1 },
  title: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  sub: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted, marginTop: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    backgroundColor: brandAlpha(0.1),
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipText: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textPrimary },
  note: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  actionRow: { flexDirection: 'row', gap: SPACING.sm },
  actionBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  keepBtn: { borderWidth: 1, borderColor: BRAND_COLORS.goldenYellow },
  keepText: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.brandOnDark },
  removeBtn: { backgroundColor: brandAlpha(0.16) },
  removeText: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textPrimary },
  busy: { opacity: 0.5 },
});
