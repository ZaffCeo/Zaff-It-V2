/**
 * The flying-token layer: draws items travelling between the screen and the cart
 * pill.
 *
 * ## The two motions
 *
 * **Add** — the token leaves the product's button, arcs *up* over the content as
 * it crosses the screen, then dives into the pill and shrinks to nothing. The arc
 * is what makes it read as a throw rather than a slide: a straight line at this
 * distance looks like a UI element teleporting.
 *
 * **Remove** — the token is born at the pill, jumps *out* on a short arc, and
 * fades as it goes. Deliberately shorter and faster than the add: removing is a
 * regret, and a long animation makes the correction feel expensive.
 *
 * ## Why the pill is measured, not assumed
 *
 * The pill's position depends on the bar's height, the safe-area inset and the
 * window width. Hard-coding "85dp above the bottom" would land the token in the
 * wrong place on every device with a different inset — and the whole illusion
 * collapses if the token lands 12dp off the pill. The layer measures the pill's
 * actual window rect through the ref the bar hands it.
 *
 * ## Performance
 *
 * Each token is one `Animated.View` animating only `translateX/Y`, `scale` and
 * `opacity` — all native-driver properties, so the animations cannot be starved
 * by the product list still virtualising. Tokens unmount when they finish; there
 * is no pool and no idle cost. A hard cap prevents a fast tapper from stacking
 * dozens of simultaneous animations.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { onCartFlight, type CartFlightEvent } from '../cartFlightBus';

/** Token diameter. Small enough to feel like an item, large enough to see. */
const TOKEN = 34;

/**
 * Cap on simultaneous tokens. Beyond this new flights are dropped rather than
 * queued: a user tapping six times in a second does not need six animations, and
 * queueing them would make the last one land two seconds late.
 */
const MAX_CONCURRENT = 4;

/** Flight timings, in ms. Add is a little slower than it feels it should be —
 *  the extra ~80ms is what makes the arc legible. */
const ADD_DURATION = 560;
const REMOVE_DURATION = 420;

export interface CartFlightLayerProps {
  /** Window rect of the cart pill's centre, or null when the pill is hidden. */
  targetRef: React.RefObject<ViewInstance | null>;
  /** Snap animations; tokens then appear and vanish without travel. */
  reduceMotion?: boolean;
}

interface Token {
  key: number;
  event: CartFlightEvent;
}

interface TokenViewProps {
  event: CartFlightEvent;
  target: { x: number; y: number };
  reduceMotion: boolean;
  onDone: (key: number) => void;
}

/**
 * One flight. Mounted per event and removed on completion, so there is exactly
 * one running animation per token and nothing lingers.
 */
function TokenView({ event, target, reduceMotion, onDone }: TokenViewProps): React.ReactElement {
  const from = event.from;

  /*
   * Motion is built from **two-point interpolations only**.
   *
   * Three-keyframe `interpolate` (start/apex/end) is not reliable on React
   * Native Web: measured in a browser, a token whose keyframes were
   * [start, apex, end] sat at the apex on its first frame and then disappeared
   * when the value crossed the middle keyframe. Two-point interpolation behaves
   * identically on native and web, so the arc is produced by *easing* rather than
   * by keyframes: `Easing.bezier(0.4, 0, 0.6, 1)` produces an S-curve that leaves
   * and arrives flat, which is exactly the profile of a thrown object.
   *
   * Two animated values, one per axis, each interpolated between exactly two
   * numbers:
   *   travel → x, from the button's centre to the pill's centre
   *   arc    → y, from the button's centre to the pill's centre, eased so it
   *            lags at the start (visually rising) and catches up at the end.
   */
  const travel = useRef(new Animated.Value(0)).current;
  const arc = useRef(new Animated.Value(0)).current;
  /*
   * Runs only over the last 26% of the flight: it starts partway through, so the
   * token is opaque for the bulk of the travel and dissolves as it enters the
   * pill. A separate value because `delay` on a shared value would delay the
   * movement too.
   */
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      const t = setTimeout(() => onDone(event.id), 120);
      return () => clearTimeout(t);
    }

    const duration = event.kind === 'add' ? ADD_DURATION : REMOVE_DURATION;

    /*
     * Horizontal: leaves quickly, settles in. Vertical uses a slower-starting
     * ease, so for the first half of the flight the token is *above* the straight
     * line between the two points — which is what reads as an arc.
     */
    const horizontalEase =
      event.kind === 'add' ? Easing.bezier(0.22, 0.9, 0.3, 1) : Easing.bezier(0.4, 1.15, 0.5, 1);
    const verticalEase =
      event.kind === 'add' ? Easing.bezier(0.5, 0, 0.25, 1) : Easing.out(Easing.quad);

    const anims = [
      Animated.timing(travel, {
        toValue: 1,
        duration,
        easing: horizontalEase,
        // Web's Animated cannot drive these transforms natively; JS driving is
      // slower but correct, and correctness is what this animation is for.
      useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(arc, {
        toValue: 1,
        duration,
        easing: verticalEase,
        // Web's Animated cannot drive these transforms natively; JS driving is
      // slower but correct, and correctness is what this animation is for.
      useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(fade, {
        toValue: 1,
        duration: Math.round(duration * 0.26),
        delay: Math.round(duration * 0.74),
        easing: Easing.in(Easing.cubic),
        // Web's Animated cannot drive these transforms natively; JS driving is
      // slower but correct, and correctness is what this animation is for.
      useNativeDriver: Platform.OS !== 'web',
      }),
    ];

    Animated.parallel(anims).start(({ finished }) => {
      if (finished) onDone(event.id);
    });

    return () => {
      travel.stopAnimation();
      arc.stopAnimation();
      fade.stopAnimation();
    };
  }, [arc, event.id, event.kind, fade, onDone, reduceMotion, travel]);

  /*
   * `from` and `target` are CENTRE points; the token is placed by its top-left
   * corner, so TOKEN/2 is subtracted exactly once — here.
   */
  const translateX = travel.interpolate({
    inputRange: [0, 1],
    outputRange: [from.x - TOKEN / 2, target.x - TOKEN / 2],
  });

  const translateY = arc.interpolate({
    inputRange: [0, 1],
    outputRange: [from.y - TOKEN / 2, target.y - TOKEN / 2],
  });

  /*
   * Scale shrinks the token into the pill (add) or grows it out of the pill
   * (remove). Two points, same rule as the axes.
   */
  const scale = travel.interpolate({
    inputRange: [0, 1],
    outputRange: event.kind === 'add' ? [1, 0.45] : [0.5, 0.9],
  });

  /*
   * Opacity is driven by the *fade* value rather than by `travel`/`arc`, so it
   * can hold at 1 across the middle of the flight and only fall off at the ends.
   *
   * It is still a two-point interpolation: the "hold then fade" shape is created
   * by the easing (`Easing.in(Easing.cubic)` keeps the first part of the curve
   * near zero), not by extra keyframes — three-plus keyframes are exactly what
   * broke on web.
   */
  const opacity = fade.interpolate({
    inputRange: [0, 1],
    outputRange: event.kind === 'add' ? [1, 0] : [1, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.token,
        {
          opacity,
          transform: [{ translateX }, { translateY }, { scale }],
        },
      ]}
    >
      {event.imageUri ? (
        <Image source={{ uri: event.imageUri }} style={styles.tokenImage} resizeMode="cover" />
      ) : (
        <Text style={styles.tokenGlyph} allowFontScaling={false}>
          {event.glyph ?? '🛒'}
        </Text>
      )}
    </Animated.View>
  );
}

export function CartFlightLayer({ targetRef, reduceMotion = false }: CartFlightLayerProps): React.ReactElement | null {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [target, setTarget] = useState<{ x: number; y: number } | null>(null);

  const removeToken = useCallback((key: number) => {
    setTokens((current) => current.filter((t) => t.key !== key));
  }, []);

  /*
   * Measure the pill on every flight rather than once on mount: the pill moves
   * when the safe-area inset changes (rotation), and it may not be laid out at
   * all when the layer mounts (empty basket).
   */
  const measureTarget = useCallback((): Promise<{ x: number; y: number } | null> => {
    return new Promise((resolve) => {
      const node = targetRef.current;
      if (!node) {
        resolve(null);
        return;
      }
      try {
        node.measureInWindow((x, y, width, height) => {
          if (![x, y, width, height].every(Number.isFinite)) {
            resolve(null);
            return;
          }
          resolve({ x: x + width / 2, y: y + height / 2 });
        });
      } catch {
        resolve(null);
      }
    });
  }, [targetRef]);

  useEffect(() => {
    let cancelled = false;

    const unsubscribe = onCartFlight((event) => {
      if (cancelled) return;
      void measureTarget().then((measured) => {

        if (cancelled) return;
        if (!measured) return; // pill hidden: nothing to fly into
        setTarget(measured);
        setTokens((current) => {
          if (current.length >= MAX_CONCURRENT) return current;
          return [...current, { key: event.id, event }];
        });
      });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [measureTarget]);

  if (tokens.length === 0 || !target) return null;

  return (
    /*
      Explicit high zIndex: the pill carries `zIndex: 5` inside the same stacking
      context, so a layer at the default 0 paints *behind* it and every token that
      reaches the pill vanishes under it — the flight looks like it stops halfway.
    */
    <View style={[StyleSheet.absoluteFill, styles.layer]} pointerEvents="none">
      {tokens.map((token) => (
        <TokenView
          key={token.key}
          event={token.event}
          target={target}
          reduceMotion={reduceMotion}
          onDone={removeToken}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    zIndex: 20,
    // The layer covers the screen; only its tokens are ever painted, so it must
    // never intercept a tap (also enforced by `pointerEvents`).
    elevation: 20,
  },
  token: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: TOKEN,
    height: TOKEN,
    borderRadius: TOKEN / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // A warm lift, so the token reads as an object above the page rather than a
    // flat dot pasted on it.
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 6,
  },
  tokenImage: {
    width: TOKEN,
    height: TOKEN,
  },
  tokenGlyph: {
    fontSize: 18,
    lineHeight: 22,
  },
});

export default CartFlightLayer;
