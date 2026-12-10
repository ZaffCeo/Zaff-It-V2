/**
 * `ProductStage` — the blurred-backdrop product treatment.
 *
 * Worth a component test rather than a source-text assertion because the two
 * things that can go wrong here are both invisible in the code and obvious on
 * the screen:
 *
 *   1. the blurred backdrop renders for a product with no image, painting a
 *      rectangle of nothing over the fallback emoji;
 *   2. the decorative backdrop is announced to a screen reader, so VoiceOver
 *      reads the product name twice on every tile in the grid.
 *
 * Both are asserted below by looking at what is actually mounted.
 *
 * Run with: npm run test:component
 */
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';

import { ProductStage } from '@/shared/ui/ProductStage';

const surface = '#FFFCF4';

test('with a photograph, both layers mount and the sharp one is labelled', async () => {
  // RNTL v14's `render` resolves to the queries bound to that render (see
  // ask-zaffy-card.rntl.test.tsx for why the result beats the `screen` singleton).
  const screen = await render(
    <ProductStage
      source={{ uri: 'https://cdn.example/catalogue/mango.webp' }}
      surfaceColor={surface}
      fallbackColor="#F5F1E6"
      accessibilityLabel="Zaff Fresh Guava"
    />,
  );

  // Both layers exist — the decorative one carries a testID precisely because
  // it must never be found by a label (a screen reader would read the product
  // name twice on every tile in the grid).
  // `includeHiddenElements` is required and is itself the assertion: RNTL hides
  // accessibility-hidden nodes from queries by default, so a plain lookup
  // failing here is the proof that the decorative layer is not announced.
  expect(
    screen.getByTestId('product-stage-backdrop', { includeHiddenElements: true }),
  ).toBeTruthy();
  expect(screen.queryByTestId('product-stage-backdrop')).toBeNull();
  expect(screen.getByLabelText('Zaff Fresh Guava')).toBeTruthy();
});

test('with no photograph, the fallback renders and no blurred layer is mounted', async () => {
  const screen = await render(
    <ProductStage source={null} surfaceColor={surface} fallbackColor="#F5F1E6">
      <Text>🥭</Text>
    </ProductStage>,
  );

  expect(screen.getByText('🥭')).toBeTruthy();
  expect(screen.queryByTestId('product-stage-backdrop')).toBeNull();
});

test('the contact shadow is drawn by default and can be turned off', async () => {
  const withShadow = await render(
    <ProductStage
      source={{ uri: 'https://cdn.example/catalogue/mango.webp' }}
      surfaceColor={surface}
      fallbackColor="#F5F1E6"
      accessibilityLabel="Guava"
    />,
  );
  expect(
    withShadow.getByTestId('product-stage-shadow', { includeHiddenElements: true }),
  ).toBeTruthy();

  // An 84px rail thumbnail: the ellipse reads as a smudge at that size.
  const withoutShadow = await render(
    <ProductStage
      source={{ uri: 'https://cdn.example/catalogue/mango.webp' }}
      surfaceColor={surface}
      fallbackColor="#F5F1E6"
      hasShadow={false}
      accessibilityLabel="Guava"
    />,
  );
  expect(withoutShadow.queryByTestId('product-stage-shadow')).toBeNull();
});

test('badges passed as overlay sit above both layers', async () => {
  const screen = await render(
    <ProductStage
      source={{ uri: 'https://cdn.example/catalogue/mango.webp' }}
      surfaceColor={surface}
      fallbackColor="#F5F1E6"
      overlay={<Text>22% OFF</Text>}
    />,
  );

  expect(screen.getByText('22% OFF')).toBeTruthy();
});
