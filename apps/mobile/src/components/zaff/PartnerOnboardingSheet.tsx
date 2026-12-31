import React, { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, TextInput } from '@/components/LocalizedText';
import { PressableScale } from '@/shared/ui';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { RADII, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { useAppStore } from '@/store/useAppStore';
import { PARTNER_ONBOARDING_COLORS as C } from './PartnerOnboardingTheme';

export interface PartnerOnboardingSheetProps {
  visible: boolean;
  source: string;
  onClose: () => void;
}

type Role = 'Dukaan' | 'Service' | 'Rider';

const EXIT_MS = 180;
const REDUCED_EXIT_MS = 120;

export function PartnerOnboardingSheet({
  visible,
  source,
  onClose,
}: PartnerOnboardingSheetProps): React.ReactElement | null {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const reduced = usePrefersReducedMotion();

  const [rendered, setRendered] = useState(visible);
  const unmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sheetHeight = Math.min(screenHeight * 0.85, 580);
  const translateY = useSharedValue(visible ? 0 : screenHeight);
  const backdrop = useSharedValue(visible ? 0.42 : 0);

  const [role, setRole] = useState<Role>('Dukaan');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [detail, setDetail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (unmountTimerRef.current) {
      clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }

    if (visible) {
      setRendered(true);
      setErrorMsg('');
      backdrop.value = withTiming(0.42, { duration: reduced ? REDUCED_EXIT_MS : 180 });
      translateY.value = reduced
        ? withTiming(0, { duration: REDUCED_EXIT_MS })
        : withSpring(0, { damping: 20, stiffness: 220, mass: 0.9 });
      return;
    }

    if (!rendered) return;

    const exitDuration = reduced ? REDUCED_EXIT_MS : EXIT_MS;
    backdrop.value = withTiming(0, { duration: exitDuration });
    translateY.value = withTiming(screenHeight, { duration: exitDuration });
    unmountTimerRef.current = setTimeout(() => {
      setRendered(false);
    }, exitDuration);

    return () => {
      if (unmountTimerRef.current) {
        clearTimeout(unmountTimerRef.current);
        unmountTimerRef.current = null;
      }
    };
  }, [visible, rendered, reduced, screenHeight, backdrop, translateY]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));

  if (!rendered) return null;

  const roleLabels: Record<Role, string> = {
    Dukaan: t.partnerRoleShop,
    Service: t.partnerRoleService,
    Rider: t.partnerRoleRider,
  };

  const detailLabels: Record<Role, string> = {
    Dukaan: t.partnerFieldShop,
    Service: t.partnerFieldService,
    Rider: t.partnerFieldRider,
  };

  const handleSubmit = () => {
    const cleanName = name.trim();
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanName.length < 2 || cleanPhone.length < 10) {
      setErrorMsg(t.partnerValidationError);
      return;
    }
    setErrorMsg('');
    const msg = `Zaff-It Partner Lead\nSource: ${source}\nRole: ${role}\nName: ${cleanName}\nPhone: ${cleanPhone}\nDetail: ${detail.trim()}`;
    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    void Linking.openURL(url);
    onClose();
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t.a11yDismissSheet}
        />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.kav}
      >
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { height: sheetHeight, paddingBottom: insets.bottom + 16 },
            sheetStyle,
          ]}
        >
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.handle} />
            <View style={styles.header}>
              <View style={styles.goldPill}>
                <Text style={styles.goldPillText}>{t.partnerSheetPill}</Text>
              </View>
              <Pressable
                onPress={onClose}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel={t.a11yDismissSheet}
              >
                <Ionicons name="close" size={20} color={C.title} />
              </Pressable>
            </View>
            <Text style={styles.title}>{t.partnerSheetTitle}</Text>
            <Text style={styles.sub}>{t.partnerSheetSub}</Text>

            <View style={styles.roleRow}>
              {(['Dukaan', 'Service', 'Rider'] as Role[]).map((r) => {
                const selected = role === r;
                const roleLabel = roleLabels[r];
                return (
                  <PressableScale
                    key={r}
                    onPress={() => setRole(r)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={translateTemplate(t.a11yPartnerRole, language, {
                      role: roleLabel,
                    })}
                    style={styles.roleFlex}
                    containerStyle={
                      selected ? [styles.roleChip, styles.roleChipSelected] : styles.roleChip
                    }
                  >
                    <Text style={[styles.roleChipText, selected && styles.roleChipTextSelected]}>
                      {roleLabel}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{t.partnerFieldName}</Text>
              <TextInput
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  if (errorMsg) setErrorMsg('');
                }}
                style={styles.input}
                placeholder={t.partnerFieldNamePlaceholder}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{t.partnerFieldPhone}</Text>
              <View style={styles.phoneRow}>
                <Text style={styles.prefix}>+91</Text>
                <TextInput
                  value={phone}
                  onChangeText={(v) => {
                    setPhone(v.replace(/\D/g, '').slice(0, 10));
                    if (errorMsg) setErrorMsg('');
                  }}
                  style={styles.inputFlex}
                  placeholder={t.partnerFieldPhonePlaceholder}
                  keyboardType="phone-pad"
                />
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{detailLabels[role]}</Text>
              <TextInput
                value={detail}
                onChangeText={setDetail}
                style={styles.input}
                placeholder={detailLabels[role]}
              />
            </View>

            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <PressableScale
              onPress={handleSubmit}
              containerStyle={styles.cta}
              accessibilityRole="button"
              accessibilityLabel={t.a11yPartnerSubmit}
            >
              <Text style={styles.ctaText}>{t.partnerSubmitCta}</Text>
              <Ionicons name="arrow-forward" size={16} color={C.ctaText} />
            </PressableScale>
            <Text style={styles.footer}>{t.partnerFooterNote}</Text>
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: C.backdrop },
  kav: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.sheet,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: C.handle,
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  goldPill: {
    backgroundColor: C.goldPillBg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.md,
  },
  goldPillText: { fontSize: 11, fontWeight: '700', color: C.goldPillText, letterSpacing: 0.6 },
  closeBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: C.closeBtnBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 20, fontWeight: '700', color: C.title, marginBottom: 4 },
  sub: { fontSize: 12, color: C.sub, marginBottom: 14 },
  roleRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  roleFlex: { flex: 1 },
  roleChip: {
    width: '100%',
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: C.chipBg,
    borderWidth: 1,
    borderColor: C.chipBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleChipSelected: { backgroundColor: C.chipSelectedBg, borderColor: C.chipSelectedBg },
  roleChipText: { fontSize: 13, fontWeight: '600', color: C.title },
  roleChipTextSelected: { color: C.chipSelectedText },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: C.sub, marginBottom: 6 },
  input: {
    height: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: C.fieldBorder,
    backgroundColor: C.fieldBg,
    paddingHorizontal: 12,
    fontSize: 14,
    color: C.title,
  },
  phoneRow: {
    height: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: C.fieldBorder,
    backgroundColor: C.fieldBg,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  prefix: { fontSize: 14, color: C.sub, marginRight: 8 },
  inputFlex: { flex: 1, fontSize: 14, color: C.title },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: SURFACE_CREAM.dangerText,
    marginBottom: 8,
  },
  cta: {
    height: 52,
    borderRadius: RADII.lg,
    backgroundColor: C.ctaBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  ctaText: { fontSize: 15, fontWeight: '700', color: C.ctaText },
  footer: { fontSize: 11, color: C.footer, textAlign: 'center', marginTop: 10 },
});
