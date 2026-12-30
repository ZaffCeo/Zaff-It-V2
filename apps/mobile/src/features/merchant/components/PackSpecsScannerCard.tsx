import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { getTranslation } from '@/i18n';
import { confirmPermissionDisclosure } from '@/shared/utils/permissionDisclosure';
import { useAppStore } from '@/store/useAppStore';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

interface Props {
  productId: string;
  productName: string;
  t: ReturnType<typeof getTranslation>;
}

export const PackSpecsScannerCard: React.FC<Props> = ({ productId, productName, t }) => {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const scanPack = async () => {
    if (busy || !isSupabaseConfigured()) return;
    setStatus(null);
    const existing = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (!existing.granted) {
      const ok = await confirmPermissionDisclosure('library', useAppStore.getState().language);
      if (!ok) return;
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      quality: 0.6,
      base64: true,
      exif: false,
      mediaTypes: ['images'],
    });
    if (res.canceled) return;
    const b64 = res.assets?.[0]?.base64 ?? null;
    if (!b64) {
      setStatus({ ok: false, text: t.miPackUnreadable });
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('pack-specs', {
        body: { product_id: productId, image_base64: b64, mime: 'image/jpeg' },
      });
      const payload = (data ?? {}) as { ok?: boolean; saved?: string[]; message?: string };
      if (error || payload.ok !== true) {
        setStatus({ ok: false, text: payload.message || t.miPackUnreadable });
        return;
      }
      const fields = Array.isArray(payload.saved) ? payload.saved.join(', ') : '';
      setStatus({
        ok: true,
        text: t.miPackSaved.replace('{fields}', fields || productName),
      });
    } catch {
      setStatus({ ok: false, text: t.miPackUnreadable });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => void scanPack()}
        disabled={busy}
        accessibilityState={{ disabled: busy, busy }}
        accessibilityRole="button"
        accessibilityLabel={`${t.miScanPackInfo} — ${productName}`}
        hitSlop={TOUCH_TARGETS.hitSlopDefault}
        style={styles.btn}
      >
        {busy ? (
          <ActivityIndicator size="small" color={SURFACE_DARK.brandOnDark} />
        ) : (
          <Ionicons name="scan-outline" size={14} color={SURFACE_DARK.brandOnDark} />
        )}
        <Text style={styles.btnText}>{busy ? t.miPackScanning : t.miScanPackInfo}</Text>
      </Pressable>
      {status ? (
        <Text style={[styles.status, status.ok ? styles.ok : styles.err]} numberOfLines={2}>
          {status.text}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: SPACING.xs, gap: 4 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
  },
  btnText: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.brandOnDark,
    fontWeight: '700',
  },
  status: { ...TYPOGRAPHY.captionMin, fontWeight: '600' },
  ok: { color: BRAND_COLORS.electricGreenLight },
  err: { color: STATUS_COLORS.errorBright },
});
