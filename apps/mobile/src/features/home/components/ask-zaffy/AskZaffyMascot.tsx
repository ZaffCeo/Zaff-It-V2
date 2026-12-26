/**
 * The mascot, standing.
 *
 * The founder's own art — the winking cheetah in headphones, arms crossed — cut
 * out of its studio backdrop and placed on the card. He used to be a 3/4 head shot
 * floating in a gold aura; the reference has him standing full height on the pale
 * card, feet on the card's baseline, and that is what sells "this is a character",
 * not a logo.
 *
 * ## Why this is a still, when the founder sent a GIF
 *
 * The art is 30 frames at 640×360. The card renders inside a virtualised feed, and
 * `__tests__/ask-zaffy-banner.test.ts` pins that nothing on this card animates —
 * a looping 30-frame image here spends the scroll frame budget on decoration
 * halfway down the list, which is the budget the add-to-cart springs need. The
 * frame chosen for the still is the wink, because it is the one where he is
 * looking at the customer.
 *
 * The cut-out is a real alpha PNG (`assets/zaffy/zaffy-mascot.png`), not a photo
 * with a backdrop: the card is pale, so a baked-in studio grey would show as a
 * box.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { ZAFFY_MASCOT_WIDTH } from './askZaffyTheme';

export interface AskZaffyMascotProps {
  /** Column width in dp. Height follows the art's own 280×463 aspect. */
  width?: number;
}

const MASCOT = require('../../../../../assets/zaffy/zaffy-mascot.webp');
/** The cut-out's own aspect ratio, measured from the file (280×463). */
const ASPECT = 280 / 463;

export function AskZaffyMascot({
  width = ZAFFY_MASCOT_WIDTH,
}: AskZaffyMascotProps): React.ReactElement {
  return (
    <View style={[styles.stage, { width, height: width / ASPECT }]} accessible={false}>
      <Image
        source={MASCOT}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        cachePolicy="memory-disk"
        accessibilityIgnoresInvertColors
        accessible={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
});

export default AskZaffyMascot;
