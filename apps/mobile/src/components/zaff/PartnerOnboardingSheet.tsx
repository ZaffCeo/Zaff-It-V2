import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWindowDimensions } from 'react-native';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { RADII } from '@zaff-it/shared/tokens';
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

const THIRD_FIELD: Record<Role, string> = {
  Dukaan: 'Dukaan ka Naam & Area',
  Service: 'Kaam / Service & Area',
  Rider: 'Vehicle Type (Bike/Scooty) & Area',
};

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
  const sheetHeight = Math.min(screenHeight * 0.85, 560);
  const translateY = useSharedValue(screenHeight);
  const backdrop = useSharedValue(0);

  const [role, setRole] = useState<Role>('Dukaan');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [detail, setDetail] = useState('');

  useEffect(() => {
    if (visible) {
      backdrop.value = withTiming(0.42, { duration: 180 });
      translateY.value = reduced
        ? withTiming(0, { duration: 120 })
        : withSpring(0, { damping: 20, stiffness: 220, mass: 0.9 });
    } else {
      backdrop.value = withTiming(0, { duration: 180 });
      translateY.value = reduced
        ? withTiming(screenHeight, { duration: 120 })
        : withSpring(screenHeight, { damping: 20, stiffness: 220, mass: 0.9 });
    }
  }, [visible, reduced, screenHeight, backdrop, translateY]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));

  if (!visible) return null;

  const handleSubmit = () => {
    const msg = `Zaff-It Partner Lead\nSource: ${source}\nRole: ${role}\nName: ${name}\nPhone: ${phone}\nDetail: ${detail}`;
    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    void Linking.openURL(url);
    onClose();
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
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
                <Text style={styles.goldPillText}>0% COMMISSION · 2 MIN SETUP</Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel={t.a11yDismissSheet}
              >
                <Text style={styles.closeIcon}>×</Text>
              </Pressable>
            </View>
            <Text style={styles.title}>Zaff-It Partner Banein</Text>
            <Text style={styles.sub}>Sirf 3 details daalein — team WhatsApp par baat karegi</Text>

            <View style={styles.roleRow}>
              {(['Dukaan', 'Service', 'Rider'] as Role[]).map((r) => {
                const selected = role === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() => setRole(r)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={translateTemplate(t.a11yPartnerRole, language, { role: r })}
                    style={[styles.roleChip, selected && styles.roleChipSelected]}
                  >
                    <Text style={[styles.roleChipText, selected && styles.roleChipTextSelected]}>
                      {r}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{'Aapka Naam'}</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                style={styles.input}
                placeholder="Naam"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>WhatsApp / Mobile Number</Text>
              <View style={styles.phoneRow}>
                <Text style={styles.prefix}>+91</Text>
                <TextInput
                  value={phone}
                  onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(0, 10))}
                  style={styles.inputFlex}
                  placeholder="10-digit number"
                  keyboardType="phone-pad"
                />
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{THIRD_FIELD[role]}</Text>
              <TextInput
                value={detail}
                onChangeText={setDetail}
                style={styles.input}
                placeholder={THIRD_FIELD[role]}
              />
            </View>

            <Pressable
              onPress={handleSubmit}
              style={styles.cta}
              accessibilityRole="button"
              accessibilityLabel={t.a11yPartnerSubmit}
            >
              <Text style={styles.ctaText}>Submit Karein →</Text>
            </Pressable>
            <Text style={styles.footer}>Koi joining fee nahi · Documents baad me</Text>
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
    width: 36,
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
    paddingVertical: 4,
    borderRadius: 12,
  },
  goldPillText: { fontSize: 11, fontWeight: '700', color: C.goldPillText, letterSpacing: 0.6 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.closeBtnBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: { fontSize: 18, color: C.title },
  title: { fontSize: 20, fontWeight: '700', color: C.title, marginBottom: 4 },
  sub: { fontSize: 12, color: C.sub, marginBottom: 14 },
  roleRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  roleChip: {
    flex: 1,
    height: 40,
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
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.fieldBorder,
    backgroundColor: C.fieldBg,
    paddingHorizontal: 12,
    fontSize: 14,
    color: C.title,
  },
  phoneRow: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.fieldBorder,
    backgroundColor: C.fieldBg,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  prefix: { fontSize: 14, color: C.sub, marginRight: 8 },
  inputFlex: { flex: 1, fontSize: 14, color: C.title },
  cta: {
    height: 52,
    borderRadius: 16,
    backgroundColor: C.ctaBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  ctaText: { fontSize: 15, fontWeight: '700', color: C.ctaText },
  footer: { fontSize: 11, color: C.footer, textAlign: 'center', marginTop: 10 },
});
