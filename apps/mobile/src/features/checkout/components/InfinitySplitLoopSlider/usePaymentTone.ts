import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, type AudioPlayer, setAudioModeAsync } from 'expo-audio';

/**
 * The sound of the money moving: one gold tone, played once, when the halves meet.
 *
 * Three rules shaped this, and each one is why the obvious version was rejected:
 *
 *   1. **Not on every drag.** The tone belongs to the commit, not to the gesture. A
 *      control that chimes while the customer is still deciding turns a payment
 *      into a slot machine.
 *   2. **Never a reason to fail.** Audio is a native module and a bundled file; if
 *      either is missing on some build, the order still has to go through. Every
 *      call here is wrapped, and a silent confirm is a complete confirm.
 *   3. **A player that outlives the render.** `createAudioPlayer` in a `useEffect`
 *      rather than `useAudioPlayer` at render: the hook is fine for a player whose
 *      source never changes, but this component can mount inside a list that
 *      re-renders on every keystroke of the coupon field, and a new player per
 *      render is a new decoder per render.
 *
 * The file is generated, not licensed: a two-note bell (D6 over A6) with a warm
 * sub, 0.85 s, trimmed to a fade so it cannot end on a click. It lives in
 * `assets/sounds/payment-confirm.wav` — mono 16-bit, 75 KB, small enough to ship in
 * the bundle and honest enough to be ours.
 */
const TONE = require('../../../../../assets/sounds/payment-confirm.wav');

export const usePaymentTone = () => {
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    let disposed = false;
    let created: AudioPlayer | null = null;
    void (async () => {
      try {
        /* Respect the silent switch: a confirmation chime is not worth waking a
           sleeping shop floor, and iOS is the only platform that asks. */
        if (Platform.OS === 'ios') {
          await setAudioModeAsync({ playsInSilentMode: false });
        }
        created = createAudioPlayer(TONE);
        created.volume = 0.75;
        if (!disposed) playerRef.current = created;
      } catch {
        /* No audio on this build. The emblem still glows. */
      }
    })();
    return () => {
      disposed = true;
      try {
        created?.remove();
      } catch {
        /* already gone */
      }
    };
  }, []);

  return useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    void (async () => {
      try {
        /* Rewind first: the second payment in a session must not start halfway
           through the first one's tail. */
        await player.seekTo(0);
        player.play();
      } catch {
        /* ignore — see rule 2 */
      }
    })();
  }, []);
};
