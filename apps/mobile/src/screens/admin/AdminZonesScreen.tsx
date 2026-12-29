import { useNavigation } from '@react-navigation/native';
/**
 * AdminZonesScreen — REAL geofence view (Wave-A).
 * Makrana service zones: radius, delivery fee, free threshold, service hours.
 *
 * The zone rows are read-only: a radius or a fee is changed in SQL, audited there.
 * The one write on this screen is the kill-switch panel, and it is not an exception
 * to that rule — it calls an admin-gated endpoint which calls the one function that
 * owns the write, and every flip lands in `audit_logs` with its reason.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { ScreenHeader, SectionCard, StatusChip, type ChromeMode } from '@/components/Chrome';
import { formatPaise } from '@zaff-it/shared/money';
import { getTranslation } from '@/i18n';
import { KillSwitchPanel } from '@/features/admin/components/KillSwitchPanel';
import {
  AdminZoneEditorCard,
  type EditableZoneValues,
} from '@/features/admin/components/AdminZoneEditorCard';

type ZoneRow = {
  id: string;
  code: string;
  name: string | null;
  city: string | null;
  center_lat: number | null;
  center_lng: number | null;
  radius_meters: number | null;
  base_delivery_fee_paise: number | null;
  free_delivery_threshold_paise: number | null;
  launch_free_delivery: boolean | null;
  service_open_time: string | null;
  service_close_time: string | null;
  night_close_time: string | null;
  is_active: boolean | null;
};

const fmtTime = (t: string | null): string => {
  if (t === null) return '—';
  const parts = t.split(':');
  return `${parts[0]}:${parts[1] ?? '00'}`;
};

export const AdminZonesScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const colorScheme = useAppStore((s) => s.colorScheme);
  const t = getTranslation(useAppStore((s) => s.language));
  const mode: ChromeMode = colorScheme;
  const surface = colorScheme === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;

  const [load, setLoad] = useState<'idle' | 'loading' | 'error'>('idle');
  const [zones, setZones] = useState<ZoneRow[]>([]);
  const [editingZone, setEditingZone] = useState<EditableZoneValues | null>(null);

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setLoad('loading');
    try {
      const { data, error } = await supabase
        .from('service_zones')
        .select(
          'id, code, name, city, center_lat, center_lng, radius_meters, base_delivery_fee_paise, free_delivery_threshold_paise, launch_free_delivery, service_open_time, service_close_time, night_close_time, is_active',
        )
        .order('code');
      if (error !== null) {
        setLoad('error');
        return;
      }
      setZones((data ?? []) as unknown as ZoneRow[]);
      setLoad('idle');
    } catch {
      setLoad('error');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScreenHeader
        mode={mode}
        title="Geofence Zones"
        subtitle={`${zones.length} service zones · Makrana & expansion`}
        onBack={() => navigation.goBack()}
        right={
          <Pressable
            onPress={() =>
              setEditingZone({
                code: '',
                name: '',
                city: 'Makrana',
                centerLat: '27.0418',
                centerLng: '74.7186',
                radiusMeters: '5000',
                baseFeePaise: '1500',
                freeThresholdPaise: '29900',
                isActive: true,
              })
            }
            accessibilityRole="button"
            accessibilityLabel={t.opsZoneAddBtn}
            style={{
              paddingHorizontal: 10,
              minHeight: 36,
              borderRadius: RADII.md,
              backgroundColor: BRAND_COLORS.goldenYellow,
              justifyContent: 'center',
            }}
            hitSlop={8}
          >
            <Text
              style={{
                ...TYPOGRAPHY.captionMin,
                color: BRAND_COLORS.charcoalBlack,
                fontWeight: '900',
              }}
            >
              + {t.opsZoneAddBtn}
            </Text>
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <AdminZoneEditorCard
          mode={mode}
          t={t}
          editing={editingZone}
          onCancel={() => setEditingZone(null)}
          onSaved={() => {
            setEditingZone(null);
            void loadData();
          }}
        />
        {load === 'error' ? (
          <Pressable
            onPress={() => void loadData()}
            accessibilityRole="button"
            accessibilityLabel={t.a11yRetryZones}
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
          <Text style={[styles.loadingText, { color: surface.textMuted }]}>Loading zones…</Text>
        ) : null}
        <KillSwitchPanel mode={mode} zones={zones.map((z) => ({ id: z.id, code: z.code }))} t={t} />
        {zones.map((z) => (
          <SectionCard mode={mode} key={z.id} style={styles.zoneCard}>
            <View style={styles.zoneTop}>
              <View style={styles.zoneCodeBadge}>
                <Ionicons name="navigate" size={14} color={BRAND_COLORS.charcoalBlack} />
                <Text style={styles.zoneCodeText}>{z.code}</Text>
              </View>
              <View style={styles.zoneChips}>
                {z.launch_free_delivery === true ? (
                  <StatusChip mode={mode} label="LAUNCH FREE" tone="gold" />
                ) : null}
                <StatusChip
                  mode={mode}
                  label={z.is_active === false ? 'DARK' : 'LIVE'}
                  tone={z.is_active === false ? 'warning' : 'success'}
                />
                <Pressable
                  onPress={() =>
                    setEditingZone({
                      code: z.code,
                      name: z.name ?? '',
                      city: z.city ?? 'Makrana',
                      centerLat: String(z.center_lat ?? '27.0418'),
                      centerLng: String(z.center_lng ?? '74.7186'),
                      radiusMeters: String(z.radius_meters ?? 5000),
                      baseFeePaise: String(z.base_delivery_fee_paise ?? 1500),
                      freeThresholdPaise: String(z.free_delivery_threshold_paise ?? 29900),
                      isActive: z.is_active !== false,
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${t.opsZoneEditBtn} ${z.code}`}
                  hitSlop={8}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: RADII.sm,
                    backgroundColor: surface.surface2,
                  }}
                >
                  <Text
                    style={{
                      ...TYPOGRAPHY.captionMin,
                      color: surface.textPrimary,
                      fontWeight: '700',
                    }}
                  >
                    {t.opsZoneEditBtn}
                  </Text>
                </Pressable>
              </View>
            </View>
            <Text style={[styles.zoneName, { color: surface.textPrimary }]}>
              {z.name ?? 'Zone'} · {z.city ?? 'Makrana'}
            </Text>
            <View style={styles.zoneStats}>
              <View style={[styles.zoneStat, { backgroundColor: surface.surface2 }]}>
                <Text style={[styles.zoneStatValue, { color: surface.textPrimary }]}>
                  {z.radius_meters === null ? '—' : `${(z.radius_meters / 1000).toFixed(1)} km`}
                </Text>
                <Text style={[styles.zoneStatLabel, { color: surface.textMuted }]}>radius</Text>
              </View>
              <View style={[styles.zoneStat, { backgroundColor: surface.surface2 }]}>
                <Text style={[styles.zoneStatValue, { color: surface.textPrimary }]}>
                  {z.base_delivery_fee_paise === null
                    ? '—'
                    : formatPaise(z.base_delivery_fee_paise)}
                </Text>
                <Text style={[styles.zoneStatLabel, { color: surface.textMuted }]}>base fee</Text>
              </View>
              <View style={[styles.zoneStat, { backgroundColor: surface.surface2 }]}>
                <Text style={[styles.zoneStatValue, { color: surface.textPrimary }]}>
                  {z.free_delivery_threshold_paise === null
                    ? '—'
                    : formatPaise(z.free_delivery_threshold_paise)}
                </Text>
                <Text style={[styles.zoneStatLabel, { color: surface.textMuted }]}>free above</Text>
              </View>
              <View style={[styles.zoneStat, { backgroundColor: surface.surface2 }]}>
                <Text style={[styles.zoneStatValue, { color: surface.textPrimary }]}>
                  {fmtTime(z.service_open_time)}–
                  {fmtTime(z.night_close_time ?? z.service_close_time)}
                </Text>
                <Text style={[styles.zoneStatLabel, { color: surface.textMuted }]}>hours IST</Text>
              </View>
            </View>
          </SectionCard>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  retryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
  },
  retryText: {
    ...TYPOGRAPHY.bodyMd,
    fontWeight: '600',
  },
  loadingText: {
    ...TYPOGRAPHY.bodySm,
  },
  zoneCard: {
    gap: SPACING.sm,
  },
  zoneTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  zoneCodeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  zoneCodeText: {
    ...TYPOGRAPHY.captionMin,
    color: BRAND_COLORS.charcoalBlack,
    fontWeight: '900',
  },
  zoneChips: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  zoneName: {
    ...TYPOGRAPHY.titleMd,
    fontWeight: '800',
  },
  zoneStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  zoneStat: {
    flex: 1,
    minWidth: 76,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.xs,
    alignItems: 'center',
    gap: 1,
  },
  zoneStatValue: {
    ...TYPOGRAPHY.labelMd,
  },
  zoneStatLabel: {
    ...TYPOGRAPHY.captionMin,
    fontSize: 11,
  },
});
