/**
 * ZaffTabBar — the notched bottom navigation dock.
 *
 * ```
 *            ╭──────╮              ← 66dp gold disc, 30% proud of the bar
 *   ┌────────┴──────┴────────┐     ← concave cradle, tangent fillets, no corners
 *   │ Home  Explore   Basket  │  Orders
 *   └─────────────────────────┘
 * ```
 * and, floating 10dp above it, the sticky cart pill.
 *
 * ## Why this replaces the capsule design rather than extending it
 *
 * The previous bar was a floating pill: a rounded rectangle with a disc sitting
 * *on* it. Its silhouette has no relationship to the disc, so the disc reads as
 * an unrelated circle parked on a lozenge. The brief asks for a cradle — the bar
 * has to *hold* the button. That is a shape change, not a style change, hence a
 * new component: the old one's geometry constants (capsule height, disc rise,
 * gutter width) have no meaning here.
 *
 * ## The notch
 *
 * One SVG path fills the whole bar, including its notched top edge. The numbers
 * come from `notchGeometry.ts`, which is unit-tested: concentric with the disc,
 * 2dp clearance, tangent fillets, no `NaN` at any width. See that file for why
 * each of those invariants exists.
 *
 * ## Blur, honestly
 *
 * `expo-blur` is not a dependency of this app, so a translucent bar cannot use a
 * real backdrop filter on native. Rather than fake it with a solid fill and
 * claim a blur that is not there:
 *
 *   - **Web** gets a real `backdropFilter` through the platform stylesheet below.
 *   - **iOS/Android** get a high-opacity gradient of the same cream, which is
 *     what the brief's "translucent warm off-white" resolves to once there is no
 *     blur to see through. Adding `expo-blur` later is a one-line swap at the
 *     `<Svg>`'s sibling.
 *
 * Using `BlurView` from a package that is not installed would crash on mount, so
 * that is not an option at all.
 *
 * ## Layering
 *
 * The bar's own `overflow` must stay visible so the disc can rise above it. The
 * notched surface is the SVG, which is clipped to its own path — so nothing can
 * paint outside the silhouette except the disc, which is intentional.
 */
import React, { useMemo } from 'react';
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { LinearGradient as SvgLinearGradient, Path, Stop as SvgStop } from 'react-native-svg';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import { MOTION, Z_INDEX } from '@zaff-it/shared/tokens';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { TabBarItem, type TabVisual } from './TabBarItem';
import { ZaffDisc } from './ZaffDisc';
import {
  DISC_SIZE,
  buildBarPath,
  notchGeometry,
} from './notchGeometry';
import { StickyCartPill, type StickyCartPillProps } from './StickyCartPill';
import { CartFlightLayer } from './CartFlightLayer';
import { resetScrollSignal, useScrollHiddenBar } from './useScrollVisibility';

/* ─────────────────────────────── geometry ─────────────────────────────── */

/**
 * Height of the bar *below* its notched top edge.
 *
 * 88dp is taller than a plain tab bar on purpose. The cradle's lowest point sits
 * 54.2dp below the top edge, so a 72dp bar would leave only 17.8dp of wall under
 * the notch — the tab labels would sit *in* the cradle's shadow and the bar
 * would look pinched. 88dp leaves 33.8dp, which is a label row plus breathing
 * room. Shorter bars are supported (the geometry scales its dip rather than
 * cutting through), but this is the height the proportions were drawn for.
 */
const BAR_HEIGHT = 88;

/**
 * How far the bar sits from the screen's left and right edges.
 *
 * The dock is inset — it does not span the full width — so its rounded corners
 * are visible on both sides. The cart pill uses the same 16dp gutter, which is
 * what makes the two read as one column of floating chrome.
 */
const BAR_GUTTER = 16;

/* ─────────────────────────────── visuals ─────────────────────────────── */

/**
 * Per-route icons and labels.
 *
 * Customer routes mirror the brief exactly. The console routes keep their
 * existing labels: the bar is shared by four navigators, and a merchant losing
 * the word "Stock" because the customer chrome changed would be a regression.
 */
const TAB_VISUALS: Record<string, TabVisual> = {
  /* Customer — the brief's set */
  HomeTab: { icon: 'home-outline', iconActive: 'home', label: 'Home' },
  ExploreTab: { icon: 'compass-outline', iconActive: 'compass', label: 'Explore' },
  CartTab: { icon: 'basket-outline', iconActive: 'basket', label: 'Basket' },
  TrackingTab: { icon: 'receipt-outline', iconActive: 'receipt', label: 'Orders' },
  AccountTab: { icon: 'person-outline', iconActive: 'person', label: 'Account' },
  /* Merchant */
  MerchantOrders: { icon: 'receipt-outline', iconActive: 'receipt', label: 'Orders' },
  MerchantCatalog: { icon: 'cube-outline', iconActive: 'cube', label: 'Stock' },
  MerchantKhata: { icon: 'wallet-outline', iconActive: 'wallet', label: 'Khata' },
  MerchantStore: { icon: 'storefront-outline', iconActive: 'storefront', label: 'Store' },
  MerchantAds: { icon: 'megaphone-outline', iconActive: 'megaphone', label: 'Ads' },
  /* Rider */
  RiderDuty: { icon: 'bicycle-outline', iconActive: 'bicycle', label: 'Duty' },
  RiderEarnings: { icon: 'cash-outline', iconActive: 'cash', label: 'Earnings' },
  RiderProfile: { icon: 'shield-checkmark-outline', iconActive: 'shield-checkmark', label: 'KYC' },
  /* Admin */
  AdminApprovals: { icon: 'shield-checkmark-outline', iconActive: 'shield-checkmark', label: 'Approve' },
  AdminCatalog: { icon: 'checkmark-done-outline', iconActive: 'checkmark-done', label: 'Catalog' },
  AdminRadar: { icon: 'pulse-outline', iconActive: 'pulse', label: 'Radar' },
  AdminMerchants: { icon: 'business-outline', iconActive: 'business', label: 'Shops' },
  AdminVault: { icon: 'lock-closed-outline', iconActive: 'lock-closed', label: 'Vault' },
  AdminGeofence: { icon: 'map-outline', iconActive: 'map', label: 'Zones' },
};

const FALLBACK_VISUAL: TabVisual = { icon: 'ellipse-outline', iconActive: 'ellipse', label: '' };

/**
 * Which route the raised disc opens.
 *
 * The disc is the centre slot, so exactly one route is pulled out of the row and
 * rendered as the button. `AccountTab` is the customer's fifth destination and
 * sits third in the navigator, which is what puts it in the middle.
 */
const DISC_ROUTES = new Set(['AccountTab', 'MerchantStore', 'RiderProfile', 'AdminVault']);

/* ─────────────────────────────── haptics ─────────────────────────────── */

/**
 * Haptics are a native nicety and a web no-op. `impactAsync` can reject on some
 * browsers, so it is fire-and-forget and never awaited.
 */
const tapHaptic = (style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) => {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.impactAsync(style);
  } catch {
    /* decorative; never let it break a navigation */
  }
};

/* ─────────────────────────────── component ─────────────────────────────── */

export interface ZaffTabBarProps extends BottomTabBarProps {
  /**
   * Changes on every basket mutation. Forwarded to the pill so it pops in step
   * with the flight that is landing, and used as the flight layer's cue.
   */
  cartPulseKey?: number;
  /**
   * Cart summary for the floating pill. Omit to hide it (merchant, rider and
   * admin consoles have no basket).
   */
  cart?: Omit<StickyCartPillProps, 'bottomOffset'> | null;
}

export function ZaffTabBar({
  state,
  descriptors,
  navigation,
  insets,
  cart,
  cartPulseKey,
}: ZaffTabBarProps): React.ReactElement {
  const reduced = usePrefersReducedMotion();
  /*
   * The pill's measured position, captured here and read by the flight layer so
   * tokens land exactly on the pill rather than near a hard-coded guess.
   */
  const pillRef = React.useRef<View | null>(null);
  /*
   * The pill's recent-thumb cluster, which is where a flying item should land.
   * Measured from the pill itself so the token meets the thumbnails instead of
   * the pill's geometric midpoint.
   */
  const cartLandingRef = React.useRef<View | null>(null);

  const { width: windowWidth } = useWindowDimensions();
  const safeInsets = useSafeAreaInsets();

  /*
   * Safe-area padding: the navigator passes `insets` (bottom = gesture bar), and
   * the hook is the fallback when it does not. Taking the larger of the two
   * avoids the bar floating above the home indicator on iOS while also not
   * double-padding when both report the same value.
   */
  const bottomInset = Math.max(insets?.bottom ?? 0, safeInsets.bottom, 8);

  /*
   * The bar spans the window minus its gutters. `useWindowDimensions` rather than
   * `onLayout` because the SVG path is derived from the width: an `onLayout`
   * measurement would paint the bar one frame late at the wrong size, which is
   * visible as a flash on every mount and rotation.
   */
  const barWidth = Math.max(0, windowWidth - BAR_GUTTER * 2);

  const geo = useMemo(() => notchGeometry(barWidth, BAR_HEIGHT), [barWidth]);
  const barPath = useMemo(() => buildBarPath(geo), [geo]);

  /*
   * Auto-hide. The bar — dock and pill together — slides down out of the way
   * while the user reads forward, and slides back when they scroll the other way
   * or stop. One animated value drives both, so they can never separate.
   */
  const scrollHidden = useScrollHiddenBar();

  /*
   * A tab switch is a fresh page, so the scroll history must not carry over: a
   * screen scrolled to 2000dp handing over to one at the top looks like a 2000dp
   * backward scroll, which would pop the bar open with no gesture behind it.
   * Tying the reset to the route index means it runs exactly once per switch.
   */
  const focusedRouteKey = state.routes[state.index]?.key;
  React.useEffect(() => {
    resetScrollSignal();
  }, [focusedRouteKey]);
  const hideProgress = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    if (reduced) {
      hideProgress.setValue(scrollHidden ? 1 : 0);
      return;
    }
    Animated.timing(hideProgress, {
      toValue: scrollHidden ? 1 : 0,
      duration: MOTION.smooth,
      easing: scrollHidden ? Easing.in(Easing.cubic) : Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [hideProgress, reduced, scrollHidden]);

  /*
   * How far the bar travels. It must clear its own height *plus* the disc's
   * rise, or the ZAFF disc stays poking above the screen edge like a fin. The
   * pill needs the same travel: it floats above the bar, so hiding the bar alone
   * would leave the pill hovering over nothing.
   */
  const travel = BAR_HEIGHT + geo.discRise + bottomInset + 16;
  const barTranslateY = hideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, travel],
  });
  /* The pill sits ~10dp above the bar's top edge, so it moves slightly further. */
  const pillTranslateY = hideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, travel + 8],
  });
  /*
   * The bar's travel is measured from the bar, but the pill is not the same
   * height: at the end of the slide a strip of its top edge can still sit above
   * the screen edge. Fading it all the way out removes that remnant without
   * needing to measure the pill, and the remaining translation keeps the motion
   * reading as "dropping away" rather than "switching off".
   */
  const hideOpacity = hideProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });


  const discIndex = useMemo(
    () => state.routes.findIndex((route) => DISC_ROUTES.has(route.name)),
    [state.routes],
  );

  const makeHandlers = (route: (typeof state.routes)[number], focused: boolean) => {
    const onPress = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) {
        navigation.navigate(route.name, route.params);
      }
    };
    const onLongPress = () => {
      navigation.emit({ type: 'tabLongPress', target: route.key });
    };
    return { onPress, onLongPress };
  };

  /* Routes split around the disc so the row reads [left] [disc] [right]. */
  const leftRoutes = discIndex >= 0 ? state.routes.slice(0, discIndex) : state.routes;
  const rightRoutes = discIndex >= 0 ? state.routes.slice(discIndex + 1) : [];

  const renderItem = (route: (typeof state.routes)[number]) => {
    const index = state.routes.indexOf(route);
    if (index === discIndex) return null;

    const focused = state.index === index;
    const options = descriptors[route.key].options;
    const visual = TAB_VISUALS[route.name] ?? FALLBACK_VISUAL;
    const { onPress, onLongPress } = makeHandlers(route, focused);

    return (
      <TabBarItem
        key={route.key}
        visual={visual}
        focused={focused}
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityLabel={options.tabBarAccessibilityLabel ?? visual.label}
        // React Navigation types `tabBarBadge` as number | string; only numbers
        // are drawn as a counter, strings fall through to the label.
        badgeCount={typeof options.tabBarBadge === 'number' ? options.tabBarBadge : undefined}
        reduceMotion={reduced}
        onPressFeedback={() => tapHaptic(Haptics.ImpactFeedbackStyle.Light)}
        compact={barWidth < 340}
      />
    );
  };

  const discRoute = discIndex >= 0 ? state.routes[discIndex] : null;
  const discFocused = discIndex >= 0 && state.index === discIndex;
  const discVisual = discRoute ? TAB_VISUALS[discRoute.name] ?? FALLBACK_VISUAL : null;
  const discHandlers = discRoute ? makeHandlers(discRoute, discFocused) : null;

  return (
    <>
      {/*
        Cart pill. Rendered before the bar so it stacks beneath the disc, and
        positioned from the bar's own top edge (85 = 72 bar + 10 gap + 3).
      */}
      {cart ? (
        <StickyCartPill
          {...cart}
          bottomOffset={bottomInset}
          barHeight={BAR_HEIGHT}
          reduceMotion={reduced}
          pulseKey={cartPulseKey}
          containerRef={pillRef}
          landingRef={cartLandingRef}
          translateY={pillTranslateY}
          opacity={hideOpacity}
        />
      ) : null}

      {/*
        Tokens fly above everything in the bar's own subtree. Rendered after the
        pill so a token lands *over* the pill it is entering, and clipped by
        nothing — the layer is a full-screen absolute view.
      */}
      {/* Always mounted: the puff for the *last* item leaves after the pill has
          unmounted, and the layer remembers the pill's last position. */}
      <CartFlightLayer targetRef={cartLandingRef} reduceMotion={reduced} />

      <Animated.View
        style={[
          styles.wrap,
          {
            paddingBottom: bottomInset,
            paddingHorizontal: BAR_GUTTER,
            // Enough headroom above the bar for the disc's rise plus its shadow.
            paddingTop: geo.discRise + 10,
            transform: [{ translateY: barTranslateY }],
          },
        ]}
        // The bar's own box is mostly transparent (the disc lives above the
        // silhouette); `box-none` lets taps pass to the screen in that margin.
        pointerEvents="box-none"
      >
        <View
          style={[styles.stage, { height: BAR_HEIGHT }, Platform.OS === 'web' && styles.stageWeb]}
          pointerEvents="box-none"
        >
          {/*
            The bar surface. `width: '100%'` on the SVG with the same viewBox as
            the geometry means the path is never stretched: barWidth is measured
            in dp and the path was computed in dp.
          */}
          {/*
            The bar's silhouette. The gradient is declared *inside* the SVG (see
            `BarSurfaceDefs`) rather than painted as a sibling view: a sibling
            view is a rounded rectangle, so it would square off the notch and the
            corners. One path, one fill, no seams.
          */}
          <Svg
            width={barWidth}
            height={BAR_HEIGHT}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <BarSurfaceDefs />
            <Path d={barPath} fill="url(#barSurface)" />
            <Path
              d={barPath}
              fill="none"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth={1}
            />
          </Svg>

          <View style={styles.row} pointerEvents="box-none">
            {leftRoutes.map(renderItem)}

            {/* Reserve the disc's footprint so the two inner labels do not run
                under it. Slightly narrower than the disc: the cradle already
                takes the visual space. */}
            {discIndex >= 0 ? <View style={{ width: DISC_SIZE - 24 }} pointerEvents="none" /> : null}

            {rightRoutes.map(renderItem)}
          </View>

          {/*
            The disc. Anchored so its centre lands on the cradle's centre: the
            cradle centre is `geo.cy` below the bar's top edge, so the disc's top
            is `geo.cy - DISC_SIZE / 2` — which is exactly `-geo.discRise`.
          */}
          {discRoute && discVisual && discHandlers ? (
            <View
              style={[styles.discAnchor, { top: -geo.discRise }]}
              pointerEvents="box-none"
            >
              <ZaffDisc
                focused={discFocused}
                reduceMotion={reduced}
                onPress={discHandlers.onPress}
                onLongPress={discHandlers.onLongPress}
                accessibilityLabel={
                  descriptors[discRoute.key].options.tabBarAccessibilityLabel ?? discVisual.label
                }
                onPressFeedback={() => tapHaptic(Haptics.ImpactFeedbackStyle.Medium)}
              />
            </View>
          ) : null}
        </View>
      </Animated.View>
    </>
  );
}

/**
 * The bar's surface gradient.
 *
 * Declared in SVG space so it fills the *path*, not the path's bounding box —
 * which is what keeps the notch and the rounded corners shaded correctly. A
 * translucent cream, top to bottom, per the brief.
 *
 * `expo-blur` is not installed, so the "subtle blur" is approximated by
 * transparency plus a hairline white top edge; on web the wrapper also sets a
 * real `backdropFilter`. See the file header.
 */
function BarSurfaceDefs(): React.ReactElement {
  return (
    <>
      <SvgLinearGradient id="barSurface" x1="0" y1="0" x2="0" y2="1">
        {/*
          Half-transparent by design: the dock floats over content, and at full
          opacity it read as an opaque slab bolted to the bottom of the screen.
          At 0.5 the product cards scrolling underneath stay faintly visible, the
          bar's silhouette still holds (the hairline stroke and the notch do the
          shape work), and the tab labels keep their contrast because the text
          sits on the *content*, not on the fill.

          The tint is warm cream rather than white so that 50% still reads as
          paper: white over a cream page looks grey, cream over cream looks like
          the page continuing under glass.
        */}
        <SvgStop offset="0" stopColor="#FFFCF4" stopOpacity={0.52} />
        <SvgStop offset="0.55" stopColor="#FDF8EC" stopOpacity={0.5} />
        <SvgStop offset="1" stopColor="#F5EDDD" stopOpacity={0.5} />
      </SvgLinearGradient>
    </>
  );
}

/* ─────────────────────────────── styles ─────────────────────────────── */

const styles = StyleSheet.create({
  wrap: {
    // Floats over content: no opaque backdrop of its own.
    backgroundColor: 'transparent',
    zIndex: Z_INDEX.tabBar,
  },
  stage: {
    // `position: relative` is implicit in RN; the disc anchors to this box.
    justifyContent: 'flex-end',
  },
  /**
   * A real backdrop blur, web only.
   *
   * This is the one platform where the brief's `blur(12px)` can be honoured
   * without adding a native dependency. It is applied to the stage rather than
   * the SVG so the cream gradient inside the path still shows through; the
   * combination is what "translucent warm off-white with backdrop blur" means.
   */
  stageWeb: {
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
  } as object,
  row: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    // The disc's gutter is a flex sibling; padding keeps items off the round
    // corners of the bar so no label sits on a curve.
    paddingHorizontal: 6,
  },
  discAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});

/** Exported so screens can pad content by the bar's real height. */
export function useBottomBarHeight(): number {
  const insets = useSafeAreaInsets();
  const geo = useMemo(() => notchGeometry(1, BAR_HEIGHT), []);
  return geo.discRise + BAR_HEIGHT + Math.max(insets.bottom, 8);
}

export { TAB_VISUALS, DISC_ROUTES, BAR_HEIGHT, BAR_GUTTER };
export default ZaffTabBar;
