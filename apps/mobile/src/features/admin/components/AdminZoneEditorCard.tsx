import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { supabase } from '@/core/api/supabase';
import { SectionCard, type ChromeMode } from '@/components/Chrome';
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

export interface EditableZoneValues {
  code: string;
  name: string;
  city: string;
  centerLat: string;
  centerLng: string;
  radiusMeters: string;
  baseFeePaise: string;
  freeThresholdPaise: string;
  isActive: boolean;
}

interface Props {
  mode: ChromeMode;
  t: TranslationDictionary;
  editing: EditableZoneValues | null;
  onCancel: () => void;
  onSaved: () => void;
}

export const AdminZoneEditorCard: React.FC<Props> = ({ mode, t, editing, onCancel, onSaved }) => {
  const surface = mode === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Makrana');
  const [lat, setLat] = useState('27.0418');
  const [lng, setLng] = useState('74.7186');
  const [radiusMeters, setRadiusMeters] = useState('5000');
  const [baseFee, setBaseFee] = useState('1500');
  const [freeThreshold, setFreeThreshold] = useState('29900');
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!editing) return;
    setCode(editing.code);
    setName(editing.name);
    setCity(editing.city);
    setLat(editing.centerLat);
    setLng(editing.centerLng);
    setRadiusMeters(editing.radiusMeters);
    setBaseFee(editing.baseFeePaise);
    setFreeThreshold(editing.freeThresholdPaise);
    setIsActive(editing.isActive);
    setStatus(null);
  }, [editing]);

  if (!editing) return null;

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const { error } = await supabase.rpc('admin_upsert_zone', {
        p_code: code.trim(),
        p_name: name.trim(),
        p_city: city.trim(),
        p_center_lat: Number(lat),
        p_center_lng: Number(lng),
        p_radius_meters: Math.trunc(Number(radiusMeters)),
        p_base_delivery_fee_paise: baseFee.trim() ? Math.trunc(Number(baseFee)) : null,
        p_free_delivery_threshold_paise: freeThreshold.trim()
          ? Math.trunc(Number(freeThreshold))
          : null,
        p_state: 'Rajasthan',
        p_geojson_polygon: null,
        p_is_active: isActive,
      });
      if (error) {
        setStatus({ ok: false, text: error.message || t.opsSaveFailed });
        return;
      }
      setStatus({ ok: true, text: t.opsZoneSaveSuccess });
      onSaved();
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : t.opsSaveFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard mode={mode} style={styles.card}>
      <Text style={[styles.title, { color: surface.textPrimary }]}>
        {editing.code ? `${t.opsZoneEditBtn} ${editing.code}` : t.opsZoneAddBtn}
      </Text>
      <View style={styles.row}>
        <TextInput
          style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          value={code}
          onChangeText={setCode}
          placeholder={t.opsZoneCodeHint}
          placeholderTextColor={surface.textMuted}
          autoCapitalize="characters"
        />
        <TextInput
          style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          value={city}
          onChangeText={setCity}
          placeholder="City"
          placeholderTextColor={surface.textMuted}
        />
      </View>
      <TextInput
        style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
        value={name}
        onChangeText={setName}
        placeholder={t.opsZoneNameHint}
        placeholderTextColor={surface.textMuted}
      />
      <View style={styles.row}>
        <TextInput
          style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          value={lat}
          onChangeText={setLat}
          keyboardType="decimal-pad"
          placeholder="Lat"
          placeholderTextColor={surface.textMuted}
        />
        <TextInput
          style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          value={lng}
          onChangeText={setLng}
          keyboardType="decimal-pad"
          placeholder="Lng"
          placeholderTextColor={surface.textMuted}
        />
        <TextInput
          style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          value={radiusMeters}
          onChangeText={setRadiusMeters}
          keyboardType="number-pad"
          placeholder={t.opsZoneRadiusHint}
          placeholderTextColor={surface.textMuted}
        />
      </View>
      <View style={styles.row}>
        <TextInput
          style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          value={baseFee}
          onChangeText={setBaseFee}
          keyboardType="number-pad"
          placeholder={t.opsZoneBaseFeeHint}
          placeholderTextColor={surface.textMuted}
        />
        <TextInput
          style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          value={freeThreshold}
          onChangeText={setFreeThreshold}
          keyboardType="number-pad"
          placeholder={t.opsZoneFreeHint}
          placeholderTextColor={surface.textMuted}
        />
      </View>
      <View style={styles.switchRow}>
        <Text style={[styles.switchLabel, { color: surface.textSecondary }]}>
          {isActive ? 'LIVE' : 'DARK'}
        </Text>
        <Switch value={isActive} onValueChange={setIsActive} />
      </View>
      {status ? (
        <Text
          style={[
            styles.statusText,
            { color: status.ok ? STATUS_COLORS.successBright : STATUS_COLORS.errorBright },
          ]}
        >
          {status.text}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel={t.cancelBtn}
          style={styles.cancelBtn}
        >
          <Text style={[styles.cancelText, { color: surface.textPrimary }]}>{t.cancelBtn}</Text>
        </Pressable>
        <Pressable
          onPress={() => void save()}
          disabled={busy}
          accessibilityState={{ disabled: busy, busy }}
          accessibilityRole="button"
          accessibilityLabel={t.reuseSaveItem}
          style={styles.saveBtn}
        >
          <Text style={styles.saveText}>{t.reuseSaveItem}</Text>
        </Pressable>
      </View>
    </SectionCard>
  );
};

const styles = StyleSheet.create({
  card: { gap: SPACING.xs },
  title: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  row: { flexDirection: 'row', gap: SPACING.xs },
  input: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    ...TYPOGRAPHY.bodySm,
  },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  switchLabel: { ...TYPOGRAPHY.labelMd, fontWeight: '700' },
  statusText: { ...TYPOGRAPHY.captionMin, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
  },
  cancelText: { ...TYPOGRAPHY.labelMd, fontWeight: '700' },
  saveBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  saveText: { ...TYPOGRAPHY.labelMd, color: BRAND_COLORS.charcoalBlack, fontWeight: '900' },
});
