import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  ELEVATION,
  GLOW,
  RADII,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

interface TabVisual {
  icon?: keyof typeof Ionicons.glyphMap;
  iconActive?: keyof typeof Ionicons.glyphMap;
  label?: string;
  isLogo?: boolean;
}

const TAB_VISUALS: Record<string, TabVisual> = {
  // Customer
  HomeTab: { icon: 'home-outline', iconActive: 'home', label: 'Home' },
  ExploreTab: { icon: 'grid-outline', iconActive: 'grid', label: 'Explore' },
  TrackingTab: { icon: 'clipboard-outline', iconActive: 'clipboard', label: 'Orders' },
  CartTab: { icon: 'cart-outline', iconActive: 'cart', label: 'Basket' },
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

  useEffect(() => {
    if (reduced) return;
    Animated.timing(halo, {
      toValue: focused ? 1 : 0,
      duration: 150,
      useNativeDriver: true,
    }).start();
  }, [focused, halo, reduced]);

  return (
    <View style={{ alignItems: 'center' }}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.halo,
          { opacity: reduced ? (focused ? 1 : 0) : halo },
        ]}
      />
      <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>
    </View>
  );
}

function useTabPressSpring(reduced: boolean) {
  const scale = useRef(new Animated.Value(1)).current;
  const onPressIn = () => {
    if (reduced) return;
    Animated.timing(scale, {
      toValue: 0.94,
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
 * Premium shared bottom tab bar (Design System v2).
 * - Active route: brand-gold underline indicator + bold label
 * - ZAFF route: black infinity-logo pill (brand signature)
 * - Basket badge: electric green with count
 */
export const PremiumTabBar: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
  insets,
}) => {
  // Merchant / Rider / Admin consoles are dark surfaces; customer tabs are light.
  const isDark = /^(Merchant|Rider|Admin)/.test(state.routes[state.index].name);
  const surface = isDark ? SURFACE_DARK : SURFACE_LIGHT;
  const reduced = usePrefersReducedMotion();

  return (
    <View
      style={[
        styles.tabBar,
        {
          backgroundColor: surface.surface1,
          borderTopColor: surface.border,
          paddingBottom: Math.max(insets.bottom, SPACING.sm),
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
    </View>
  );
};

const TabBarItem: React.FC<{
  route: BottomTabBarProps['state']['routes'][number];
  focused: boolean;
  options: BottomTabBarProps['descriptors'][string]['options'];
  navigation: BottomTabBarProps['navigation'];
  surface: typeof SURFACE_DARK | typeof SURFACE_LIGHT;
  isDark: boolean;
  reduced: boolean;
}> = ({ route, focused, options, navigation, surface, isDark, reduced }) => {
  const visual = TAB_VISUALS[route.name] ?? FALLBACK_VISUAL;
  const press = useTabPressSpring(reduced);

  const badgeCount =
    typeof options.tabBarBadge === 'number' ? options.tabBarBadge : undefined;

  const tintColor = focused
    ? isDark
      ? BRAND_COLORS.goldenYellow
      : BRAND_COLORS.charcoalBlack
    : surface.textMuted;

  const onPress = () => {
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
    <Pressable
      accessibilityRole="button"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={options.tabBarAccessibilityLabel ?? visual.label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={styles.tabItem}
      hitSlop={TOUCH_TARGETS.hitSlopDefault}
    >
      {visual.isLogo ? (
        <TabIconSpring focused={focused} reduced={reduced} scale={press.scale}>
          <View style={[styles.logoPill, focused && styles.logoPillActive]}>
            <Image
              source={require('../../assets/zaff-logo-mark.png')}
              style={styles.logoPillImage}
              resizeMode="contain"
            />
          </View>
        </TabIconSpring>
      ) : (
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
      )}

      {visual.label ? (
        <Text
          style={[
            styles.tabLabel,
            { color: focused ? tintColor : surface.textMuted },
          ]}
          numberOfLines={1}
        >
          {visual.label}
        </Text>
      ) : null}

      {/* Signature golden underline indicator */}
      <View
        style={[
          styles.underline,
          focused && {
            backgroundColor: BRAND_COLORS.goldenYellow,
            opacity: 1,
            width: 22,
          },
        ]}
      />
    </Pressable>
  );
};

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: SPACING.sm,
    minHeight: TOUCH_TARGETS.tabBarHeight,
    ...ELEVATION.md,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    minHeight: 52,
  },
  iconWrap: {
    width: 40,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
    top: -6,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,199,3,0.18)',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: 2,
    minWidth: 17,
    height: 17,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: 10,
    fontWeight: '800',
  },
  logoPill: {
    width: 46,
    height: 26,
    borderRadius: RADII.full,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoPillActive: {
    borderWidth: 2,
    ...GLOW.goldSoft,
  },
  logoPillImage: {
    width: 40,
    height: 18,
  },
  tabLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
    letterSpacing: 0.1,
    marginTop: 1,
  },
  underline: {
    width: 0,
    height: 3,
    borderRadius: RADII.full,
    marginTop: 2,
    opacity: 0,
  },
});
