/**
 * Verifies GlassEffects UI primitives (FrostedSurface, SubtleEntrance, elevatedCardSurface,
 * frostedChromeStyle, webGlassStyle, and usePressSpring) mount and animate without layout
 * regressions in React Native Testing Library.
 */
import React from 'react';
import { Animated, Pressable, Text } from 'react-native';
import { render, userEvent } from '@testing-library/react-native';

import {
  FrostedSurface,
  SubtleEntrance,
  elevatedCardSurface,
  frostedChromeStyle,
  usePressSpring,
  webGlassStyle,
} from '@/shared/ui/GlassEffects';

const SpringHarness: React.FC<{ onPress: () => void }> = ({ onPress }) => {
  const spring = usePressSpring(0.96);
  return (
    <Animated.View style={spring.animatedStyle}>
      <Pressable
        onPress={onPress}
        onPressIn={spring.onPressIn}
        onPressOut={spring.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Tap spring card"
      >
        <Text>Tap me</Text>
      </Pressable>
    </Animated.View>
  );
};

describe('GlassEffects primitives', () => {
  it('renders FrostedSurface and SubtleEntrance cleanly', async () => {
    const view = await render(
      <SubtleEntrance offsetY={4}>
        <FrostedSurface tone="warm" accessibilityLabel="Frosted notice">
          <Text>Warm glass content</Text>
        </FrostedSurface>
      </SubtleEntrance>,
    );
    expect(view.getByText('Warm glass content')).toBeOnTheScreen();
  });

  it('produces crisp elevation and frosted chrome style objects', () => {
    const elevated = elevatedCardSurface('strong');
    expect(elevated.borderWidth).toBe(1);
    expect(elevated.elevation).toBeGreaterThanOrEqual(3);

    const glassDark = frostedChromeStyle('dark');
    expect(typeof glassDark.backgroundColor).toBe('string');

    const webGlass = webGlassStyle();
    expect(typeof webGlass).toBe('object');
  });

  it('fires press callbacks cleanly with usePressSpring', async () => {
    const onPress = jest.fn();
    const view = await render(<SpringHarness onPress={onPress} />);
    const user = userEvent.setup();
    await user.press(view.getByLabelText('Tap spring card'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
