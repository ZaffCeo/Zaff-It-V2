/**
 * The removal puff — what a thumbnail does when its product leaves the basket.
 *
 * ## What it is
 *
 * A thumbnail that is removed does not simply vanish. Its disc lifts slightly
 * out of the stack, shrinks, fades, and it throws off five small particles that
 * drift outward and disappear. Then the remaining thumbnails close the gap.
 *
 * The whole thing is ~320ms. It is deliberately short: a removal is a
 * correction, and a long animation would make undoing a mistake feel expensive.
 *
 * ## Why particles are drawn here and not with a library
 *
 * Five `Animated.View`s driven by one value cost nothing, use no new dependency,
 * and are trivially disabled under reduce-motion. A confetti/particle library
 * would add a dependency for 320ms of five dots.
 *
 * ## Why the ghost is a copy of the disc
 *
 * The removed disc has already left the layout by the time the animation runs —
 * the pill re-renders from the new basket. So the ghost is drawn from *captured
 * data* (image or glyph), not by animating the DOM node that used to be there.
 * That also means the effect cannot be broken by the list re-rendering mid-flight.
 */
import React, { useEffect } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { Image } from 'expo-image';
import { Text } from '@/components/LocalizedText';
import { RADII, pickProductArt } from '@zaff-it/shared/tokens';
import type { ThumbnailEntry } from '../cartThumbnails';

/** Must match the pill's thumbnail diameter so the ghost lines up exactly. */
const THUMB = 30;

/** Five particles is enough to read as "poof", few enough to stay subtle. */
const PARTICLES = 5;

/** Total lifetime. Short on purpose — see the header. */
const DURATION = 320;

export interface ThumbnailPuffProps {
  /** The product that left. Captured at removal time by the caller. */
  entry: ThumbnailEntry;
  /** Called once the animation finishes so the caller can drop the ghost. */
  onDone: () => void;
  reduceMotion?: boolean;
}

export function ThumbnailPuff({
  entry,
  onDone,
  reduceMotion = false,
}: ThumbnailPuffProps): React.ReactElement {
  /*
   * One value drives the disc (scale, opacity, lift) and a second drives the
   * particles, so particles can trail the disc rather than move with it.
   */
  const life = useAnimatedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      // Reduced motion: no travel, no particles. Just a quick fade so the change
      // is still noticeable without any movement on screen.
      const t = setTimeout(onDone, 120);
      return () => clearTimeout(t);
    }

    Animated.timing(life, {
      toValue: 1,
      duration: DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onDone();
    });

    return () => life.stopAnimation();
  }, [life, onDone, reduceMotion]);

  /* Disc: lifts 8dp, shrinks to 55%, fades out over the first 70%. */
  const discScale = life.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.55, 0.55] });
  const discLift = life.interpolate({ inputRange: [0, 1], outputRange: [0, -8] });
  const discOpacity = life.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 0, 0] });

  return (
    <View style={styles.anchor} pointerEvents="none">
      {!reduceMotion
        ? Array.from({ length: PARTICLES }).map((_, index) => (
            <Particle key={index} index={index} life={life} />
          ))
        : null}

      <Animated.View
        style={[
          styles.disc,
          { opacity: discOpacity, transform: [{ translateY: discLift }, { scale: discScale }] },
        ]}
      >
        {entry.imageUrl ? (
          <Image
            source={{ uri: entry.imageUrl }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            accessible={false}
          />
        ) : (
          <Text style={styles.glyph} allowFontScaling={false}>
            {pickProductArt(entry.name)}
          </Text>
        )}
      </Animated.View>
    </View>
  );
}

/**
 * One puff particle.
 *
 * Angles are spread evenly around the disc and each gets a slightly different
 * distance, so the cluster dissipates instead of expanding as a ring. The jitter
 * is deterministic (derived from the index) rather than random: the same
 * removal looks the same every time, which matters when the same user repeats
 * the same action and the animation is part of the interface.
 */
function Particle({ index, life }: { index: number; life: Animated.Value }): React.ReactElement {
  const angle = (index / PARTICLES) * Math.PI * 2 + 0.6;
  const distance = 16 + ((index * 7) % 11);

  const translateX = life.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.cos(angle) * distance],
  });
  const translateY = life.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.sin(angle) * distance - 4],
  });
  const opacity = life.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.9, 0] });
  const scale = life.interpolate({ inputRange: [0, 1], outputRange: [1, 0.3] });

  return (
    <Animated.View
      style={[styles.particle, { opacity, transform: [{ translateX }, { translateY }, { scale }] }]}
    />
  );
}

const styles = StyleSheet.create({
  /*
   * Centred on the spot the thumbnail used to occupy. The caller positions this
   * absolute box over the stack; the disc inside is centred so the ghost appears
   * to be the removed thumbnail rather than a disc that jumped.
   */
  anchor: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // Must match the live thumbnail exactly (`StickyCartPill`'s `thumb`), or the
    // ghost would visibly jump as it takes over from the disc it replaces.
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.30)',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  image: {
    width: THUMB,
    height: THUMB,
  },
  glyph: {
    fontSize: 16,
    lineHeight: 20,
  },
  particle: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(255,255,255,0.85)',
  },
});

export default ThumbnailPuff;
