/**
 * The little "added" confirmation that floats over the feed.
 *
 * Extracted from the home screen during a line-budget pass, but it earns its file:
 * the toast is the one piece of the feed that must never take a touch (it sits over
 * cards that are still tappable underneath), and saying that once, here, is better
 * than saying it in a comment inside a 900-line screen.
 */
import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, RADII } from '@zaff-it/shared/tokens';
import { GlassPanel } from '@/shared/ui';
import { styles } from '@/features/home/homeStyles';

export interface HomeToastProps {
  message: string | null;
}

export const HomeToast: React.FC<HomeToastProps> = ({ message }) => {
  if (!message) return null;
  return (
    /* `pointerEvents="none"` on the wrapper, not the pill: the whole floating layer
       must let taps through to the feed below it. */
    <View style={styles.homeToastWrap} pointerEvents="none">
      {/* Dark frosted glass: the toast floats over product cards, so it must read
          as a separate pane of glass rather than a painted black pill. */}
      <GlassPanel tone="dark" radius={RADII.full} blur={20} style={styles.homeToastPill}>
        <Ionicons name="checkmark-circle" size={16} color={BRAND_COLORS.electricGreen} />
        <Text style={styles.homeToastText} numberOfLines={2}>
          {message}
        </Text>
      </GlassPanel>
    </View>
  );
};

export default HomeToast;
