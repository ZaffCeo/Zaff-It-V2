/**
 * The rotation, as a hook. The field only renders what this returns.
 *
 * ## Rules this file enforces, and why each one is a hook and not an `if`
 *
 *   1. **Stop on focus, stop on typing.** Both are the same condition:
 *      `shouldRotate` wants an empty, unfocused field. The timer's effect depends
 *      on that flag, so focus clears the pending timeout instead of racing it.
 *   2. **Never overwrite what the customer typed.** The hook reads `value` and
 *      only *decides*; it never writes to the input. The placeholder is a
 *      separate layer (see `AuroraSearchField`), so a half-typed "aam" cannot be
 *      replaced by "Fresh fruits...".
 *   3. **Language change is immediate.** The index resets to 0 in an effect keyed
 *      on `language`, so the first line of the new language paints on the same
 *      commit — not 2.8 s later, and never a line from the previous language.
 *   4. **Cleared on unmount.** One `setTimeout` at a time, always returned from
 *      its effect. No interval survives the screen, so no memory leak and no
 *      "setState on unmounted component".
 *
 * ## Reduced motion
 *
 * Read from `AccessibilityInfo`, not reanimated, so the decision is available
 * before the animation library mounts and so it can be exercised in a unit test.
 * When it is on, `shouldRotate` returns false: the first line stays, no timers
 * run, and nothing moves. The brief asks for respect, not for a slower animation.
 */
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  PLACEHOLDER_ROTATION_MS,
  nextPlaceholderIndex,
  placeholderAt,
  placeholderLines,
  shouldRotate,
  type SearchPlaceholderKey,
} from './searchPlaceholders';

/** The device's reduced-motion setting, kept current. */
export function useReducedMotionPreference(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    const read = (value: boolean) => {
      if (alive) setReduced(value);
    };
    AccessibilityInfo.isReduceMotionEnabled()
      .then(read)
      .catch(() => read(false));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', read);
    return () => {
      alive = false;
      subscription?.remove?.();
    };
  }, []);

  return reduced;
}

export interface RotatingPlaceholder {
  /** The line to show right now. Never empty. */
  text: string;
  /** Its position in the language's list; exposed for the animation key. */
  index: number;
  /** How many lines the active language has. */
  count: number;
  /** False when the field is focused, has text, or motion is reduced. */
  rotating: boolean;
}

export function useRotatingPlaceholder(input: {
  language: string;
  dictionary: Partial<Record<SearchPlaceholderKey, string>>;
  value: string;
  focused: boolean;
}): RotatingPlaceholder {
  const { language, dictionary, value, focused } = input;
  const reducedMotion = useReducedMotionPreference();

  const lines = useMemo(() => placeholderLines(dictionary), [dictionary]);
  const [index, setIndex] = useState(0);

  /* A new language is a new list: start at its first line. */
  useEffect(() => {
    setIndex(0);
  }, [language]);

  const rotating = shouldRotate({
    value,
    focused,
    lineCount: lines.length,
    reducedMotion,
  });

  useEffect(() => {
    if (!rotating) return;
    const id = setTimeout(() => {
      setIndex((current) => nextPlaceholderIndex(current, lines.length));
    }, PLACEHOLDER_ROTATION_MS);
    return () => clearTimeout(id);
  }, [rotating, index, lines.length]);

  /* `index` can be left over from a longer list; `placeholderAt` wraps it. */
  return { text: placeholderAt(lines, index), index, count: lines.length, rotating };
}
