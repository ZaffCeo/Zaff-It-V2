import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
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
import Ionicons from '@expo/vector-icons/Ionicons';
import { ZAFF_HUB_COLORS as C } from './ZaffHubTheme';

const LOGO = require('../../../assets/brand/zaff-infinity-mark.png');

export interface ZaffHubSheetProps {
  visible: boolean;
  onClose: () => void;
  onOpenPartner?: () => void;
}

export function ZaffHubSheet({
  visible,
  onClose,
  onOpenPartner,
}: ZaffHubSheetProps): React.ReactElement | null {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const reduced = usePrefersReducedMotion();
  const sheetHeight = Math.min(screenHeight * 0.75, 640);
  const translateY = useSharedValue(screenHeight);
  const backdrop = useSharedValue(0);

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

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          { height: sheetHeight, paddingBottom: insets.bottom + 8 },
          sheetStyle,
        ]}
      >
        <View style={styles.handle} />
        <ScrollView
          showsVerticalScrollIndicator={false}
          bounces={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Section A */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <Image source={LOGO} style={styles.logo} contentFit="contain" />
              <View style={{ marginLeft: 10 }}>
                <Text style={styles.hubTitle}>Zaff Hub</Text>
                <Text style={styles.hubSub}>Makrana</Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Text style={styles.closeIcon}>×</Text>
            </Pressable>
          </View>

          {/* Section B */}
          <View style={styles.askCard}>
            <View style={styles.askRight}>
              <Text style={styles.eyebrow}>ASK ZAFFY</Text>
              <View style={styles.inputBar}>
                <Text style={styles.placeholder}>Bolo ya likho: 2 kg aloo, doodh...</Text>
                <Ionicons
                  name="pulse-outline"
                  size={16}
                  color={C.headerSub}
                  style={styles.waveIcon}
                />
                <View style={styles.micBtn}>
                  <Ionicons name="mic" size={14} color={C.backdrop} />
                </View>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {(
                  [
                    ['print-outline', 'Xerox / Print'],
                    ['flash-outline', 'Electrician'],
                    ['construct-outline', 'Plumber'],
                    ['cafe-outline', '+ 1L Milk'],
                    ['snow-outline', 'AC Rep'],
                    ['medical-outline', 'Medicine'],
                    ['water-outline', 'Water Can'],
                    ['flame-outline', 'Gas / Key'],
                  ] as Array<[keyof typeof Ionicons.glyphMap, string]>
                ).map(([icon, c], i) => (
                  <View key={c} style={[styles.chip, i === 0 && styles.chipHighlight]}>
                    <Ionicons name={icon} size={13} color={C.backdrop} />
                    <Text style={styles.chipText}>{c}</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>

          {/* Section C */}
          <View style={styles.grid}>
            {(
              [
                ['cart-outline', 'Grocery', '25–30 min'],
                ['restaurant-outline', 'Food', 'Hot local'],
                ['bicycle-outline', 'Zaff Move', 'Parcel & drop'],
                ['construct-outline', 'Services', 'Home repair'],
                ['refresh-outline', 'ReUse', 'Buy & sell'],
                ['home-outline', 'Property', 'Plots & rent'],
                ['sparkles-outline', 'ReSha', 'Modest wear'],
                ['shirt-outline', 'ZAFF & CO.', 'Streetwear'],
                ['people-outline', 'Partner', '100% kamai'],
              ] as Array<[keyof typeof Ionicons.glyphMap, string, string]>
            ).map(([icon, t, s]) => {
              const isPartner = t === 'Partner';
              const card = (
                <View style={styles.gridCard}>
                  <View style={styles.gridIcon}>
                    <Ionicons name={icon} size={18} color={C.backdrop} />
                  </View>
                  <Text
                    style={styles.gridTitle}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {t}
                  </Text>
                  <Text style={styles.gridSub} numberOfLines={1}>
                    {s}
                  </Text>
                </View>
              );
              if (isPartner) {
                return (
                  <Pressable
                    key={t}
                    onPress={onOpenPartner}
                    style={{ width: '31%' }}
                    accessibilityRole="button"
                    accessibilityLabel={t}
                  >
                    {card}
                  </Pressable>
                );
              }
              return (
                <View key={t} style={{ width: '31%' }}>
                  {card}
                </View>
              );
            })}
          </View>

          {/* Section D */}
          <View style={styles.referral}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
              <Ionicons name="gift-outline" size={22} color={C.micBg} />
              <View style={{ marginLeft: 10 }}>
                <Text style={styles.refTitle}>Invite & Earn ₹50</Text>
                <Text style={styles.refSub}>Dost ko bhi ₹50 off · Pehle order pe</Text>
              </View>
            </View>
            <View style={styles.inviteBtn}>
              <Text style={styles.inviteText}>Invite →</Text>
            </View>
          </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: C.backdrop,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: C.sheet,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  scrollContent: {
    paddingBottom: 16,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: C.handle,
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 34, height: 20 },
  hubTitle: { fontSize: 19, fontWeight: '700', color: C.backdrop },
  hubSub: { fontSize: 12, color: C.headerSub },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.closeBtnBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: { fontSize: 18, color: C.backdrop },
  askCard: {
    backgroundColor: C.askCardBg,
    borderWidth: 1,
    borderColor: C.askCardBorder,
    borderRadius: 16,
    padding: 12,
    marginBottom: 14,
    overflow: 'visible',
  },
  askRight: { flex: 1 },
  eyebrow: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    color: C.eyebrow,
    marginBottom: 6,
  },
  inputBar: {
    height: 44,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.inputBorder,
    backgroundColor: C.inputBg,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  placeholder: { flex: 1, fontSize: 13, color: C.headerSub },
  waveIcon: { marginRight: 8 },
  micBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.micBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: { flexDirection: 'row', gap: 8, marginTop: 10, paddingRight: 16 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: C.inputBg,
    borderWidth: 1,
    borderColor: C.chipBorder,
  },
  chipHighlight: {
    backgroundColor: C.chipHighlightBg,
    borderColor: C.micBg,
  },
  chipText: { fontSize: 12, color: C.backdrop, fontWeight: '600' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  gridCard: {
    width: '100%',
    height: 78,
    borderRadius: 16,
    backgroundColor: C.inputBg,
    borderWidth: 1,
    borderColor: C.chipBorder,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 6,
    gap: 4,
  },
  gridIcon: {
    width: 32,
    height: 32,
    borderRadius: 12,
    backgroundColor: C.gridIconBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridTitle: { fontSize: 12, fontWeight: '700', color: C.backdrop, textAlign: 'center' },
  gridSub: { fontSize: 11, color: C.headerSub, textAlign: 'center' },
  referral: {
    height: 48,
    backgroundColor: C.backdrop,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.referralBorder,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  refTitle: { fontSize: 14, fontWeight: '700', color: C.inputBg },
  refSub: { fontSize: 11, color: C.refSub },
  inviteBtn: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: C.micBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteText: { fontSize: 13, fontWeight: '700', color: C.backdrop },
});
