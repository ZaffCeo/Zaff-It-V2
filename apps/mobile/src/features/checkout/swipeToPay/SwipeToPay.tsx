/**
 * Swipe to pay — the last control before money leaves the customer's account.
 *
 * The gesture, the states and the accessibility live here; every colour and
 * measurement lives in `swipeToPaySkin.ts`, and every rule lives in
 * `swipeToPayRules.ts`. That split is deliberate: the founder is supplying the
 * scene's design, and design should be a file swap, not a rewrite of a payment
 * control.
 *
 * Three behaviours worth stating, because they are the ones that go wrong:
 *
 *   1. **Nothing fires while a finger is down.** A committed swipe animates to
 *      the end and *then* calls `onSubmit`, so the request the customer sees is
 *      the request they made.
 *   2. **A short swipe springs back and says nothing.** Being told off for an
 *      incomplete gesture is how a control feels broken; the arrow returning is
 *      the whole message.
 *   3. **It is operable without a gesture.** A screen-reader activation (or a
 *      keyboard return) commits at once — the swipe is a deliberate gesture, not
 *      a toll gate, and a customer using VoiceOver has the same right to pay in
 *      one action that the button gave them.
 *
 * RTL: the track runs right-to-left, so the gesture's sign is flipped and the
 * thumb's resting side moves with it. A swipe control that only works in the LTR
 * direction is a control half the country cannot use.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  I18nManager,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Text } from '@/components/LocalizedText';

import {
  SWIPE_INSET,
  progressFromDx,
  resolveSwipePhase,
  shouldCommit,
  swipeA11yValue,
  thumbTranslate,
  travelDistance,
  type SwipePhase,
} from './swipeToPayRules';
import {
  COMMIT_MS,
  LABEL,
  SKIN,
  SPRING_BACK_MS,
  THUMB_RADIUS,
  THUMB_SIZE,
  TRACK_HEIGHT,
  TRACK_RADIUS,
} from './swipeToPaySkin';

export interface SwipeToPayProps {
  /** The resting instruction, e.g. "Swipe to pay". */
  label: string;
  /** The amount, already formatted by the app's money formatter. */
  amountLabel: string;
  /** Label once the thumb crosses the threshold, e.g. "Release to pay". */
  releaseLabel: string;
  /** Label while the payment is in flight. */
  payingLabel: string;
  /** Label once the order is placed. */
  paidLabel: string;
  /** Shown instead of the instruction when the control is blocked. */
  blockedLabel?: string;
  /** Fired exactly once per committed swipe. */
  onSubmit: () => void;
  /** The payment is in flight. */
  submitting?: boolean;
  /** The order is placed; the control goes quiet rather than inviting a second. */
  paid?: boolean;
  /** Nothing can be paid right now. */
  blocked?: boolean;
  /** Accessibility label for the whole control. */
  accessibilityLabel?: string;
  testID?: string;
}

export function SwipeToPay({
  label,
  amountLabel,
  releaseLabel,
  payingLabel,
  paidLabel,
  blockedLabel,
  onSubmit,
  submitting = false,
  paid = false,
  blocked = false,
  accessibilityLabel,
  testID,
}: SwipeToPayProps): React.ReactElement {
  const [trackWidth, setTrackWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);

  /* The animated value is state, not a ref: it is created once and never read
     during render, and the compiler rules (rightly) refuse a ref touched here. */
  const [progress] = useState(() => new Animated.Value(0));
  const travel = useMemo(
    () => travelDistance({ trackWidth, thumbSize: THUMB_SIZE, inset: SWIPE_INSET }),
    [trackWidth],
  );

  const locked = submitting || paid || blocked || travel <= 0;

  /*
   * The phase is derived from the two state flags rather than from the raw drag
   * position: a screen reader cannot drag, so the position it needs to announce
   * is 0% or 100%, and the copy only changes at the arm threshold anyway.
   */
  const phase: SwipePhase = resolveSwipePhase({
    progress: armed ? 1 : dragging ? 0.5 : 0,
    submitting,
    paid,
    blocked,
  });

  /**
   * A failed payment returns the thumb to the start.
   *
   * Without this the control sits at the far end after a decline, looking paid,
   * and the customer swipes a control that already claims to be finished.
   */
  useEffect(() => {
    if (submitting || paid) return;
    Animated.timing(progress, {
      toValue: 0,
      duration: SPRING_BACK_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [submitting, paid, progress]);

  const commit = useCallback(() => {
    if (locked) return;
    Animated.timing(progress, {
      toValue: travel,
      duration: COMMIT_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSubmit();
    });
  }, [locked, onSubmit, progress, travel]);

  /*
   * Settling reads the drag from the gesture state rather than from a ref the
   * move handler kept: `dx` on release is the same number the last move saw, and
   * a ref written during a render pass is exactly what the compiler rules refuse.
   */
  const settle = useCallback(
    (dx: number) => {
      setDragging(false);
      setArmed(false);
      if (shouldCommit(progressFromDx(I18nManager.isRTL ? -dx : dx, travel))) {
        commit();
        return;
      }
      Animated.timing(progress, {
        toValue: 0,
        duration: SPRING_BACK_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    },
    [commit, progress, travel],
  );

  const responder = useMemo(
    () =>
      PanResponder.create({
        // Only claim a horizontal drag that started on the control: a vertical
        // scroll past the footer must still scroll.
        onMoveShouldSetPanResponder: (_event, gesture) =>
          !locked && Math.abs(gesture.dx) > 3 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderGrant: () => {
          if (locked) return;
          setDragging(true);
        },
        onPanResponderMove: (_event, gesture) => {
          if (locked) return;
          const dx = I18nManager.isRTL ? -gesture.dx : gesture.dx;
          const next = progressFromDx(dx, travel);
          progress.setValue(thumbTranslate(next, travel));
          const nowArmed = shouldCommit(next);
          if (nowArmed !== armed) {
            setArmed(nowArmed);
            if (nowArmed) {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            }
          }
        },
        onPanResponderTerminate: (_event, gesture) => settle(gesture.dx),
        onPanResponderRelease: (_event, gesture) => settle(gesture.dx),
      }),
    // `armed` is read inside the move handler and must be current.
    [armed, locked, progress, settle, travel],
  );

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  }, []);

  const a11yValue = swipeA11yValue(armed ? 1 : 0);
  const instruction =
    phase === 'paid'
      ? paidLabel
      : phase === 'paying'
        ? payingLabel
        : phase === 'blocked'
          ? (blockedLabel ?? label)
          : phase === 'armed'
            ? releaseLabel
            : label;

  const onFill = phase === 'armed' || phase === 'paying' || phase === 'paid';

  return (
    <View
      testID={testID}
      onLayout={onLayout}
      style={[
        styles.track,
        {
          /*
           * The whole track changes state with the thumb rather than a growing
           * trail behind it: a fill whose width is animated is the one part of
           * this control that cannot run on the native driver, and the tint
           * arriving as the thumb crosses reads just as clearly.
           */
          backgroundColor:
            phase === 'blocked' ? SKIN.blockedTrack : onFill ? SKIN.trail : SKIN.track,
          borderColor: SKIN.trackBorder,
        },
      ]}
      {...responder.panHandlers}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? `${instruction}. ${amountLabel}`}
        accessibilityHint={blocked ? undefined : instruction}
        accessibilityValue={a11yValue}
        accessibilityState={{ disabled: locked, busy: submitting }}
        accessibilityActions={[{ name: 'activate', label: instruction }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'activate') commit();
        }}
        focusable={!locked}
        style={styles.center}
      >
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            { color: onFill ? SKIN.labelOnFill : blocked ? SKIN.blockedLabel : SKIN.label },
          ]}
        >
          {`${instruction} · ${amountLabel}`}
        </Text>
      </Pressable>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.thumb,
          {
            backgroundColor: dragging || armed ? SKIN.thumbActive : SKIN.thumb,
            transform: [{ translateX: progress }],
          },
        ]}
      >
        {submitting ? (
          <ActivityIndicator size="small" color={SKIN.icon} />
        ) : (
          <Ionicons
            name={paid ? 'checkmark' : 'arrow-forward'}
            size={22}
            color={SKIN.icon}
            /* The arrow points the way the thumb travels, which is right-to-left
               in an RTL locale. */
            style={I18nManager.isRTL && !paid ? styles.flip : undefined}
          />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: THUMB_SIZE + SWIPE_INSET * 2,
  },
  label: {
    ...LABEL,
    textAlign: 'center',
  },
  thumb: {
    position: 'absolute',
    left: SWIPE_INSET,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flip: {
    transform: [{ scaleX: -1 }],
  },
});

export default SwipeToPay;
