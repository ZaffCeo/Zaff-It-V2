import { useEffect, useState } from 'react';
import * as Network from 'expo-network';

/**
 * Device connectivity, as one boolean the UI can render.
 *
 * ── WHY A HOOK AND NOT A CONTEXT ────────────────────────────────────────────
 * `expo-network`'s listener is cheap and the OS multiplexes it, but every mount
 * still opens a subscription. A context would save some of that and would also
 * re-render every consumer on every connectivity flap, at whatever depth they
 * sit. The banner is mounted at a handful of places at most, so a plain hook is
 * the smaller thing: each consumer subscribes, unmounts cleanly, and nothing in
 * the tree re-renders because a train entered a tunnel.
 *
 * ── WHY `isInternetReachable` IS HONESTLY TRI-STATE ─────────────────────────
 * `expo-network` reports `isConnected` (is there a network interface up) and
 * `isInternetReachable` (can it actually reach the internet). They disagree in
 * exactly the case that matters most — a hotel wifi portal, or a captive link
 * that is "connected" and useless. On platforms where the OS does not answer the
 * reachability question, the field is `undefined`.
 *
 * So this hook only claims "offline" when the OS says so with certainty:
 *   - `isConnected === false`          → offline, certainly
 *   - `isInternetReachable === false`  → offline, certainly
 *   - either field `undefined`/`true`  → not claimed offline
 *
 * The asymmetry is deliberate. A false "you are offline" banner on a working
 * connection teaches customers to ignore the banner, which costs more than a
 * missed one. The opposite error — no banner on a dead connection — is what the
 * app already did, and every screen's own request failure covers it.
 *
 * ── WHAT THIS DOES NOT DO ───────────────────────────────────────────────────
 * It does not poll, retry, or report anything. It is a view of the OS's opinion,
 * nothing else, and it never gates a write: an order attempt while this says
 * "online" still needs the server to accept it.
 */
export function useNetworkStatus(): { offline: boolean } {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const apply = (state: Network.NetworkState) => {
      if (cancelled) return;
      const known =
        state.isConnected === false || state.isInternetReachable === false;
      setOffline(known);
    };

    /* The first read, so the banner is right on mount rather than after the
     * first change. A rejection here means the module could not answer — that is
     * NOT evidence of being offline, so it leaves the state alone. */
    Network.getNetworkStateAsync()
      .then(apply)
      .catch(() => undefined);

    const subscription = Network.addNetworkStateListener(apply);
    return () => {
      cancelled = true;
      /* `EventSubscription`, not a bare function: calling it is what removes the
       * listener. Reading `.remove` off a function is the classic Expo mistake. */
      subscription.remove();
    };
  }, []);

  return { offline };
}
