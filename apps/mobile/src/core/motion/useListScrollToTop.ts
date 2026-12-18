/**
 * "Take me back to the top" for the two list components this app renders.
 *
 * ## Why a hook with two refs
 *
 * Web renders `FlatList`, native renders `FlashList`, and their refs are different
 * types with the same `scrollToOffset` method. A single structural ref
 * (`{ scrollToOffset }`) compiles for neither: `ref` on a `FlatList` wants
 * `FlatList<Item>`, and TypeScript is right to insist — the two are different objects
 * with different methods, and pretending otherwise is how a call site works on web and
 * throws on Android. So both refs exist, exactly one is attached, and the caller never
 * has to know which.
 *
 * ## Why the refs and not state
 *
 * Scrolling is an imperative call, not a render. Putting the list in state would
 * re-render the feed the moment it mounted — and on every remount of the list, which
 * `FlatList` does whenever its `data` identity changes.
 */
import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import type { FlatList } from 'react-native';
import type { FlashListRef } from '@shopify/flash-list';

export interface ListScrollToTop<T> {
  /** Attach to the `FlatList` (web). */
  flatRef: React.RefObject<FlatList<T> | null>;
  /** Attach to the `FlashList` (native). */
  flashRef: React.RefObject<FlashListRef<T> | null>;
  /** Scroll the mounted list to offset 0. Safe to call before mount. */
  scrollToTop: (options?: { animated?: boolean }) => void;
}

export function useListScrollToTop<T>(): ListScrollToTop<T> {
  const flatRef = useRef<FlatList<T>>(null);
  const flashRef = useRef<FlashListRef<T>>(null);

  const scrollToTop = useCallback((options?: { animated?: boolean }) => {
    const list = Platform.OS === 'web' ? flatRef.current : flashRef.current;
    list?.scrollToOffset({ offset: 0, animated: options?.animated ?? true });
  }, []);

  return { flatRef, flashRef, scrollToTop };
}
