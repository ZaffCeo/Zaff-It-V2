/**
 * Is the soft keyboard open, and how much of the screen is it hiding?
 *
 * ## Why this exists
 *
 * The sign-in screen is a tall column: brand lockup, hero illustration, phone
 * field, OTP boxes, verify button, trust footer. It only fits because the hero
 * shrinks on short screens — but "short" was measured with
 * `useWindowDimensions().height`, which reports the **window**, not the space the
 * keyboard leaves behind. On Android with `adjustResize` the window height does
 * not change when the keyboard opens; on iOS it does not either. So the hero kept
 * its full height while roughly 40% of the screen slid in from the bottom, and
 * the OTP boxes and the verify button ended up underneath it. That is the
 * "keyboard opens and the screen falls apart" report.
 *
 * `KeyboardAvoidingView` fixes the *container*, not the layout decisions inside
 * it: it shrinks the scroll area, and a column that assumed it had the full window
 * still overflows — which a ScrollView happily clips.
 *
 * ## What it returns
 *
 * `keyboardHeight` is 0 when closed. `availableHeight` is the window height minus
 * that, and it is the number a layout should measure against.
 *
 * iOS fires `keyboardWillShow` with the animation duration up front; Android
 * fires `keyboardDidShow` after the fact. Both are listened to, and the `will`
 * events win where they exist because they arrive before the frame that would
 * otherwise be laid out wrong.
 */
import { useEffect, useState } from 'react';
import { Keyboard, Platform, useWindowDimensions } from 'react-native';

export type KeyboardState = {
  /** Height of the soft keyboard in dp, 0 when closed. */
  keyboardHeight: number;
  /** Window height minus the keyboard — what a layout actually has to work with. */
  availableHeight: number;
};

export function useKeyboardHeight(): KeyboardState {
  const { height } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (event: { endCoordinates: { height: number } }): void => {
      setKeyboardHeight(Math.max(0, Math.round(event.endCoordinates.height)));
    };
    const onHide = (): void => setKeyboardHeight(0);

    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return {
    keyboardHeight,
    // Never below 0: a keyboard taller than a short landscape window is possible.
    availableHeight: Math.max(0, height - keyboardHeight),
  };
}
