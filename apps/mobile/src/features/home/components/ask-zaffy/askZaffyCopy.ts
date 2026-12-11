/**
 * Ask Zaffy's copy, in the customer's language.
 *
 * ## Why the banner gets its own copy builder
 *
 * The card is the only place in the app that *speaks* as Zaffy rather than about
 * the shop, so its four lines are written as a greeting, not as labels: a literal
 * translation of "Type or say what you need" into Marwari sounds like a form. The
 * four languages therefore keep their own phrasing — Hinglish says "Jo chahiye likho
 * ya bolo", Hindi says "जो चाहिए वह लिखें या बोलें", Marwari says "जको चाहीजै वो लिखो
 * या बोलो" — while the *shape* (greeting · headline · one line · one action · two
 * chips) stays identical, which is what lets the layout be the same card in all
 * four.
 *
 * ## Why a function and not four literals in the component
 *
 * The dictionary already holds every string per language; a builder is what proves
 * the four are wired the same way and lets a test demand that no locale falls back
 * to English by accident. It also gives the component one object instead of five
 * props, so the card cannot be rendered with a Hindi greeting and an English hint.
 */
import type { TranslationDictionary } from '@/i18n/types';

/**
 * The card's view model — six strings, named for where they land on the card
 * (`ctaLabel`, `scanLabel`) rather than for their dictionary key. That is what lets
 * `FeedSlotView` spread it straight into `AskZaffyBreak`: one object, no chance of a
 * Hindi greeting being paired with an English hint.
 */
export interface AskZaffyCopy {
  greeting: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  /** The reference's first intent: "Best under ₹500". */
  budgetLabel: string;
  /** The reference's second intent: "Compare deals". */
  compareLabel: string;
}

/** Only the keys the card needs — narrow on purpose. */
export type AskZaffyCopySource = Pick<
  TranslationDictionary,
  | 'askZaffyTitle'
  | 'askZaffySubtitle'
  | 'askZaffyCta'
  | 'askZaffyV2Greeting'
  | 'askZaffyV2Hint'
  | 'askZaffyV2BudgetChip'
  | 'askZaffyV2CompareChip'
>;

/**
 * Builds the card's copy.
 *
 * The **hint** replaces the older `askZaffySubtitle` as the line under the title:
 * the v2 card has room for one sentence and it should describe what the assistant
 * *does*, not list three nouns. `askZaffySubtitle` is still the fallback for a
 * locale that has not been given a v2 hint, so a missing translation degrades to
 * the previous line instead of an empty card.
 */
export function buildAskZaffyCopy(source: AskZaffyCopySource): AskZaffyCopy {
  return {
    greeting: source.askZaffyV2Greeting,
    title: source.askZaffyTitle,
    subtitle: source.askZaffyV2Hint || source.askZaffySubtitle,
    ctaLabel: source.askZaffyCta,
    budgetLabel: source.askZaffyV2BudgetChip,
    compareLabel: source.askZaffyV2CompareChip,
  };
}
