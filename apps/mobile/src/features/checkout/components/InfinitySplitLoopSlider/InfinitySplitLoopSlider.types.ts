export type SliderStatus = 'idle' | 'dragging' | 'loading' | 'confirmed';

export interface InfinitySplitLoopSliderProps {
  /**
   * The order total, already formatted by the app's money formatter ("₹420").
   *
   * The design took rupees as a number; the app carries paise and formats in one
   * place, so a formatted string is what arrives here and the slider never does
   * arithmetic on money.
   */
  amountLabel: string;
  /** Text before the ∞, e.g. "Complete ∞" — the glyph is pulled out and painted gold. */
  promptLabel: string;
  /** Text after the ∞, e.g. "to Pay". */
  promptSuffix: string;
  /** Confirmed row's lead, e.g. "Order Confirmed". */
  confirmedLabel: string;
  /** Screen-reader label for the whole control. */
  accessibilityLabel: string;
  /** Fired once the halves snap together (>= 88 % of the slide). */
  onComplete: () => Promise<void> | void;
  /** Nothing can be paid right now (no address, quote still verifying). */
  disabled?: boolean;
  /** The payment is in flight. */
  isLoading?: boolean;
  /** The order landed; the slider locks rather than inviting a second. */
  paid?: boolean;
  testID?: string;
}
