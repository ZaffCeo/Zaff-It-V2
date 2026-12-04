/**
 * `useAutoHideBar` — one line per screen that makes the bottom bar get out of the
 * way while the user reads forward, and come back when they scroll back.
 *
 * ```tsx
 * const onScroll = useAutoHideBar();
 *
 * <FlashList onScroll={onScroll} scrollEventThrottle={16} ... />
 * ```
 *
 * ## Why a hook and not a wrapper component
 *
 * The five tab screens use four different scroll views (`FlashList`, `ScrollView`
 * and a couple of nested horizontal rails). A wrapper would have to know which
 * one is the vertical scroller on each screen and would break the moment a screen
 * changed its list. A hook hands the caller the exact callback type its own
 * component already accepts, so wiring is one prop and nothing about the screen's
 * layout changes.
 *
 * ## The throttle contract
 *
 * `scrollEventThrottle={16}` is required on iOS for `onScroll` to fire per frame;
 * without it the direction signal is sampled once per gesture and the bar only
 * hides after the fling has already ended. The hook cannot set it for the caller,
 * so it is documented here and in every call site.
 *
 * ## Horizontal rails are excluded
 *
 * `onScroll` fires for horizontal carousels too. Vertical offset does not change
 * there, so `reportScrollOffset` sees a zero delta and the dead zone absorbs it —
 * but only if the caller passes `contentOffset.y`, not the whole event. The
 * signature below enforces that.
 */
import { useCallback } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { reportScrollOffset } from './useScrollVisibility';

/**
 * Minimal shape of the event: only `contentOffset.y` is read, so `FlatList`,
 * `ScrollView` and `FlashList` all satisfy it without a cast at the call site.
 */
export interface ScrollOffsetEvent {
  nativeEvent: { contentOffset: { y: number } };
}

/**
 * Returns an `onScroll` handler.
 *
 * Stable identity (`useCallback` with no deps) so it never invalidates a memoised
 * list item or forces `FlashList` to re-evaluate its render props.
 */
export function useAutoHideBar(): (event: ScrollOffsetEvent) => void {
  return useCallback((event: ScrollOffsetEvent) => {
    reportScrollOffset(event?.nativeEvent?.contentOffset?.y ?? 0);
  }, []);
}

/**
 * Re-exported so a call site can pass a `NativeSyntheticEvent` without importing
 * from `react-native` itself. Both are structurally compatible with
 * `ScrollOffsetEvent`.
 */
export type AutoHideScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
