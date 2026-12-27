/**
 * CustomerDock — the notched bottom navigation dock for customer tabs.
 *
 * (File was `components/ZaffTabBar.tsx`. It is now one of two docks, so it is
 * named for its audience. `StaffDock` is the merchant/rider bar.)
 *
 * ```
 *            ╭──────╮              ← 62dp gold disc, 30% proud of the bar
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
 * ## Glass surface
 *
 * The dock uses the same frosted-glass material as `GlassPanel`: the
 * translucent fill and lit rim come from `GLASS_PALETTE`, and on web a
 * backdrop blur is clipped to the dock's own SVG path (`glassPathBlurStyle`).
 * The silhouette is notched, so a rounded-rectangle View cannot express it;
 * the dock reuses the material instead of the component.
 *
 * ## Layering
 *
 * The bar's own `overflow` must stay visible so the disc can rise above it. The
 * notched surface is the SVG, which is clipped to its own path — so nothing can
 * paint outside the silhouette except the disc, which is intentional.
 */
import React, { useMemo } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  type ViewInstance,
  useWindowDimensions,
  View,
} from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { LinearGradient as SvgLinearGradient, Path, Stop as SvgStop } from 'react-native-svg';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import { Z_INDEX } from '@zaff-it/shared/tokens';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { TabBarItem, type TabVisual } from '../components/TabBarItem';
import { ZaffDisc } from '../components/ZaffDisc';
import { DISC_SIZE, buildBarPath, notchGeometry } from '../notchGeometry';
import { StickyCartPill, type StickyCartPillProps } from '@/core/cart/components/StickyCartPill';
import { SADDLE_GAP } from './saddleGeometry';
import { GlassPanel, GLASS_PALETTE, glassPathBlurStyle } from '@/shared/ui';
import { CartFlightLayer } from '@/core/cart/components/CartFlightLayer';
import { resetScrollSignal, useScrollHiddenBar } from '../useScrollVisibility';
import { resolveCartPillDensity } from '@/core/cart/visibility/cartPillRules';
import { DOCK_BAR_HEIGHT as BAR_HEIGHT, DOCK_BOTTOM_GUTTER } from '../useDockHeight';

/* ─────────────────────────────── geometry ─────────────────────────────── */

/**
 * Height of the bar *below* its notched top edge — 68dp, the approved spec.
 *
 * The cradle's lowest point sits ~51.4dp below the top edge, which leaves ~17dp
 * of wall under the notch. That is tight on purpose: the dock is a *slim* pill,
 * and the notch is in the centre where no tab sits, so the wall only has to carry
 * the shape — the label row reads in the full height at the ends.
 *
 * The dock is also inset now (12dp gutters) and floats clear of the screen edge,
 * which is what lets a 68dp object carry the cradle that used to need 88dp: with
 * the disc cradled *into* the top edge rather than sitting on it, most of the old
 * bar's height was empty space under a notch that never reached it.
 */

const BAR_GUTTER = 12;

/*
 * The pill dock (the warm-minimalist spec).
 *
 * A flat 64dp capsule with 16dp gutters and a 32dp radius, the raised ZAFF
 * button sitting proud of its top edge. No cradle, no notch: the button is an
 * object *above* the bar rather than a negative-space cut into it, which is why
 * this variant needs no geometry at all — only the rise.
 *
 * The numbers live here rather than in the style block because the dock's own
 * travel (`dockTravel`) has to include the rise: a bar that slides down by less
 * than its raised button's height leaves a gold fin poking over the edge.
 */
const PILL_HEIGHT = 64;
const PILL_RADIUS = 32;
const PILL_GUTTER = 16;
/** How far the disc's bottom overlaps the pill's top edge. */
const PILL_DISC_OVERLAP = 20;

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
  HomeTab: { icon: 'home-outline', iconActive: 'home', labelKey: 'navHome', label: 'Home' },
  ExploreTab: {
    icon: 'compass-outline',
    iconActive: 'compass',
    labelKey: 'navExplore',
    label: 'Explore',
  },
  CartTab: { icon: 'basket-outline', iconActive: 'basket', labelKey: 'navBasket', label: 'Basket' },
  TrackingTab: {
    icon: 'receipt-outline',
    iconActive: 'receipt',
    labelKey: 'navOrders',
    label: 'Orders',
  },
  AccountTab: {
    icon: 'person-outline',
    iconActive: 'person',
    labelKey: 'navAccount',
    label: 'Account',
  },
  /* The console, as a tab inside the customer app (see BusinessTabs). Every other
   * navigator's routes are in TAB_VISUALS except this one, so without it the
   * Business tab rendered a blank circle. */
  BusinessTab: { icon: 'business-outline', iconActive: 'business', label: 'Business' },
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

export interface CustomerDockProps extends BottomTabBarProps {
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
  /**
   * Toggle the Zaff Hub bottom sheet. When provided, the centre disc opens the
   * hub instead of navigating to its tab route.
   */
  onZaffHubToggle?: () => void;
  /** Whether the Zaff Hub is currently open (drives the disc morph). */
  zaffHubOpen?: boolean;
  /**
   * The page tone the dock is floating over.
   *
   * The dock has no plate of its own any more — its ground has to *be* the page
   * colour, or it reads as a slab again. Cream screens and the dark home hero do
   * not share a palette, so the caller (which already knows its own surface)
   * says which one it is; the dock picks the matching ground ramp.
   */
  tone?: 'cream' | 'dark';
  /**
   * Which docker the customer sees.
   *
   * `saddle` is the notched bar the consoles, riders and admin still use.
   * `pill` is the warm-minimalist flat capsule (see `PILL_HEIGHT`): same
   * behaviour — scroll-hide, cart pill, flight layer, haptics — different paint
   * and one different number (the disc's rise). Sharing the component rather than
   * forking it is deliberate: a second dock would drift, and the cart pill's
   * offset maths is exactly the thing that must not be written twice.
   */
  variant?: 'saddle' | 'pill';
}

export function CustomerDock({
  state,
  descriptors,
  navigation,
  insets,
  cart,
  cartPulseKey,
  tone = 'cream',
  variant = 'saddle',
  onZaffHubToggle,
  zaffHubOpen = false,
}: CustomerDockProps): React.ReactElement {
  const isPill = variant === 'pill';
  const reduced = usePrefersReducedMotion();
  /*
   * The pill's measured position, captured here and read by the flight layer so
   * tokens land exactly on the pill rather than near a hard-coded guess.
   */
  const pillRef = React.useRef<ViewInstance | null>(null);

  const { width: windowWidth } = useWindowDimensions();
  const [measuredStageWidth, setMeasuredStageWidth] = React.useState(0);
  const safeInsets = useSafeAreaInsets();

  /*
   * Safe-area padding: the navigator passes `insets` (bottom = gesture bar), and
   * the hook is the fallback when it does not. Taking the larger of the two
   * avoids the bar floating above the home indicator on iOS while also not
   * double-padding when both report the same value.
   */
  const bottomInset = Math.max(insets?.bottom ?? 0, safeInsets.bottom, DOCK_BOTTOM_GUTTER);

  /*
   * The bar spans the window minus its gutters. `useWindowDimensions` rather than
   * `onLayout` on native because the SVG path is derived from the width: an `onLayout`
   * measurement would paint the bar one frame late at the wrong size, which is
   * visible as a flash on every mount and rotation. On web, the app can live inside
   * a narrower centred column than the browser window, so `stage`'s laid-out width wins.
   */
  const barWidth =
    Platform.OS === 'web' && measuredStageWidth > 0
      ? measuredStageWidth
      : Math.max(0, windowWidth - BAR_GUTTER * 2);

  const geo = useMemo(() => notchGeometry(barWidth, BAR_HEIGHT), [barWidth]);
  const barPath = useMemo(() => buildBarPath(geo), [geo]);

  /* The disc's rise above the bar's top edge, whichever silhouette is drawn. */
  const discRise = isPill ? DISC_SIZE - PILL_DISC_OVERLAP : geo.discRise;
  const stageHeight = isPill ? PILL_HEIGHT : BAR_HEIGHT;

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
  /*
   * The dock and the pill are driven by one value on purpose, but they do not
   * travel the same distance — see `dockTravel` / `pillTravel` below. Both are
   * native-driver transforms, so the whole gesture runs on the UI thread: no
   * bridge traffic per frame, no React re-render, nothing that can drop a frame
   * while the user is flicking.
   */
  const hideProgress = useAnimatedValue(0);

  React.useEffect(() => {
    if (reduced) {
      hideProgress.setValue(scrollHidden ? 1 : 0);
      return;
    }
    /*
     * A spring, not a timing curve, and a soft one.
     *
     * `springSnappy` was too eager: it covered the first third of the distance
     * in a single frame, which on a slab this wide reads as a jump cut rather
     * than a slide. This tuning keeps the same total travel time (~280ms) but
     * spreads the first frames over more distance steps, so the eye can follow
     * the bar leaving.
     *
     * A spring also handles interruption for free: scrolling back up mid-exit
     * redirects from the current velocity instead of restarting from zero, which
     * is what stops a fast scrub from looking like a stutter.
     *
     * `overshootClamping` on the way in: a dock that bounces past its edge on
     * reveal looks loose.
     */
    Animated.spring(hideProgress, {
      toValue: scrollHidden ? 1 : 0,
      damping: 26,
      stiffness: 210,
      mass: 1,
      overshootClamping: true,
      restDisplacementThreshold: 0.5,
      restSpeedThreshold: 0.5,
      useNativeDriver: true,
    }).start();
  }, [hideProgress, reduced, scrollHidden]);

  /*
   * How far the dock travels: its own height, the disc's rise (or a fin of gold
   * stays poking over the edge), the home indicator, and a little margin.
   */
  const dockTravel = stageHeight + discRise + bottomInset + 16;

  /*
   * How far the pill travels.
   *
   * It starts floating 10dp above the dock's top edge. When the dock leaves, the
   * pill does **not** leave with it — it drops into the space the dock vacated
   * and parks just clear of the home indicator. That is the whole point: the
   * dock is chrome and can go, but the basket is the user's own progress and
   * should stay reachable, while still freeing ~50dp of page above it.
   *
   *   resting bottom  = BAR_HEIGHT + 10 + bottomInset   (StickyCartPill's own
   *                                                       `bottom` style)
   *   docked bottom   = bottomInset + 6                  (clear of the indicator)
   *
   * The difference is `BAR_HEIGHT + 4` regardless of inset, which is why the
   * pill lands in exactly the dock's footprint on every device.
   */
  const pillRestBottom = BAR_HEIGHT + SADDLE_GAP + bottomInset;
  const pillDockedBottom = bottomInset + 6;
  const pillTravel = Math.max(0, pillRestBottom - pillDockedBottom);

  /*
   * Because the pill travels less than the dock, the gap between them only grows
   * during the gesture — the pill can never be overtaken by the bar sliding down
   * over it.
   *
   * Both values are plain translations, which the native driver can run without
   * touching React: the dock and the pill stay in lockstep at the display's own
   * frame rate, and an interrupted gesture picks up from the current velocity.
   */
  const barTranslateY = hideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, dockTravel],
  });
  const pillTranslateY = hideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, pillTravel],
  });

  const discIndex = useMemo(
    () => state.routes.findIndex((route) => DISC_ROUTES.has(route.name)),
    [state.routes],
  );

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
        index={index}
        focusedIndex={state.index}
      />
    );
  };

  const discRoute = discIndex >= 0 ? state.routes[discIndex] : null;
  const discFocused = discIndex >= 0 && state.index === discIndex;
  const discVisual = discRoute ? (TAB_VISUALS[discRoute.name] ?? FALLBACK_VISUAL) : null;
  const discHandlers = discRoute ? makeHandlers(discRoute, discFocused) : null;

  return (
    <>
      {/*
        Cart pill. Rendered before the bar so it stacks beneath the disc, and
        positioned from the bar's own top edge by `saddleGeometry` (the pill sits
        `SADDLE_GAP` above the dock and lets the disc straddle the gap).
      */}
      {/*
        Whether a basket belongs on this screen is **not decided here** any more.

        The dock receives `cart` only when the pill's own visibility selector
        (`core/cart/visibility/useCartPillVisibility.ts`) says so — route, keyboard,
        full-screen dialog, and whether anything in the basket is actually buyable.
        Keeping the route rule in two places is how a login screen ended up with a
        checkout shortcut: the dock knew about routes, the pill knew about the
        basket, and nothing owned the combination. One selector, one answer.
      */}
      {cart ? (
        <StickyCartPill
          {...cart}
          bottomOffset={bottomInset}
          barHeight={BAR_HEIGHT}
          /*
           * The pill shrinks with the dock instead of being the one thing that
           * does not: scrolling forward turns it into count + total + CTA, and
           * scrolling back restores the discs and the status line. It never
           * disappears — the basket is the customer's own progress, not chrome.
           */
          density={resolveCartPillDensity({ barHidden: scrollHidden, itemCount: cart.itemCount })}
          reduceMotion={reduced}
          pulseKey={cartPulseKey}
          containerRef={pillRef}
          translateY={pillTranslateY}
        />
      ) : null}

      {/*
        Tokens fly above everything in the bar's own subtree. Rendered after the
        pill so a token lands *over* the pill it is entering, and clipped by
        nothing — the layer is a full-screen absolute view.
      */}
      {cart ? <CartFlightLayer targetRef={pillRef} reduceMotion={reduced} /> : null}

      <Animated.View
        style={[
          styles.wrap,
          {
            paddingBottom: bottomInset,
            paddingHorizontal: isPill ? PILL_GUTTER : BAR_GUTTER,
            // Enough headroom above the bar for the disc's rise plus its shadow.
            paddingTop: discRise + 10,
            transform: [{ translateY: barTranslateY }],
          },
        ]}
        // The bar's own box is mostly transparent (the disc lives above the
        // silhouette); `box-none` lets taps pass to the screen in that margin.
        pointerEvents="box-none"
      >
        <View
          testID="dock-stage"
          onLayout={
            Platform.OS === 'web'
              ? (e) => {
                  const w = e.nativeEvent.layout.width;
                  if (w > 0) setMeasuredStageWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
                }
              : undefined
          }
          style={[styles.stage, { height: stageHeight }]}
          pointerEvents="box-none"
        >
          {/*
            The pill variant is a plain capsule, so it can use `GlassPanel`
            directly: same fill, rim, blur, sheen and shadow as the header.
          */}
          {isPill ? (
            <GlassPanel
              tone={tone === 'dark' ? 'dark' : 'light'}
              radius={PILL_RADIUS}
              blur={20}
              style={styles.pillBar}
            />
          ) : null}
          {/*
            Frosted glass on web, clipped to the notched silhouette. It sits
            under the translucent SVG fill, so the fill tints the blurred page
            the same way `GlassPanel` tints its own backdrop. Native has no
            backdrop filter; the translucent fill and rim carry it there.
          */}
          {!isPill ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, glassPathBlurStyle(barPath, 20)]}
            />
          ) : null}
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
          {!isPill ? (
            <Svg
              width={barWidth}
              height={BAR_HEIGHT}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            >
              <BarSurfaceDefs tone={tone} />
              <Path d={barPath} fill="url(#barSurface)" />
              {/* The lit rim of the glass material, along the notched path. */}
              <Path
                d={barPath}
                fill="none"
                stroke="url(#barRim)"
                strokeWidth={1}
                strokeLinejoin="round"
              />
            </Svg>
          ) : null}

          <View style={styles.row} pointerEvents="box-none">
            {leftRoutes.map(renderItem)}

            {/* Reserve the disc's footprint so the two inner labels do not run
                under it. Slightly narrower than the disc: the cradle already
                takes the visual space. */}
            {discIndex >= 0 ? (
              /*
               * Keep the gutter at the full bar height (`stageHeight`): `discAnchor`
               * positions the disc at `top: -discRise` from the gutter's top edge.
               * With only `width` and an absolute child, flexbox collapsed the gutter
               * to 0dp and `alignItems: 'center'` placed it at the 34dp midpoint,
               * dropping the disc below the bar while leaving the cradle notch empty.
               */
              <View
                style={{
                  width: isPill ? DISC_SIZE - 6 : DISC_SIZE - 24,
                  height: stageHeight,
                }}
                pointerEvents="box-none"
              >
                {/*
                  Row 46: the disc anchors to its gutter (its route's slot),
                  not the capsule centre. Centring on the capsule only agreed
                  with the gutter when the disc route sat mid-bar (customer
                  AccountTab); in the merchant navigator the disc route is
                  last, so the centred disc floated over Catalog/Khata and
                  stole their taps.
                */}
                {discRoute && discVisual && discHandlers ? (
                  <View style={[styles.discAnchor, { top: -discRise }]} pointerEvents="box-none">
                    <ZaffDisc
                      focused={discFocused}
                      hubOpen={zaffHubOpen}
                      tone="gold"
                      reduceMotion={reduced}
                      onPress={onZaffHubToggle ? onZaffHubToggle : discHandlers.onPress}
                      onLongPress={discHandlers.onLongPress}
                      accessibilityLabel={
                        descriptors[discRoute.key].options.tabBarAccessibilityLabel ??
                        discVisual.label
                      }
                      onPressFeedback={() => tapHaptic(Haptics.ImpactFeedbackStyle.Medium)}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}

            {rightRoutes.map(renderItem)}
          </View>
        </View>
      </Animated.View>
    </>
  );
}

/**
 * The bar's glass fill and rim, taken from the shared `GlassPanel` palette so
 * the dock and the header read as one material.
 */
function BarSurfaceDefs({ tone }: { tone: 'cream' | 'dark' }): React.ReactElement {
  const glass = GLASS_PALETTE[tone === 'dark' ? 'dark' : 'light'];
  return (
    <>
      <SvgLinearGradient id="barSurface" x1="0" y1="0" x2="0" y2="1">
        <SvgStop offset="0" stopColor={glass.fill} stopOpacity={1} />
        <SvgStop offset="1" stopColor={glass.fill} stopOpacity={1} />
      </SvgLinearGradient>
      <SvgLinearGradient id="barRim" x1="0" y1="0" x2="1" y2="0">
        <SvgStop offset="0" stopColor={glass.rim} stopOpacity={1} />
        <SvgStop offset="1" stopColor={glass.rim} stopOpacity={1} />
      </SvgLinearGradient>
    </>
  );
}

/* ─────────────────────────────── styles ─────────────────────────────── */

const styles = StyleSheet.create({
  wrap: {
    /*
     * Float, do not occupy.
     *
     * The navigator renders a custom `tabBar` as a flex sibling *below* the
     * screen container, so whatever height this view takes is taken away from
     * every screen. That is the empty band: the dock slides away, and the strip
     * it reserved is still there, painted only by the root's background.
     *
     * Absolute positioning takes it out of that flow. The screen container then
     * fills the whole window and the dock paints on top of it. Because this view
     * is the last child it stacks above the screens without a z-index fight;
     * `Z_INDEX.tabBar` is kept for the cases where a screen mounts its own
     * overlay.
     *
     * Note this has to live here and not in `screenOptions.tabBarStyle`:
     * react-navigation only applies `tabBarStyle` to its own `BottomTabBar`, and
     * a custom `tabBar` receives it as nothing but a height calculation input.
     */
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    zIndex: Z_INDEX.tabBar,
  },
  stage: {
    // `position: relative` is implicit in RN; the disc anchors to this box.
    justifyContent: 'flex-end',
  },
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
  pillBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: PILL_HEIGHT,
    pointerEvents: 'none',
  },
  discAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});

export { TAB_VISUALS, DISC_ROUTES, BAR_HEIGHT, BAR_GUTTER };
export default CustomerDock;
