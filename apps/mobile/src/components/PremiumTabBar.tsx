import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Text } from '@/components/LocalizedText';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  DEPTH,
  GLOW,
  MOTION,
  RADII,
  SPACING,
  SURFACE_CREAM,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

interface TabVisual {
  icon?: keyof typeof Ionicons.glyphMap;
  iconActive?: keyof typeof Ionicons.glyphMap;
  label?: string;
  isLogo?: boolean;
}

const TAB_VISUALS: Record<string, TabVisual> = {
  // Customer — the medallion lives on AccountTab, which the navigator keeps
  // in the exact centre slot (Home · Explore · ZAFF · Basket · Orders).
  HomeTab: { icon: 'home-outline', iconActive: 'home', label: 'Home' },
  ExploreTab: { icon: 'compass-outline', iconActive: 'compass', label: 'Explore' },
  TrackingTab: { icon: 'receipt-outline', iconActive: 'receipt', label: 'Orders' },
  CartTab: { icon: 'basket-outline', iconActive: 'basket', label: 'Basket' },
  AccountTab: { isLogo: true, label: 'ZAFF' },
  // Merchant
  MerchantOrders: { icon: 'receipt-outline', iconActive: 'receipt', label: 'Orders' },
  MerchantCatalog: { icon: 'cube-outline', iconActive: 'cube', label: 'Inventory' },
  MerchantKhata: { icon: 'wallet-outline', iconActive: 'wallet', label: 'Khata' },
  MerchantStore: { icon: 'storefront-outline', iconActive: 'storefront', label: 'Store' },
  MerchantAds: { icon: 'megaphone-outline', iconActive: 'megaphone', label: 'Ads' },
  // Rider
  RiderDuty: { icon: 'bicycle-outline', iconActive: 'bicycle', label: 'Duty' },
  RiderEarnings: { icon: 'cash-outline', iconActive: 'cash', label: 'Earnings' },
  RiderProfile: { icon: 'shield-checkmark-outline', iconActive: 'shield-checkmark', label: 'KYC' },
  // Admin
  AdminApprovals: { icon: 'shield-checkmark-outline', iconActive: 'shield-checkmark', label: 'Approvals' },
  AdminCatalog: { icon: 'checkmark-done-outline', iconActive: 'checkmark-done', label: 'Catalog' },
  AdminRadar: { icon: 'pulse-outline', iconActive: 'pulse', label: 'Radar' },
  AdminMerchants: { icon: 'business-outline', iconActive: 'business', label: 'Merchants' },
  AdminVault: { icon: 'lock-closed-outline', iconActive: 'lock-closed', label: 'COD Vault' },
  AdminGeofence: { icon: 'map-outline', iconActive: 'map', label: 'Geofence' },
};

const FALLBACK_VISUAL: TabVisual = { icon: 'ellipse-outline', label: '' };

/** Dock geometry — one place to tune the floating capsule + raised medallion. */
const CAPSULE_HEIGHT = 62;
const MEDALLION_SIZE = 66;
const RAISE = 14; // how far the medallion sits above the capsule

const GOLD_GRADIENT = ['#FFE58F', '#FFC703', '#E9A800'] as const;
const GOLD_HALO = 'rgba(255, 199, 3, 0.22)';

function hapticTap() {
  // Web has no haptics engine; expo-haptics would only warn there.
  if (Platform.OS === 'web') return;
  Haptics.selectionAsync().catch(() => undefined);
}

/** W30 founder micro-effects: crisp press spring (0.94 -> 1.0, ~150-180ms),
 * soft gold "color fill" halo on focus, and a badge pop when the basket count
 * changes. All tap/event-triggered (never loops) and reduced-motion aware. */
function TabIconSpring({
  focused,
  reduced,
  scale,
  children,
}: {
  focused: boolean;
  reduced: boolean;
  scale: Animated.Value;
  children: React.ReactNode;
}) {
  const halo = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const lift = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) return;
    Animated.parallel([
      Animated.timing(halo, {
        toValue: focused ? 1 : 0,
        duration: MOTION.fast,
        useNativeDriver: true,
      }),
      Animated.timing(lift, {
        toValue: focused ? 1 : 0,
        duration: MOTION.base,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [focused, halo, lift, reduced]);

  return (
    <View style={styles.iconStage}>
      <Animated.View
        pointerEvents="none"
        style={[styles.halo, { opacity: reduced ? (focused ? 1 : 0) : halo }]}
      />
      <Animated.View
        style={{
          transform: [
            { scale },
            {
              translateY: lift.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -1],
              }),
            },
          ],
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

function useTabPressSpring(reduced: boolean) {
  const scale = useRef(new Animated.Value(1)).current;
  const onPressIn = () => {
    if (reduced) return;
    Animated.timing(scale, {
      toValue: 0.92,
      duration: 70,
      useNativeDriver: true,
    }).start();
  };
  const onPressOut = () => {
    if (reduced) return;
    Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 220,
      useNativeDriver: true,
    }).start();
  };
  return { scale, onPressIn, onPressOut };
}

/** Basket badge pop: springs once whenever the count changes (loop=false). */
function BadgePop({ count }: { count: number }) {
  const reduced = usePrefersReducedMotion();
  const prev = useRef(count);
  const pop = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (prev.current === count || reduced) {
      prev.current = count;
      return;
    }
    prev.current = count;
    pop.setValue(0.5);
    Animated.spring(pop, {
      toValue: 1,
      friction: 4,
      tension: 240,
      useNativeDriver: true,
    }).start();
  }, [count, pop, reduced]);

  return (
    <Animated.View style={[styles.badge, { transform: [{ scale: pop }] }]}>
      <Text style={styles.badgeText}>{count}</Text>
    </Animated.View>
  );
}

/**
 * The brand medallion: a raised gold disc with a white ring, a one-shot
 * specular "shine sweep" on mount/focus, a spring entrance and a slow glow
 * breathe (single native-driver opacity loop, static under reduced motion).
 */
const Medallion: React.FC<{ focused: boolean; reduced: boolean }> = ({
  focused,
  reduced,
}) => {
  const entry = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  // Entrance: springs up from below the dock once, on mount.
  useEffect(() => {
    if (reduced) {
      entry.setValue(1);
      return;
    }
    Animated.spring(entry, {
      toValue: 1,
      friction: 6,
      tension: 90,
      useNativeDriver: true,
    }).start();
  }, [entry, reduced]);

  const runShine = useCallback(() => {
    if (reduced) return;
    shine.setValue(0);
    Animated.timing(shine, {
      toValue: 1,
      duration: 950,
      delay: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [reduced, shine]);

  useEffect(() => {
    runShine();
  }, [runShine]);

  // Replay the sweep every time the store tab takes focus.
  useEffect(() => {
    if (focused) runShine();
  }, [focused, runShine]);

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: 1900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: 1900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, reduced]);

  const entryScale = entry.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 1],
  });
  const glowStyle = {
    opacity: reduced
      ? 0.26
      : breathe.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.4] }),
    transform: [
      {
        scale: reduced
          ? 1
          : breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }),
      },
    ],
  };
  const shineStyle = {
    transform: [
      {
        translateX: shine.interpolate({
          inputRange: [0, 1],
          outputRange: [-74, 74],
        }),
      },
      { rotate: '20deg' },
    ],
    opacity: shine.interpolate({
      inputRange: [0, 0.4, 1],
      outputRange: [0, 0.85, 0],
    }),
  };

  return (
    <View style={styles.medallionStage}>
      <Animated.View pointerEvents="none" style={[styles.medalGlow, glowStyle]} />
      <Animated.View style={{ transform: [{ scale: entryScale }] }}>
        <Animated.View
          style={[
            styles.medalRing,
            focused ? styles.medalRingActive : null,
          ]}
        >
          <LinearGradient
            colors={GOLD_GRADIENT}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={styles.medalDisc}
          >
            {/* specular top light */}
            <View pointerEvents="none" style={styles.medalHighlight} />
            {/* one-shot shine sweep */}
            <Animated.View pointerEvents="none" style={[styles.medalShine, shineStyle]} />
            <Image
              source={require('../../assets/zaff-logo-mark.png')}
              style={styles.medalMark}
              resizeMode="contain"
            />
            <Text style={styles.medalWordmark}>ZAFF</Text>
          </LinearGradient>
        </Animated.View>
      </Animated.View>
    </View>
  );
};

/**
 * Tappable medallion layer — centred over the capsule's middle slot, raised
 * above it, with the same tab-press semantics (emit + navigate + haptic).
 */
const MedallionTab: React.FC<{
  route: BottomTabBarProps['state']['routes'][number];
  focused: boolean;
  options: BottomTabBarProps['descriptors'][string]['options'];
  navigation: BottomTabBarProps['navigation'];
  reduced: boolean;
}> = ({ route, focused, options, navigation, reduced }) => {
  const press = useTabPressSpring(reduced);

  const onPress = () => {
    hapticTap();
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    if (!focused && !event.defaultPrevented) {
      navigation.navigate(route.name, route.params);
    }
  };

  const onLongPress = () => {
    navigation.emit({ type: 'tabLongPress', target: route.key });
  };

  return (
    <View pointerEvents="box-none" style={styles.medallionLayer}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={focused ? { selected: true } : {}}
        accessibilityLabel={options.tabBarAccessibilityLabel ?? 'ZAFF account'}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        style={styles.medallionPress}
      >
        <Animated.View style={{ transform: [{ scale: press.scale }] }}>
          <Medallion focused={focused} reduced={reduced} />
        </Animated.View>
      </Pressable>
    </View>
  );
};

/**
 * Premium floating tab dock (Design System v1.4).
 * - Frosted capsule floating off the screen edge, soft float shadow
 * - Centre: raised golden ZAFF medallion (white ring, gold glow, shine sweep)
 * - Active route: gold halo + filled icon + charcoal label + gold pill marker
 * - Basket badge: electric green with count, pops on change
 */
export const PremiumTabBar: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
  insets,
}) => {
  // Merchant / Rider / Admin consoles are dark surfaces; customer tabs are light.
  const isDark = /^(Merchant|Rider|Admin)/.test(state.routes[state.index].name);
  const surface = isDark ? SURFACE_DARK : SURFACE_CREAM;
  const reduced = usePrefersReducedMotion();
  const logoRoute = state.routes.find(
    (route) => TAB_VISUALS[route.name]?.isLogo,
  );
  const hasMedallion = logoRoute !== undefined;

  return (
    <View
      style={[
        styles.dock,
        {
          backgroundColor: isDark ? SURFACE_DARK.background : SURFACE_CREAM.background,
          paddingBottom: Math.max(insets.bottom, SPACING.sm),
          paddingTop: hasMedallion ? RAISE + 4 : SPACING.sm,
        },
      ]}
    >
      <View
        style={[
          styles.capsule,
          { backgroundColor: isDark ? SURFACE_DARK.surface1 : BRAND_COLORS.pureWhite },
          isDark ? DEPTH.floatDark : DEPTH.floatLight,
        ]}
      >
        <LinearGradient
          colors={
            isDark
              ? (['#1C1F24', '#15171B'] as const)
              : (['#FFFFFF', '#FBFBF7'] as const)
          }
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[
            styles.capsuleFill,
            {
              borderColor: isDark
                ? SURFACE_DARK.borderStrong
                : 'rgba(15, 23, 42, 0.07)',
            },
          ]}
        >
          {state.routes.map((route, index) => (
            <TabBarItem
              key={route.key}
              route={route}
              focused={state.index === index}
              options={descriptors[route.key].options}
              navigation={navigation}
              surface={surface}
              isDark={isDark}
              reduced={reduced}
            />
          ))}
        </LinearGradient>
      </View>

      {/* Raised medallion sits OUTSIDE the capsule so the capsule's elevation
          outline can never clip it on Android. */}
      {logoRoute ? (
        <MedallionTab
          route={logoRoute}
          focused={state.routes[state.index].key === logoRoute.key}
          options={descriptors[logoRoute.key].options}
          navigation={navigation}
          reduced={reduced}
        />
      ) : null}
    </View>
  );
};

const TabBarItem: React.FC<{
  route: BottomTabBarProps['state']['routes'][number];
  focused: boolean;
  options: BottomTabBarProps['descriptors'][string]['options'];
  navigation: BottomTabBarProps['navigation'];
  surface: typeof SURFACE_DARK | typeof SURFACE_CREAM;
  isDark: boolean;
  reduced: boolean;
}> = ({ route, focused, options, navigation, surface, isDark, reduced }) => {
  const visual = TAB_VISUALS[route.name] ?? FALLBACK_VISUAL;
  const press = useTabPressSpring(reduced);
  const marker = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) {
      marker.setValue(focused ? 1 : 0);
      return;
    }
    Animated.timing(marker, {
      toValue: focused ? 1 : 0,
      duration: MOTION.fast,
      useNativeDriver: true,
    }).start();
  }, [focused, marker, reduced]);

  const badgeCount =
    typeof options.tabBarBadge === 'number' ? options.tabBarBadge : undefined;

  const tintColor = focused
    ? isDark
      ? BRAND_COLORS.goldenYellow
      : BRAND_COLORS.charcoalBlack
    : surface.textMuted;

  const onPress = () => {
    hapticTap();
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    if (!focused && !event.defaultPrevented) {
      navigation.navigate(route.name, route.params);
    }
  };

  const onLongPress = () => {
    navigation.emit({ type: 'tabLongPress', target: route.key });
  };

  if (visual.isLogo) {
    // Pure spacer: keeps the five slots symmetric. The tappable medallion is
    // rendered as a sibling of the capsule (see MedallionTab).
    return <View style={styles.tabItem} />;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={options.tabBarAccessibilityLabel ?? visual.label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={styles.tabItem}
    >
      <TabIconSpring focused={focused} reduced={reduced} scale={press.scale}>
        <View style={styles.iconWrap}>
          <Ionicons
            name={focused ? visual.iconActive ?? visual.icon : visual.icon}
            size={focused ? 24 : 22}
            color={tintColor}
          />
          {badgeCount !== undefined && badgeCount > 0 ? (
            <BadgePop count={badgeCount} />
          ) : null}
        </View>
      </TabIconSpring>

      {visual.label ? (
        <Text
          style={[
            styles.tabLabel,
            focused && styles.tabLabelActive,
            { color: focused ? tintColor : surface.textMuted },
          ]}
          numberOfLines={1}
        >
          {visual.label}
        </Text>
      ) : null}

      {/* Signature golden marker pill — grows in when the tab takes focus */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.marker,
          {
            opacity: marker,
            transform: [
              {
                scaleX: marker.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.2, 1],
                }),
              },
            ],
          },
        ]}
      />
    </Pressable>
  );
};

const styles = StyleSheet.create({
  dock: {
    paddingHorizontal: SPACING.lg,
  },
  capsule: {
    // Shadow carrier: iOS needs an opaque, rounded view to cast from, and
    // Android derives the elevation outline from it too.
    borderRadius: RADII.full,
  },
  capsuleFill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: CAPSULE_HEIGHT,
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: SPACING.xs,
    overflow: 'visible',
  },
  tabItem: {
    flex: 1,
    height: CAPSULE_HEIGHT - 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 2,
  },
  iconStage: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    height: 26,
  },
  iconWrap: {
    width: 40,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
    top: -7,
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    backgroundColor: GOLD_HALO,
  },
  badge: {
    position: 'absolute',
    top: -7,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.pureWhite,
  },
  badgeText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 13,
  },
  tabLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginTop: 2,
  },
  tabLabelActive: {
    fontWeight: '800',
  },
  marker: {
    position: 'absolute',
    bottom: 5,
    width: 14,
    height: 3,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  // ---- Raised medallion -------------------------------------------------
  medallionLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  medallionPress: {
    width: MEDALLION_SIZE + 8,
    height: MEDALLION_SIZE + 8,
    marginTop: -RAISE - 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionStage: {
    width: MEDALLION_SIZE,
    height: MEDALLION_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medalGlow: {
    position: 'absolute',
    width: MEDALLION_SIZE + 30,
    height: MEDALLION_SIZE + 30,
    borderRadius: RADII.full,
    backgroundColor: GOLD_HALO,
  },
  medalRing: {
    width: MEDALLION_SIZE,
    height: MEDALLION_SIZE,
    borderRadius: RADII.full,
    borderWidth: 3,
    borderColor: BRAND_COLORS.pureWhite,
    backgroundColor: BRAND_COLORS.goldenYellow,
    ...GLOW.goldSoft,
  },
  medalRingActive: {
    borderColor: BRAND_COLORS.softWhite,
    ...GLOW.gold,
  },
  medalDisc: {
    flex: 1,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  medalHighlight: {
    position: 'absolute',
    top: 3,
    left: 8,
    right: 8,
    height: 22,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  medalShine: {
    position: 'absolute',
    top: -20,
    width: 26,
    height: MEDALLION_SIZE + 40,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  medalMark: {
    width: 42,
    height: 18,
    marginTop: 6,
  },
  medalWordmark: {
    color: BRAND_COLORS.goldInkDeep,
    fontSize: 12,
    lineHeight: 14,
    fontWeight: '900',
    letterSpacing: 1.6,
    marginTop: 1,
  },
});
