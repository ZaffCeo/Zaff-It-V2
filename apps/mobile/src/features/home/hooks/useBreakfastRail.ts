/**
 * What the breakfast rail should say, and stay right about it.
 *
 * The rail no longer disappears at 11:00 — it changes its name. That makes this
 * hook simpler in one way and stricter in another:
 *
 *   - **simpler**: there are only two clock phases (`morning`, `day`), and both
 *     render something. No "should this exist" branch.
 *   - **stricter**: the moment the name changes is visible. A customer watching the
 *     screen at 10:59 sees "Morning Essentials"; at 11:00 it becomes "Breakfast &
 *     Dairy". If the hook were stale, the screen would keep saying "Morning" — a
 *     small lie, every morning, forever.
 *
 * ## Why a 30-second poll and not a timer for the next boundary
 *
 * A `setTimeout` to 11:00 is exact but fragile on a phone: the device sleeps, the
 * clock jumps, the app is backgrounded for nine hours and the timer does not fire
 * when it should. A 30-second poll bound to a two-value return is a few hundred
 * cheap comparisons in a session and cannot be wrong by more than half a minute.
 *
 * The timer only runs while the screen is mounted, and the value is re-checked when
 * the app comes back to the foreground — which is how a phone actually spends the
 * night.
 */
import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { railPhase, type RailPhase } from '../morningEssentials';

/** How often the phase is re-checked while the screen is visible. */
const POLL_MS = 30_000;

export interface BreakfastRailState {
  /** `morning` before 11:00 IST, `day` after. Only the name depends on this. */
  phase: RailPhase;
  /**
   * True when nothing can be delivered right now.
   *
   * Set by the caller from real store state — never computed here, because a clock
   * cannot know that MKN-CENTRAL runs until 01:00 while the zone closes at 21:00.
   */
  closed: boolean;
}

export function useBreakfastRail(closed: boolean): BreakfastRailState {
  const [phase, setPhase] = useState<RailPhase>(() => railPhase());
  const appState = useRef<AppStateStatus>(AppState.currentState as AppStateStatus);

  useEffect(() => {
    const check = () =>
      setPhase((prev) => {
        const next = railPhase();
        // Same phase → same state object. Setting an equal string would not re-render
        // in React, but returning `prev` keeps the intent explicit and survives a
        // future change to an object-shaped phase.
        return next === prev ? prev : next;
      });

    /*
     * Re-check on the two events that make the value stale even though the poll has
     * not fired: the app coming back from the background (the night) and a clock
     * that jumped.
     */
    const onAppStateChange = (next: AppStateStatus) => {
      const wasBackground = (appState.current ?? '').match(/inactive|background/);
      appState.current = next;
      if (wasBackground && next === 'active') check();
    };

    const sub = AppState.addEventListener('change', onAppStateChange);
    const timer = setInterval(check, POLL_MS);
    // Cheap, and closes the gap between initial state and the first tick.
    check();

    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);

  return { phase, closed };
}
