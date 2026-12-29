import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { useProductPhoto } from '@/features/zise/useProductPhoto';
import { getTranslation } from '@/i18n';
import { getPolicyCopy } from '@/i18n/policyCopy';
import { useAppStore } from '@/store/useAppStore';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export interface MedicineRxAttachRowProps {
  signedIn: boolean;
  attachedUrl: string | null;
  onChangeUrl: (next: string | null) => void;
  t: ReturnType<typeof getTranslation>;
}

export const MedicineRxAttachRow: React.FC<MedicineRxAttachRowProps> = ({
  signedIn,
  attachedUrl,
  onChangeUrl,
  t,
}) => {
  const rxPhoto = useProductPhoto();
  const pCopy = getPolicyCopy(useAppStore((s) => s.language));
  const busy =
    rxPhoto.phase === 'preparing' ||
    rxPhoto.phase === 'uploading' ||
    rxPhoto.phase === 'confirming';

  const handleAttach = async (capture: 'camera' | 'library') => {
    if (busy || !signedIn) return;
    const uploaded = await rxPhoto.pickAndUpload({
      purpose: 'customer_request_photo',
      entityType: 'medicine_rx',
      capture,
    });
    if (uploaded) {
      onChangeUrl(`zise://${uploaded.assetId}`);
    }
  };

  return (
    <View style={styles.wrap}>
      {attachedUrl ? (
        <View style={styles.attachedRow}>
          <Ionicons name="checkmark-circle" size={18} color={STATUS_COLORS.successTextLight} />
          <Text style={styles.attachedText} numberOfLines={1}>
            {t.medRxAttached}
          </Text>
          <Pressable
            onPress={() => {
              rxPhoto.reset();
              onChangeUrl(null);
            }}
            accessibilityRole="button"
            accessibilityLabel={t.medRxRemoveA11y}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
            style={({ pressed }) => [styles.clearBtn, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="close-circle-outline" size={18} color={SURFACE_CREAM.textSecondary} />
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
          <Pressable
            onPress={() => void handleAttach('camera')}
            disabled={busy || !signedIn}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy || !signedIn }}
            accessibilityLabel={pCopy.medCameraBtn}
            style={({ pressed }) => [
              styles.uploadBtn,
              { flex: 1, opacity: !signedIn ? 0.5 : pressed || busy ? 0.85 : 1 },
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
            ) : (
              <Ionicons name="camera-outline" size={18} color={BRAND_COLORS.charcoalBlack} />
            )}
            <Text style={styles.uploadText}>{busy ? t.medRxUploading : pCopy.medCameraBtn}</Text>
          </Pressable>
          <Pressable
            onPress={() => void handleAttach('library')}
            disabled={busy || !signedIn}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy || !signedIn }}
            accessibilityLabel={pCopy.medGalleryBtn}
            style={({ pressed }) => [
              styles.uploadBtn,
              {
                flex: 1,
                backgroundColor: SURFACE_CREAM.surface2,
                opacity: !signedIn ? 0.5 : pressed || busy ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons name="images-outline" size={18} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.uploadText}>{pCopy.medGalleryBtn}</Text>
          </Pressable>
        </View>
      )}
      {!signedIn ? <Text style={styles.hintText}>{t.medRxSignInHint}</Text> : null}
      {rxPhoto.failure ? <Text style={styles.errorText}>{rxPhoto.failure}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 6, marginTop: 2 },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldSoft,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
  },
  uploadText: {
    ...TYPOGRAPHY.labelMd,
    color: BRAND_COLORS.charcoalBlack,
    fontWeight: '700',
  },
  attachedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: STATUS_COLORS.successBgLight,
  },
  attachedText: {
    ...TYPOGRAPHY.labelMd,
    color: STATUS_COLORS.successTextLight,
    fontWeight: '700',
    flex: 1,
  },
  clearBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintText: { ...TYPOGRAPHY.labelMd, color: SURFACE_CREAM.textMuted },
  errorText: { ...TYPOGRAPHY.labelMd, color: STATUS_COLORS.errorTextLight },
});
