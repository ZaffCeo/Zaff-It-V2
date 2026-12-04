/**
 * Scroll-direction signal — the one input that hides and reveals the bottom bar.
 *
 * ## The rule
 *
 * The bar hides while the user is reading *forward* (swiping up, content moving
 * away) and returns the moment they start moving back (swiping down). That is
 * the whole contract, and it deliberately does not depend on which screen is
 * mounted.
 *
 * ## Why a store and not context
 *
 * Five tab screens each own a different scroll container (`FlashList`,
 * `ScrollView`, and in one case a nested horizontal rail). A context would need a
 * provider above the navigator and would still have to be re-plumbed for every
 * new screen. A module-level store is the smaller tool for a one-way value that
 * is written by many places and read by one.
 *
 * ## Why direction and not depth
 *
 * The rule is about the *gesture*, not the position: a bar that reappeared just
 * because the list stopped moving would fight the user, who is still reading the
 * part of the page they scrolled to. Depth is only used for one thing — pinning
 * the bar at the very top, where there is nothing to get out of the way for.
 *
 * ## Thresholds
 *
 * Two different numbers on purpose:
 *
 *   - `DIRECTION_THRESHOLD` (6dp) is the dead zone between "forward" and "back".
 *     Without it, the rubber-band jitter at the top of a list flips the bar open
 *     and closed on every frame.
 *   - `TOP_REVEAL_OFFSET` (24dp) keeps the bar pinned while the list is at the
 *     very top. Hiding the navigation on the home screen while the hero is still
 *     visible would remove the entry points before the user has read anything.
 */
import { useSyncExternalStore } from 'react';

/** Dead zone between "forward" and "back" before a change is acted on. */
const DIRECTION_THRESHOLD = 6;

/** Below this scroll offset the bar stays visible, whatever the direction. */
const TOP_REVEAL_OFFSET = 24;

type Listener = () => void;

interface ScrollState {
  /** True when the bar should be off-screen. */
  hidden: boolean;
}

let state: ScrollState = { hidden: false };
const listeners = new Set<Listener>();

let lastOffset: number | null = null;

function emit(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // A subscriber must never break scrolling.
    }
  }
}

function setHidden(next: boolean): void {
  if (state.hidden === next) return;
  // New object so `useSyncExternalStore` sees a change.
  state = { hidden: next };
  emit();
}

/**
 * Feeds a scroll event into the controller.
 *
 * Every scroll container in the app should call this from its `onScroll` with the
 * raw `contentOffset.y`. Calling it from several mounted screens is safe: the
 * offset history is reset by `resetScrollSignal()` on focus change, so a screen
 * that just became active is never compared against another screen's last offset.
 */
export function reportScrollOffset(offsetY: number): void {
  if (!Number.isFinite(offsetY)) return;

  const previous = lastOffset;
  lastOffset = offsetY;

  // Nothing to compare on the first event after a reset.
  if (previous === null) return;

  /*
   * Always visible near the top of the content. This check runs before any
   * direction logic so that a fast flick back to the top reveals the bar on the
   * same frame the hero appears, rather than after a threshold delay.
   */
  if (offsetY <= TOP_REVEAL_OFFSET) {
    setHidden(false);
    return;
  }

  const delta = offsetY - previous;

  if (delta > DIRECTION_THRESHOLD) {
    // Content moving up: reading forward, get the chrome out of the way.
    setHidden(true);
  } else if (delta < -DIRECTION_THRESHOLD) {
    // Content moving down: the user is looking back, bring the bar with them.
    setHidden(false);
  }
  // Inside the dead zone nothing changes: a hidden bar stays hidden and a shown
  // bar stays shown, so a resting finger cannot pop the bar open mid-read.
}

/**
 * Forgets the offset history. Call on tab focus.
 *
 * Without this, switching from a screen scrolled to 2000dp to one at the top
 * would register as a 2000dp backward scroll and pop the bar open for no reason.
 */
export function resetScrollSignal(): void {
  lastOffset = null;
  setHidden(false);
}

/** Force the bar visible — used when a modal opens over the list. */
export function revealBar(): void {
  setHidden(false);
}

/* ─────────────────────────────── React binding ─────────────────────────────── */

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ScrollState {
  return state;
}

/** Reads the current hide state. One subscription, one boolean. */
export function useScrollHiddenBar(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot).hidden;
}
