/**
 * The mascot, lit.
 *
 * Two layers: a violet/cyan aura behind him (two soft discs, not a shadow) and the
 * founder's own art (`ask-zaffy-mark.png` — the shaded, three-quarter character).
 *
 * ## Why this uses the PNG and the search capsule uses the vector mark
 *
 * Different jobs. The capsule needs a 22dp logo that sits level with a 1.6dp
 * outline icon; the art's shading collapses at that size. Here the mascot is 84dp
 * and is half the reason to look at the card — the shading, the highlight and the
 * rim are the character, and redrawing them as flat paths would throw away the
 * thing that makes him ours.
 *
 * ## Why he does not move
 *
 * He used to, in the component this replaced — and that component never rendered.
 * This one sits inside a virtualised feed: a looping transform here would run on
 * every scroll frame of the home list, which is the budget the feed's static
 * breaks exist to protect (`__tests__/ask-zaffy-banner.test.ts` pins it). The
 * aura and the aurora rim are what make the card feel alive instead, and they cost
 * one paint each.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { ZAFFY_CYAN, ZAFFY_MASCOT_SIZE, ZAFFY_VIOLET } from './askZaffyTheme';

export interface AskZaffyMascotProps {
  size?: number;
}

const MASCOT = require('../../../../../assets/ask-zaffy/ask-zaffy-mark.png');

export function AskZaffyMascot({
  size = ZAFFY_MASCOT_SIZE,
}: AskZaffyMascotProps): React.ReactElement {
  return (
    <View style={[styles.stage, { width: size, height: size }]}>
      {/* The violet pool: light behind him, not a drop shadow. */}
      <View
        style={[
          styles.aura,
          {
            width: size * 0.94,
            height: size * 0.94,
            borderRadius: size * 0.47,
            backgroundColor: ZAFFY_VIOLET,
            opacity: 0.6,
          },
        ]}
      />
      {/* A tighter cyan pool offset to one side, so the light has a direction. */}
      <View
        style={[
          styles.aura,
          {
            width: size * 0.52,
            height: size * 0.52,
            borderRadius: size * 0.26,
            backgroundColor: ZAFFY_CYAN,
            opacity: 0.42,
            transform: [{ translateX: size * 0.24 }, { translateY: size * 0.2 }],
          },
        ]}
      />
      <Image
        source={MASCOT}
        style={{ width: size, height: size }}
        contentFit="contain"
        cachePolicy="memory-disk"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  aura: {
    position: 'absolute',
  },
});

export default AskZaffyMascot;
