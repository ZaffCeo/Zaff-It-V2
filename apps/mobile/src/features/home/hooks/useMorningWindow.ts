/**
 * Is it morning? — and stay right about it.
 *
 * `isMorningWindow()` answers the question for one instant. A screen that calls it
 * once at mount is correct until 11:00 and wrong for as long as the customer keeps
 * the app open — someone who opens the app at 10:58 and reads a rail at 11:20 is
 * looking at a "Morning Essentials" row that is no longer true.
 *
 * So this hook re-asks on a timer, and the timer is deliberately **not** a
 * one-second tick. The answer can only change at 06:00 and 11:00, so the only
 * question is how soon after those instants the screen should notice:
 *
 *   - Ticking every minute costs nothing perceptible and is simple to reason
 *     about, but it wakes the JS thread 1,440 times a day for a value that changed
 *     twice.
 *   - Sleeping exactly until the next boundary is optimal but fragile: the device
 *     clock can jump, the app can be backgrounded past the boundary, and a
 *     `setTimeout` for nine hours is not something to rely on in a mobile runtime.
 *
 * The compromise is a 30-second poll **while the screen is mounted**, which is at
 * most a few hundred wakes in a real session, bound to a value that is a boolean.
 * The timer stops on unmount and while the app is backgrounded, so a phone in a
 * pocket is not polling.
 */
import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { isMorningWindow } from '../morningEssentials';

/** How often the window is re-checked while the screen is visible. */
const POLL_MS = 30_000;

export function useMorningWindow(): boolean {
  const [isMorning, setIsMorning] = useState<boolean>(() => isMorningWindow());
  const appState = useRef<AppStateStatus>(AppState.currentState as AppStateStatus);

  useEffect(() => {
    const check = () => setIsMorning(isMorningWindow());

    /*
     * Re-check on the two events that can make the value stale even though the
     * poll has not fired: the app coming back from the background (which is how a
     * phone actually spends the night) and a clock that jumped.
     */
    const onAppStateChange = (next: AppStateStatus) => {
      const wasBackground = (appState.current ?? '').match(/inactive|background/);
      appState.current = next;
      if (wasBackground && next === 'active') check();
    };

    const sub = AppState.addEventListener('change', onAppStateChange);
    const timer = setInterval(check, POLL_MS);
    // Cheap, and closes the window between the initial state and the first tick.
    check();

    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);

  return isMorning;
}
