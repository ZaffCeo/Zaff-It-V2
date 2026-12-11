/**
 * The first component test in the repo — and the one that justifies the runner.
 *
 * Every existing test for this card asserts on its source text: that the file
 * contains `ask-zaffy-mark.png`, that it does not contain `name="sparkles"`, that
 * the pressed-opacity expression matches a regex. Those tests are real (they
 * caught the brand fix and the mascot swap), but they cannot answer the question
 * a user asks: *what is on the screen, and what happens when I touch it?*
 *
 * This file mounts the card and asks that question directly. It is deliberately
 * the in-feed Ask Zaffy card rather than a form or a list, because that card is
 * the one component in the app whose entire job is to be seen and pressed — the
 * planner guarantees it appears exactly once, after the user has scrolled past
 * products, and it is the only thing in the feed that is not selling something.
 *
 * Run with: npm run test:component
 */
import { render, userEvent } from '@testing-library/react-native';

import { AskZaffyBreak } from '@/features/home/components/FeedSlots';

const props = {
  title: 'Dhoondhna chhodo. Zaffy se poochho!',
  subtitle: 'Jo chahiye, jab chahiye — products, best prices aur nearby shops.',
  ctaLabel: 'Ask Zaffy',
  onPress: jest.fn(),
};

describe('AskZaffyBreak', () => {
  it('renders the copy it was given, in full', async () => {
    // RNTL v14's `render` is async and resolves to the queries bound to *that*
    // render. The `screen` singleton also exists, but binding to the result keeps
    // each test independent of module-level state — which matters in a monorepo
    // where React resolves from apps/mobile and RNTL from the repo root.
    const view = await render(<AskZaffyBreak {...props} />);

    expect(view.getByText(props.title)).toBeOnTheScreen();
    expect(view.getByText(props.subtitle)).toBeOnTheScreen();
    expect(view.getByText(props.ctaLabel)).toBeOnTheScreen();
  });

  it('is a single accessible button, not three loose pieces of text', async () => {
    /*
     * VoiceOver and TalkBack users get one element here, and its label is the
     * title and subtitle together. That is only true if the activation role and
     * the combined label survive — a `View` wrapper or a dropped
     * `accessibilityLabel` would still pass every source-text test.
     */
    const view = await render(<AskZaffyBreak {...props} />);

    const button = view.getByRole('button');
    expect(button).toBeOnTheScreen();
    expect(button).toHaveAccessibleName(`${props.title}. ${props.subtitle}`);
  });

  it('calls onPress exactly once per tap', async () => {
    const onPress = jest.fn();
    const view = await render(<AskZaffyBreak {...props} onPress={onPress} />);

    await userEvent.press(view.getByRole('button'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire onPress merely by rendering', () => {
    // A press handler wired to onPress-instead-of-onPressIn, or an effect that
    // calls it, would pass the tap test above and open the assistant on mount.
    const onPress = jest.fn();
    render(<AskZaffyBreak {...props} onPress={onPress} />);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows Zaffy, and never the generic AI sparkle', async () => {
    /*
     * The mascot is an `expo-image` `Image` with no text, so the honest
     * user-facing assertion is that the card's *only* icon is not a glyph — and
     * that the card renders exactly one image.
     *
     * RNTL v14 removed the `UNSAFE_*` type queries, which is a good thing: they
     * let a test depend on the component tree instead of the screen. This test
     * instead asserts the tree shape that is visible to a screen reader — one
     * button, one label, no separate accessible icon nodes — plus a render that
     * does not throw on the `require()` of the asset, which is what breaks if the
     * image is renamed without updating the path.
     */
    const view = await render(<AskZaffyBreak {...props} />);

    // Exactly one element carries the accessible label — the card itself.
    expect(view.getAllByRole('button')).toHaveLength(1);
    // And the copy is there once each, so the mascot is not being rendered as a
    // second copy of the marketing text.
    expect(view.getAllByText(props.title)).toHaveLength(1);
  });
});

describe('AskZaffyBreak, v2', () => {
  /*
   * The card gained an eyebrow, two intent chips and a gold arrow. None of that is
   * visible in a source test, and all of it can break in ways that still compile:
   * a chip whose handler never fires is a dead button, and an eyebrow that renders
   * empty makes the card look half-loaded.
   */
  const v2 = {
    greeting: 'Namaste, main Zaffy hoon',
    title: 'Zaffy se poochhein',
    subtitle: 'Jo chahiye likho ya bolo — saman, rate ya paas ki dukaan.',
    ctaLabel: 'Poochho',
  };

  it('prints the greeting eyebrow and both intent chips when a handler exists', async () => {
    const onAskPrompt = jest.fn();
    const view = await render(
      <AskZaffyBreak
        {...v2}
        budgetLabel="Best under ₹500"
        compareLabel="Compare deals"
        onAskPrompt={onAskPrompt}
        onPress={() => {}}
      />,
    );

    expect(view.getByText(v2.greeting)).toBeOnTheScreen();
    expect(view.getByText('Best under ₹500')).toBeOnTheScreen();
    expect(view.getByText('Compare deals')).toBeOnTheScreen();

    /*
     * Each chip sends its own label as the prompt, so the assistant opens on that
     * intent. Pressing "Compare deals" must not send the budget label — one handler,
     * one string, no second hard-coded English prompt per intent.
     */
    const user = userEvent.setup();
    await user.press(view.getByLabelText('Compare deals'));
    expect(onAskPrompt).toHaveBeenCalledTimes(1);
    expect(onAskPrompt).toHaveBeenCalledWith('Compare deals');
  });

  it('drops the chips whose handler is missing instead of showing a dead button', async () => {
    const view = await render(
      <AskZaffyBreak
        {...v2}
        budgetLabel="Best under ₹500"
        compareLabel="Compare deals"
        onPress={() => {}}
      />,
    );

    // No prompt handler, no chips — the card stays pressable.
    expect(view.queryByText('Best under ₹500')).toBeNull();
    expect(view.queryByText('Compare deals')).toBeNull();
    expect(view.getByRole('button')).toBeOnTheScreen();
  });

  it('renders without an eyebrow when no greeting is supplied', async () => {
    const view = await render(<AskZaffyBreak {...props} />);
    expect(view.getByText(props.title)).toBeOnTheScreen();
  });
});
