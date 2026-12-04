/**
 * Decides whether the home shelf's empty-state card should render.
 *
 * Both list implementations (FlatList on web, FlashList on native) need the
 * same answer, and getting it wrong is visible: on a catalogue failure the
 * screen used to draw the error banner *and* the "nothing in stock" card, so a
 * customer saw two retry buttons and two contradictory explanations of one
 * event. The rule is therefore explicit and shared:
 *
 *  - still loading        → no empty card (the skeleton owns the space)
 *  - an error is showing  → no empty card (the banner owns the message)
 *  - otherwise            → the shelf is genuinely empty, say so once
 *
 * Kept free of React and of i18n so it can be unit-tested directly.
 */
export interface ShelfStateInput {
  /** The catalogue request is in flight. */
  loading: boolean;
  /** User-facing error text, or `null` when the last load succeeded. */
  errorMsg: string | null;
}

export function shouldShowEmptyShelf({ loading, errorMsg }: ShelfStateInput): boolean {
  return !loading && errorMsg === null;
}
