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
 * ## No plate behind the bar
 *
 * The dock used to carry a translucent cream plate (plus a white hairline and,
 * on web, a `backdropFilter`). That plate is what read as a white layer sitting
 * behind the navigation: over a light page it is invisible, but over content it
 * is an opaque slab, and on web the live blur re-rasterised the whole region on
 * every scroll frame — the single most expensive thing on screen while the bar
 * was animating.
 *
 * The surface is now **flat and derived from the page**: a solid ground that
 * matches whatever is behind the bar, a soft top fade so content dissolves into
 * it instead of being cut, and no blur, no hairline stroke. The silhouette is
 * still the SVG path — the notch and corners do the shape work — so nothing is
 * lost but the plate.
 *
 * ## Layering
 *
 * The bar's own `overflow` must stay visible so the disc can rise above it. The
 * notched surface is the SVG, which is clipped to its own path — so nothing can
 * paint outside the silhouette except the disc, which is intentional.
 */
import React, { useMemo } from 'react';
import { Animated, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { LinearGradient as SvgLinearGradient, Path, Stop as SvgStop } from 'react-native-svg';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import { SURFACE_CREAM, SURFACE_DARK, Z_INDEX } from '@zaff-it/shared/tokens';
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
import { isCartVisibleOn } from './cartVisibility';
import { ZaffBarGlass } from './ZaffBarGlass';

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
 * How opaque the dock's ground is over the page — the body of the glass.
 *
 * ## This is 1, and it was measured back to 1
 *
 * It was tried at 0.96 to let the new backdrop blur show through the body. That
 * is 4% of the page, and 4% is enough: a product card's title scrolled under the
 * bar reappeared as a legible second line beneath the tab labels. The blur at
 * 46 does not save it — blurring removes detail, not contrast, and a bold 20dp
 * title survives 9px of blur as a soft but perfectly readable shape.
 *
 * So the body stays solid and the glass lives where it costs nothing:
 *
 *   - `ZaffBarGlass` blurs the page behind the whole silhouette, so the *edges*
 *     of the bar are frosted and content dissolves into it instead of colliding
 *     with it;
 *   - the 12% top band ramps from transparent to solid, which is the visible
 *     "the bar is a sheet floating over the page" cue;
 *   - the rim stroke catches light along the same path.
 *
 * That reads as glass at a glance while the label row keeps an opaque ground.
 * The alternative — a literally translucent body — is what produced the ghosting
 * twice already, and it is not worth the few percent of see-through it buys.
 */
const BAR_GROUND_OPACITY = 1;

/**
 * How strong the frosted sheet is, as the top stop of the surface gradient.
 *
 * Named rather than inline because it is *the* glassmorphism dial: it sets the
 * opacity at the very top of the bar and the ramp below it interpolates from
 * there. Raising it makes the glass more present; lowering it makes the bar
 * disappear into the page.
 */
const BAR_GLASS_OPACITY = 1;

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
  /**
   * Name of the deepest focused route in the *stack* above the tabs.
   *
   * The bar only knows which tab is selected; it cannot see that a full-screen
   * route (login, payment, Zaffy chat) was pushed over it. The caller reads that
   * from the navigation state and passes it here so the pill can decide whether a
   * cart belongs on this screen. `undefined` means "nothing pushed": the current
   * tab owns the screen.
   */
  focusedRouteName?: string;
  /**
   * The page tone the dock is floating over.
   *
   * The dock has no plate of its own any more — its ground has to *be* the page
   * colour, or it reads as a slab again. Cream screens and the dark home hero do
   * not share a palette, so the caller (which already knows its own surface)
   * says which one it is; the dock picks the matching ground ramp.
   */
  tone?: 'cream' | 'dark';
}

export function ZaffTabBar({
  state,
  descriptors,
  navigation,
  insets,
  cart,
  cartPulseKey,
  tone = 'cream',
  focusedRouteName,
}: ZaffTabBarProps): React.ReactElement {
  const reduced = usePrefersReducedMotion();
  /*
   * The pill's measured position, captured here and read by the flight layer so
   * tokens land exactly on the pill rather than near a hard-coded guess.
   */
  const pillRef = React.useRef<View | null>(null);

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
  /*
   * The dock and the pill are driven by one value on purpose, but they do not
   * travel the same distance — see `dockTravel` / `pillTravel` below. Both are
   * native-driver transforms, so the whole gesture runs on the UI thread: no
   * bridge traffic per frame, no React re-render, nothing that can drop a frame
   * while the user is flicking.
   */
  const hideProgress = React.useRef(new Animated.Value(0)).current;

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
  const dockTravel = BAR_HEIGHT + geo.discRise + bottomInset + 16;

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
  const pillRestBottom = BAR_HEIGHT + 10 + bottomInset;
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
      {/*
        The pill's own visibility, independent of the dock's (see the brief's
        rule that the two have separate controllers). Two inputs, in order:
        the *basket* (empty ⇒ nothing to show, which the pill itself enforces via
        `itemCount`) and the *route* (a login, payment or Zaffy screen must never
        show it). The dock hiding on scroll does not hide the pill — that is
        handled by `pillTranslateY`, which parks it lower instead.
      */}
      {cart && isCartVisibleOn(focusedRouteName) ? (
        <StickyCartPill
          {...cart}
          bottomOffset={bottomInset}
          barHeight={BAR_HEIGHT}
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
      {cart && isCartVisibleOn(focusedRouteName) ? (
        <CartFlightLayer targetRef={pillRef} reduceMotion={reduced} />
      ) : null}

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
          style={[styles.stage, { height: BAR_HEIGHT }]}
          pointerEvents="box-none"
        >
          {/*
            The bar surface. `width: '100%'` on the SVG with the same viewBox as
            the geometry means the path is never stretched: barWidth is measured
            in dp and the path was computed in dp.
          */}
          {/*
            The frosted sheet, behind everything else in the stage.
            
            It is painted first so the bar surface (below) sits on top of it: the
            glass blurs the page, the surface gives the labels their ground. The
            other order would frost the labels themselves.
            
            It is clipped to the exact bar path, so the notch stays open for the
            disc and the rounded corners stay rounded — the reason this is a
            clipped view and not a rectangle of glass.
          */}
          <ZaffBarGlass geo={geo} height={BAR_HEIGHT} tone={tone} />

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
            <BarSurfaceDefs tone={tone} />
            <Path d={barPath} fill="url(#barSurface)" />
            {/*
              The rim. A one-pixel stroke of light along the same path the glass
              is clipped to — this is the cue that actually reads as glass, more
              than the blur does. A frosted sheet has a lit edge where it turns
              away from the viewer; without one it is just a translucent panel.
              It is the page's own light (white at low alpha) so it never becomes
              the cream hairline this bar used to have: that was a full-perimeter
              outline painted *outside* the silhouette, this is a highlight that
              follows the shape and fades along it.
            */}
            <Path
              d={barPath}
              fill="none"
              stroke="url(#barRim)"
              strokeWidth={1.25}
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
 * which is what keeps the notch and the rounded corners shaded correctly. Flat
 * page cream, full strength at the bottom, transparent through the cradle rise:
 * the dock is part of the page, not a layer over it. See the file header.
 */
function BarSurfaceDefs({ tone }: { tone: 'cream' | 'dark' }): React.ReactElement {
  /*
   * The ground is the *page's own* colour, never a tint on top of it. Cream
   * screens get cream; the dark home hero gets its near-black. A single fixed
   * cream would be invisible on a cream page and a white slab on a dark one,
   * which is exactly the plate this change removes.
   *
   * ## The fade is now 12% of the bar, not 35%
   *
   * The dissolve band used to reach full body at 35% of the bar's height. That
   * was a third of the dock being partly transparent, which read as *the bar
   * being see-through* rather than as a soft edge — the top of the dock is where
   * the disc lives, so a third of the chrome looked washed out even though the
   * label row underneath was fully opaque.
   *
   * It is now 12%. The same ramp shape, compressed into an eighth of the height,
   * so the soft edge survives (content still dissolves instead of being sliced)
   * but the bar reads as a solid sheet with a feathered top rather than as a
   * gradient. Anything above 12% is the reading surface and stays solid.
   *
   * Behind the band sits `ZaffBarGlass`: a real backdrop blur clipped to this
   * same path. The fade and the blur are what make it read as glass — the fade
   * stops the edge being a hard line, the blur is what the eye reads as
   * depth — so neither alone is the effect.
   */
  const ground = tone === 'dark' ? SURFACE_DARK.background : SURFACE_CREAM.canvasLowest;
  return (
    <>
      <SvgLinearGradient id="barSurface" x1="0" y1="0" x2="0" y2="1">
        <SvgStop offset="0" stopColor={ground} stopOpacity={0} />
        <SvgStop offset="0.05" stopColor={ground} stopOpacity={0.62} />
        <SvgStop offset="0.12" stopColor={ground} stopOpacity={BAR_GLASS_OPACITY} />
        <SvgStop offset="1" stopColor={ground} stopOpacity={BAR_GROUND_OPACITY} />
      </SvgLinearGradient>

      {/*
        The rim gradient: brightest along the top edge and down the notch, gone by
        the bottom. A uniformly bright stroke would outline the whole bar — which
        is the hairline the founder rejected — so the light is allowed to die out
        where a real sheet would be in shadow.
      */}
      <SvgLinearGradient id="barRim" x1="0" y1="0" x2="0" y2="1">
        <SvgStop offset="0" stopColor="#FFFFFF" stopOpacity={tone === 'dark' ? 0.22 : 0.85} />
        <SvgStop offset="0.45" stopColor="#FFFFFF" stopOpacity={tone === 'dark' ? 0.10 : 0.35} />
        <SvgStop offset="0.75" stopColor="#FFFFFF" stopOpacity={0} />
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
  discAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});

/**
 * How much bottom padding a screen needs so its last row clears the dock.
 *
 * The dock floats over the page (see the navigator's `tabBarStyle`), so it no
 * longer reserves a strip of the screen for itself — but it still covers the
 * bottom ~150dp while it is up, and the disc rises above the bar's own box. A
 * screen that just pads a fixed 96dp has its last row half-hidden behind the
 * dock, and the gap left over is what looks like an empty band.
 *
 * This is the same arithmetic the bar itself uses for its travel, so the two can
 * never disagree: bar height + disc rise + home indicator + a breathing gap.
 */
export function useBottomBarHeight(): number {
  const insets = useSafeAreaInsets();
  const geo = useMemo(() => notchGeometry(1, BAR_HEIGHT), []);
  return geo.discRise + BAR_HEIGHT + Math.max(insets.bottom, 8) + 16;
}

export { TAB_VISUALS, DISC_ROUTES, BAR_HEIGHT, BAR_GUTTER };
export default ZaffTabBar;
