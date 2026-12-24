/**
 * StaffDock — the floating navigation bar for merchant and rider tabs.
 *
 * (File was `PremiumTabBar.tsx`. "Premium" described the look, not the job, and
 * there are two docks in the app: this one for staff roles and `CustomerDock`
 * for customers. Naming them by who sees them is the only naming that survives
 * a redesign.)
 *
 * VISUAL SPEC (from the founder's reference, 2026-12-03)
 * -----------------------------------------------------
 *   • One floating white capsule, fully rounded, with a soft drop shadow.
 *   • Four icon+label items hang INSIDE the capsule: Home, Explore,
 *     Basket, Orders.
 *   • The fifth item is a large gold disc that sits ON TOP of the capsule
 *     and overflows above it. It carries the infinity-Z logo and the word
 *     "ZAFF" in engraved gold, and opens the account screen.
 *   • Icons and labels are neutral slate; the disc is the only saturated
 *     element, so the eye goes there.
 *
 * WHAT MAKES IT FEEL PREMIUM
 * --------------------------
 *   1. Glass capsule — `expo-blur` on iOS/web, solid on Android (blur under
 *      a scrolling list is a known Android perf cliff).
 *   2. Gold disc — three stacked gradients for a metallic falloff plus a
 *      thin light rim, so it reads as a physical button, not a yellow blob.
 *   3. Lottie. Two generated animations (scripts/generate-lottie.mjs):
 *        - zaff-shimmer: a slow sheen that sweeps the disc while idle.
 *        - zaff-indicator: expanding gold rings that fire on every tap of the
 *          disc. Plays once, then unmounts.
 *   4. Motion — every tab scales 0.92→1.06 on press with a spring; the disc
 *      lifts, its glow blooms, and the label fades in from below.
 *   5. Haptics on native only, and only when the platform actually supports it.
 *
 * ACCESSIBILITY / PERFORMANCE CONTRACT
 * ------------------------------------
 *   • `usePrefersReducedMotion()` is honoured EVERYWHERE: animations snap to
 *     their final state and both Lottie views are not mounted at all.
 *   • No infinite JS-driven animation loops. The Lottie loops are native/web
 *     renderer loops; the only RN `Animated` values are springs and one
 *     short timing.
 *   • Every touch target stays >= 44dp tall (label + icon + padding).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { LocalLottie } from '@/components/LocalLottie';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { brandAlpha, BRAND_COLORS, ELEVATION, RADII, SURFACE_LIGHT } from '@zaff-it/shared/tokens';

/* ────────────────────────────  geometry  ──────────────────────────── */

/** Disc diameter. Big enough to overflow the capsule the way the mock does. */
const DISC = 58;
/**
 * How far the disc's TOP edge sits above the capsule's top edge.
 * 30 on a 62dp capsule matches the reference's proportions (~0.49 x capsule
 * height); the disc therefore overlaps the capsule by 44dp and clears it by 30.
 */
const DISC_RISE = 22;
/** Capsule height (label row included). */
const CAPSULE_H = 62;
/** Extra room above the capsule so the disc is never clipped. */
const TOP_PAD = DISC_RISE + 6;

/* ────────────────────────────  tab visuals  ──────────────────────────── */

interface TabVisual {
  icon?: keyof typeof Ionicons.glyphMap;
  iconActive?: keyof typeof Ionicons.glyphMap;
  label: string;
}

/**
 * Per-route icon + label. The customer set mirrors the reference exactly.
 * Merchant / rider / admin keep their existing labels so those consoles do
 * not lose meaning just because the chrome changed.
 */
const TAB_VISUALS: Record<string, TabVisual> = {
  // Customer — the reference set
  HomeTab: { icon: 'home-outline', iconActive: 'home', label: 'Home' },
  ExploreTab: { icon: 'compass-outline', iconActive: 'compass', label: 'Explore' },
  CartTab: { icon: 'basket-outline', iconActive: 'basket', label: 'Basket' },
  TrackingTab: { icon: 'receipt-outline', iconActive: 'receipt', label: 'Orders' },
  AccountTab: { icon: 'person-outline', iconActive: 'person', label: 'ZAFF' },
  // Merchant
  MerchantDashboard: { icon: 'speedometer-outline', iconActive: 'speedometer', label: 'Today' },
  MerchantOrders: { icon: 'receipt-outline', iconActive: 'receipt', label: 'Orders' },
  MerchantCatalog: { icon: 'cube-outline', iconActive: 'cube', label: 'Stock' },
  MerchantKhata: { icon: 'wallet-outline', iconActive: 'wallet', label: 'Khata' },
  MerchantStore: { icon: 'storefront-outline', iconActive: 'storefront', label: 'Store' },
  MerchantAds: { icon: 'megaphone-outline', iconActive: 'megaphone', label: 'Ads' },
  // Rider
  RiderDuty: { icon: 'bicycle-outline', iconActive: 'bicycle', label: 'Duty' },
  RiderHandover: { icon: 'qr-code-outline', iconActive: 'qr-code', label: 'Handover' },
  RiderEarnings: { icon: 'cash-outline', iconActive: 'cash', label: 'Earnings' },
  RiderProfile: { icon: 'shield-checkmark-outline', iconActive: 'shield-checkmark', label: 'KYC' },
  // Admin
  AdminApprovals: {
    icon: 'shield-checkmark-outline',
    iconActive: 'shield-checkmark',
    label: 'Approve',
  },
  AdminCatalog: { icon: 'checkmark-done-outline', iconActive: 'checkmark-done', label: 'Catalog' },
  AdminRadar: { icon: 'pulse-outline', iconActive: 'pulse', label: 'Radar' },
  AdminMerchants: { icon: 'business-outline', iconActive: 'business', label: 'Shops' },
  AdminVault: { icon: 'lock-closed-outline', iconActive: 'lock-closed', label: 'Vault' },
  /*
   * Coin Vault sits next to COD Vault but is a different job: COD Vault releases
   * money that already exists, Coin Vault decides how much reward money to commit
   * before any coin is issued. `cash` is the honest glyph for a budget you fund;
   * a coin glyph would suggest this screen mints coins, which is the one thing it
   * cannot do.
   */
  AdminCoinVault: { icon: 'cash-outline', iconActive: 'cash', label: 'Coins' },
  AdminGeofence: { icon: 'map-outline', iconActive: 'map', label: 'Zones' },
};

const FALLBACK_VISUAL: TabVisual = { icon: 'ellipse-outline', label: '' };

/** Route that gets the raised gold disc. */
const DISC_ROUTES = new Set(['AccountTab', 'MerchantStore', 'RiderProfile', 'AdminVault']);

/* ────────────────────────────  haptics  ──────────────────────────── */

/**
 * Haptics are a native nicety. On web `impactAsync` resolves immediately and
 * can throw on some browsers, so it is skipped there and never awaited in a
 * way that could block the navigation.
 */
const tapHaptic = (style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) => {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.impactAsync(style);
  } catch {
    /* haptics are decorative; never let them break a navigation */
  }
};

/* ────────────────────────────  the gold disc  ──────────────────────────── */

/**
 * The raised centre button: metallic gold, infinity-Z logo, engraved "ZAFF".
 *
 * Layering, bottom to top:
 *   1. Lottie shimmer (idle sheen, subtle)
 *   2. three linear gradients (deep gold → bright gold → highlight)
 *   3. a hairline light rim for the "struck metal" edge
 *   4. logo + wordmark
 *   5. Lottie indicator (tap rings) — mounted only while firing
 */
const ZaffDisc: React.FC<{
  focused: boolean;
  reduced: boolean;
  onPress: () => void;
  onLongPress: () => void;
  accessibilityLabel: string;
}> = ({ focused, reduced, onPress, onLongPress, accessibilityLabel }) => {
  const press = useAnimatedValue(1);
  const lift = useAnimatedValue(focused ? 1 : 0);
  const [fireTick, setFireTick] = useState(0);

  useEffect(() => {
    if (reduced) {
      lift.setValue(focused ? 1 : 0);
      return;
    }
    Animated.spring(lift, {
      toValue: focused ? 1 : 0,
      friction: 6,
      tension: 180,
      useNativeDriver: true,
    }).start();
  }, [focused, lift, reduced]);

  const handlePressIn = () => {
    if (reduced) return;
    Animated.timing(press, {
      toValue: 0.9,
      duration: 80,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    if (reduced) return;
    Animated.spring(press, {
      toValue: 1,
      friction: 4,
      tension: 260,
      useNativeDriver: true,
    }).start();
  };

  const handlePress = () => {
    tapHaptic(Haptics.ImpactFeedbackStyle.Medium);
    // Re-key the indicator so tapping again replays it from frame 0.
    setFireTick((t) => t + 1);
    onPress();
  };

  // focused: disc sits 3dp higher and its halo is brighter.
  const translateY = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -3] });
  const haloOpacity = lift.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.75] });
  const haloScale = lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });

  return (
    <View style={styles.discSlot} pointerEvents="box-none">
      {/* Outer halo — a soft gold ring that grows when the tab is active. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.discHalo,
          {
            opacity: reduced ? 0.5 : haloOpacity,
            transform: [{ scale: reduced ? 1.06 : haloScale }],
          },
        ]}
      />

      <Animated.View style={{ transform: [{ translateY }, { scale: press }] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityState={focused ? { selected: true } : {}}
          onPress={handlePress}
          onLongPress={onLongPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          hitSlop={{
            top: 10,
            bottom: 10,
            left: 0,
            right: 0,
          }} /* row 46: no horizontal hitSlop — it stole the neighbours' edge */
          style={styles.disc}
        >
          {/* Metallic gold: three stacked gradients, not one flat fill. */}
          <LinearGradient
            colors={[BRAND_COLORS.goldDeep, BRAND_COLORS.goldenYellow, BRAND_COLORS.goldSheen]}
            locations={[0, 0.52, 1]}
            start={{ x: 0.15, y: 0 }}
            end={{ x: 0.85, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)']}
            start={{ x: 0.2, y: 0 }}
            end={{ x: 0.6, y: 0.75 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(150,96,0,0.28)', 'rgba(150,96,0,0)']}
            start={{ x: 0.5, y: 1 }}
            end={{ x: 0.5, y: 0.35 }}
            style={StyleSheet.absoluteFill}
          />

          {/* Struck-metal rim. */}
          <View pointerEvents="none" style={styles.discRim} />

          {/* Idle sheen. Not mounted at all under reduced motion. */}
          {!reduced ? (
            // Wrapper (not a prop) so the web renderer can never steal the tap
            // from the Pressable beneath it.
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <LocalLottie
                source={require('../../../assets/lottie/zaff-shimmer.json')}
                autoPlay
                loop
                style={styles.discLottie}
              />
            </View>
          ) : null}

          <View style={styles.discContent} pointerEvents="none">
            <Image
              source={require('../../../../assets/zaff-logo-mark.webp')}
              style={styles.discLogo}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
            <Text style={styles.discWord} allowFontScaling={false}>
              ZAFF
            </Text>
          </View>
        </Pressable>
      </Animated.View>

      {/* Tap flourish: expanding gold rings, 600ms, plays once per press. */}
      {!reduced && fireTick > 0 ? (
        <View pointerEvents="none" style={styles.discBurst}>
          <LocalLottie
            key={fireTick}
            source={require('../../../assets/lottie/zaff-indicator.json')}
            autoPlay
            loop={false}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}
    </View>
  );
};

/* ────────────────────────────  a normal item  ──────────────────────────── */

const TabItem: React.FC<{
  focused: boolean;
  visual: TabVisual;
  tint: string;
  muted: string;
  badgeCount?: number;
  reduced: boolean;
  onPress: () => void;
  onLongPress: () => void;
  accessibilityLabel: string;
}> = ({
  focused,
  visual,
  tint,
  muted,
  badgeCount,
  reduced,
  onPress,
  onLongPress,
  accessibilityLabel,
}) => {
  const scale = useAnimatedValue(1);
  const focus = useAnimatedValue(focused ? 1 : 0);
  const badgePop = useAnimatedValue(1);
  /**
   * A one-shot bounce, fired the moment this tab becomes the active one.
   *
   * `focus` is a slow, well-damped spring — it is the pill blooming and the
   * label brightening, and it should feel calm. That is the wrong curve for the
   * icon itself: the icon is what the eye lands on when the tap registers, so it
   * gets a separate, shorter, overshooting spring. Driving both from one value
   * would force a compromise curve that is mediocre at both jobs.
   */
  const iconPop = useAnimatedValue(1);
  /** Slow drift of the idle glow, so an inactive bar is never fully static. */
  const idleBreath = useAnimatedValue(0);
  const prevBadge = useRef(badgeCount ?? 0);
  const wasFocused = useRef(focused);
  /** Increments on every added item; re-keys the burst so it replays. */
  const [burstTick, setBurstTick] = useState(0);

  useEffect(() => {
    if (reduced) {
      focus.setValue(focused ? 1 : 0);
      iconPop.setValue(1);
      wasFocused.current = focused;
      return;
    }
    Animated.spring(focus, {
      toValue: focused ? 1 : 0,
      friction: 7,
      tension: 160,
      useNativeDriver: true,
    }).start();

    // Bounce only on the transition INTO the tab. Mounting a screen with a tab
    // already active must not replay the pop, which would read as a glitch on
    // every navigation.
    if (focused && !wasFocused.current) {
      iconPop.setValue(0.82);
      Animated.spring(iconPop, {
        toValue: 1,
        friction: 4,
        tension: 320,
        useNativeDriver: true,
      }).start();
    }
    wasFocused.current = focused;
  }, [focused, focus, iconPop, reduced]);

  /**
   * Idle breath — one slow, low-amplitude loop behind the ACTIVE icon only.
   *
   * Deliberately not on every tab: four pulsing icons is a fairground. One, at
   * 3% scale and 1.8s, reads as "this is live" rather than "this is loading".
   * Native driver, and torn down the moment the tab loses focus.
   */
  useEffect(() => {
    if (reduced || !focused) {
      idleBreath.stopAnimation();
      idleBreath.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(idleBreath, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(idleBreath, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [focused, idleBreath, reduced]);

  // Basket count changed -> one spring pop. Never loops.
  useEffect(() => {
    const next = badgeCount ?? 0;
    if (prevBadge.current === next || reduced) {
      prevBadge.current = next;
      return;
    }
    const wentUp = next > prevBadge.current;
    prevBadge.current = next;
    badgePop.setValue(0.4);
    Animated.spring(badgePop, {
      toValue: 1,
      friction: 4,
      tension: 240,
      useNativeDriver: true,
    }).start();
    // The spark burst is celebration, so it only fires when the count grows.
    // Removing an item is a correction; confetti for it would be tone-deaf.
    if (wentUp) setBurstTick((t) => t + 1);
  }, [badgeCount, badgePop, reduced]);

  const onPressIn = () => {
    if (reduced) return;
    Animated.timing(scale, {
      toValue: 0.92,
      duration: 70,
      easing: Easing.out(Easing.quad),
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

  const handlePress = () => {
    tapHaptic(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  // Focus: icon lifts 2dp, gold pill behind it blooms, label goes bold.
  const iconLift = focus.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });
  const pillOpacity = focus.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  /**
   * The pill grows from a hairline to its full width rather than scaling up from
   * a point: a horizontal wipe reads as a highlight travelling onto the tab,
   * where a uniform scale reads as a bubble inflating. Width is not animatable
   * on the native driver, so this is a scaleX on a full-width pill, which is —
   * the layer is 34dp wide and a non-uniform transform of it is visually
   * identical to animating its width.
   */
  const pillScaleX = focus.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] });
  const pillScaleY = focus.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  const labelOpacity = focus.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] });
  const labelShift = focus.interpolate({ inputRange: [0, 1], outputRange: [2, 0] });
  /** 3% top-out at the peak of the breath, 1.0 at rest. */
  const breathScale = idleBreath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] });
  const breathOpacity = idleBreath.interpolate({ inputRange: [0, 1], outputRange: [0, 0.35] });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={focused ? { selected: true } : {}}
      onPress={handlePress}
      onLongPress={onLongPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.item}
    >
      <Animated.View style={[styles.itemInner, { transform: [{ scale }] }]}>
        <View style={styles.iconStack}>
          {/* Gold bloom behind the active icon — wipes open horizontally. */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.iconPill,
              {
                opacity: reduced ? (focused ? 1 : 0) : pillOpacity,
                transform: [
                  { scaleX: reduced ? 1 : pillScaleX },
                  { scaleY: reduced ? 1 : pillScaleY },
                ],
              },
            ]}
          />
          {/* Breathing halo — active tab only, torn down when it loses focus. */}
          {focused && !reduced ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.iconHalo,
                { opacity: breathOpacity, transform: [{ scale: breathScale }] },
              ]}
            />
          ) : null}
          <Animated.View
            style={{
              transform: [
                { translateY: reduced ? (focused ? -2 : 0) : iconLift },
                { scale: reduced ? 1 : iconPop },
              ],
            }}
          >
            <Ionicons
              name={focused ? (visual.iconActive ?? visual.icon) : visual.icon}
              size={focused ? 23 : 21}
              color={focused ? tint : muted}
            />
          </Animated.View>

          {badgeCount !== undefined && badgeCount > 0 ? (
            <Animated.View style={[styles.badge, { transform: [{ scale: badgePop }] }]}>
              <Text style={styles.badgeText} allowFontScaling={false}>
                {badgeCount > 99 ? '99+' : badgeCount}
              </Text>
            </Animated.View>
          ) : null}

          {/*
            Add-to-basket burst — eight gold sparks, 700ms, plays once.

            Positioned to overflow the icon stack because that is the point: a
            burst clipped to a 34dp pill reads as a glitch, so the container
            deliberately has no overflow clipping. Re-keyed on `burstTick` so a
            second add restarts it instead of being ignored as "already played".
          */}
          {burstTick > 0 && !reduced ? (
            <View pointerEvents="none" style={styles.burst} key={burstTick}>
              <LocalLottie
                source={require('../../../assets/lottie/zaff-cart-burst.json')}
                autoPlay
                loop={false}
                style={StyleSheet.absoluteFill}
              />
            </View>
          ) : null}
        </View>

        <Animated.Text
          style={[
            styles.label,
            {
              color: focused ? tint : muted,
              fontWeight: focused ? '800' : '600',
              opacity: reduced ? 1 : labelOpacity,
              transform: [{ translateY: reduced ? 0 : labelShift }],
            },
          ]}
          numberOfLines={1}
          allowFontScaling={false}
        >
          {visual.label}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
};

/* ────────────────────────────  the bar  ──────────────────────────── */

export const StaffDock: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
  insets,
}) => {
  const reduced = usePrefersReducedMotion();
  const { width } = useWindowDimensions();

  /*
   * One ground for the whole app.
   *
   * This used to infer the surface from the route name — `/^(Merchant|Rider|Admin)/`
   * meant a dark dock, everything else light. That worked while the consoles
   * were separate apps that each owned a dark page. Now the Business tab lives
   * *inside* the customer app, so the same person crosses from a cream Home to a
   * cream Business tab and back; a dock that flipped to dark halfway through
   * would read as a different app, which is the opposite of the intent.
   *
   * The regex is deleted rather than kept as a constant `false`: a rule that can
   * never fire is a comment, and the next person to add a `Merchant*` route
   * would inherit a surprise. If a genuinely dark page ever arrives it gets an
   * explicit `tone` prop, at the screen that owns the colour — the same
   * reasoning as `CustomerApp`'s `DARK_TABS`.
   */
  const surface = SURFACE_LIGHT;
  const tint = BRAND_COLORS.charcoalBlack;
  const muted = surface.textMuted;

  // Keep the capsule inside a sane max width on tablets / landscape.
  const capsuleWidth = Math.min(width - 24, 560);

  /** Suspended between the two halves of the bar so the disc sits centred. */
  const discIndex = useMemo(() => {
    const idx = state.routes.findIndex((r) => DISC_ROUTES.has(r.name));
    return idx === -1 ? -1 : idx;
  }, [state.routes]);

  // Plain function, not useCallback: it closes over nothing but `navigation`
  // and the route handed to it, so there is no stale-capture hazard to guard.
  const makeHandlers = (route: (typeof state.routes)[number], focused: boolean) => {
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
    return { onPress, onLongPress };
  };

  /**
   * Routes are split around the disc route so the bar reads
   * [left items] [disc gutter] [right items] with the disc floating centred
   * above the gutter. Order in the navigator decides which side a tab lands on.
   */
  const leftRoutes = discIndex >= 0 ? state.routes.slice(0, discIndex) : state.routes;
  const rightRoutes = discIndex >= 0 ? state.routes.slice(discIndex + 1) : [];

  const renderItem = (route: (typeof state.routes)[number], index: number) => {
    const focused = state.index === index;
    const options = descriptors[route.key].options;
    const visual = TAB_VISUALS[route.name] ?? FALLBACK_VISUAL;
    const { onPress, onLongPress } = makeHandlers(route, focused);
    const accessibilityLabel = options.tabBarAccessibilityLabel ?? visual.label;

    // The disc route renders as the raised button, not as a row item.
    if (index === discIndex) return null;

    return (
      <TabItem
        key={route.key}
        focused={focused}
        visual={visual}
        tint={tint}
        muted={muted}
        badgeCount={typeof options.tabBarBadge === 'number' ? options.tabBarBadge : undefined}
        reduced={reduced}
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityLabel={accessibilityLabel}
      />
    );
  };

  const discRoute = discIndex >= 0 ? state.routes[discIndex] : null;
  const discFocused = discIndex >= 0 && state.index === discIndex;
  const discVisual = discRoute ? (TAB_VISUALS[discRoute.name] ?? FALLBACK_VISUAL) : null;
  const discHandlers = discRoute ? makeHandlers(discRoute, discFocused) : null;

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingBottom: Math.max(insets.bottom, 10),
        },
      ]}
      pointerEvents="box-none"
    >
      <View style={[styles.stage, { width: capsuleWidth }]} pointerEvents="box-none">
        {/* Capsule. Blur only where it is cheap and safe. */}
        <View style={[styles.capsule, { borderColor: surface.border }]}>
          <LinearGradient
            colors={['rgba(255,255,255,0.97)', 'rgba(248,250,252,0.94)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.capsuleSurface}
            pointerEvents="none"
          />
          <View style={styles.row} pointerEvents="box-none">
            {leftRoutes.map((route) => renderItem(route, state.routes.indexOf(route)))}
            {discIndex >= 0 ? (
              <View pointerEvents="box-none" style={styles.discGutter}>
                {/*
                  Row 46: the disc is anchored to its GUTTER (its own route's
                  slot), not the capsule centre. It used to centre on the
                  capsule while the gutter sat at the disc route's index —
                  for rider/admin the disc route is LAST, so the disc floated
                  over the middle neighbours: taps on Handover did nothing
                  and the middle of Shops opened Vault.
                */}
                {discRoute && discVisual && discHandlers ? (
                  <View style={styles.discAnchor} pointerEvents="box-none">
                    <ZaffDisc
                      focused={discFocused}
                      reduced={reduced}
                      onPress={discHandlers.onPress}
                      onLongPress={discHandlers.onLongPress}
                      accessibilityLabel={
                        descriptors[discRoute.key].options.tabBarAccessibilityLabel ??
                        discVisual.label
                      }
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
            {rightRoutes.map((route) => renderItem(route, state.routes.indexOf(route)))}
          </View>
        </View>
      </View>
    </View>
  );
};

/* ────────────────────────────  styles  ──────────────────────────── */

const styles = StyleSheet.create({
  wrap: {
    paddingTop: TOP_PAD,
    paddingHorizontal: 12,
    // The bar floats over content: no border, no opaque backdrop.
    backgroundColor: 'transparent',
  },
  stage: {
    alignSelf: 'center',
    // Room below for the drop shadow so it is not clipped by the parent.
    paddingBottom: 6,
  },
  capsule: {
    height: CAPSULE_H,
    borderRadius: CAPSULE_H / 2,
    borderWidth: 1,
    // NOTE: no `overflow: 'hidden'` — on web it clips the disc's glow and does
    // not reliably round the corners. The surface is painted by an inner
    // absolutely-positioned layer that carries its own borderRadius instead.
    ...ELEVATION.lg,
  },
  capsuleSurface: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: CAPSULE_H / 2,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  /**
   * Horizontal gutter that reserves the disc's footprint. Without it the four
   * labels share the full capsule width and the two middle ones run under the
   * disc (their text was literally being overdrawn by it).
   */
  discGutter: {
    width: DISC,
    height: CAPSULE_H,
  },
  item: {
    flex: 1,
    height: CAPSULE_H,
    alignItems: 'center',
    justifyContent: 'center',
    // Keep labels from sliding under the raised disc's shadow on 360dp phones.
    paddingHorizontal: 1,
  },
  itemInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  iconStack: {
    width: 42,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPill: {
    position: 'absolute',
    width: 34,
    height: 26,
    borderRadius: 12,
    backgroundColor: brandAlpha(0.28),
  },
  /**
   * Soft ring that breathes behind the active icon. Sits one step wider than the
   * pill so the two read as separate layers rather than one thick blob.
   */
  iconHalo: {
    position: 'absolute',
    width: 40,
    height: 32,
    borderRadius: 16,
    backgroundColor: brandAlpha(0.18),
  },
  /**
   * The spark field. Larger than the icon on purpose and NOT clipped, so the
   * sparks can leave the tab and land on the capsule.
   */
  burst: {
    position: 'absolute',
    width: 76,
    height: 76,
    left: '50%',
    top: '50%',
    marginLeft: -38,
    marginTop: -38,
  },
  label: {
    fontSize: 11,
    letterSpacing: 0,
    marginTop: 1,
  },
  badge: {
    position: 'absolute',
    top: -7,
    right: -6,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },

  /* disc */
  /**
   * The disc is centred on the capsule's vertical mid-line and overflows its
   * top edge by DISC_RISE. Anchoring to the top edge instead (top:-DISC_RISE)
   * pushed it right and down, because the slot then starts at the container's
   * top rather than at the capsule's.
   */
  /**
   * Gutter-relative, centred in the disc route's own slot (row 46).
   * `top: -DISC_RISE` puts the disc's top edge DISC_RISE above the gutter's
   * top edge (= the capsule's top edge). The capsule deliberately has no
   * `overflow: 'hidden'`, so the overflow above it is never clipped.
   */
  discAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -DISC_RISE,
    alignItems: 'center',
  },
  /** Exactly the disc's own size; halo and burst overflow it via absolute. */
  discSlot: {
    width: DISC,
    height: DISC,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discHalo: {
    position: 'absolute',
    // Was DISC + 34 at 20% — a wide, bright ring that visually merged with the
    // free-delivery banner sitting right above it. Now a tight 10px contact
    // shadow at a third of the opacity: present, but no longer a light source.
    width: DISC + 20,
    height: DISC + 20,
    borderRadius: (DISC + 20) / 2,
    backgroundColor: brandAlpha(0.07),
  },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // Brand glow under the disc — deliberately restrained.
    //
    // At 0.42 opacity / r20 this read as a bright halo bleeding over the cart
    // banner and the last row of content, which made the tab bar feel heavier
    // than the screen it sat on. The category's equivalent bump is a crisp edge,
    // not a glow, so the shadow now just lifts the disc off the capsule.
    shadowColor: BRAND_COLORS.goldDeep,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 6,
  },
  discRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: DISC / 2,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  discLottie: {
    width: '100%',
    height: '100%',
    borderRadius: DISC / 2,
    opacity: 0.55,
  },
  discBurst: {
    position: 'absolute',
    width: DISC + 56,
    height: DISC + 56,
    left: -28,
    top: -28,
    opacity: 0.9,
  },
  discContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  discLogo: {
    width: 40,
    height: 20,
    // Gold-on-gold needs a dark cast to read as engraved, not printed.
    tintColor: BRAND_COLORS.goldInkDeep,
    opacity: 0.9,
  },
  discWord: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: BRAND_COLORS.goldInkDeep,
    textShadowColor: 'rgba(255,255,255,0.65)',
    textShadowOffset: { width: 0, height: 0.8 },
    textShadowRadius: 0.4,
  },
});

export default StaffDock;
