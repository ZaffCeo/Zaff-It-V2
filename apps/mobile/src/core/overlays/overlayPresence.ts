/**
 * Full-screen overlay presence — "is something covering the app right now?".
 *
 * ## Why this exists at all
 *
 * The basket pill floats above the navigator, so it cannot see a React Native
 * `Modal` rendering over it: a modal is a separate native window on Android and
 * a portal on web, and neither is a navigation route. The pill's own route rule
 * (`cartVisibility.ts`) therefore cannot answer the question "is the user
 * looking at a dialog?". Without a signal, the pill keeps floating *above* the
 * dimmed backdrop of a dialog — the classic bug where a checkout shortcut is the
 * brightest thing on a screen that is asking a yes/no question.
 *
 * ## The shape: a counted registry, not a boolean
 *
 * Overlays nest (a legal sheet opened from an address sheet) and they unmount in
 * arbitrary order (a sheet closes because the user navigated away while it was
 * open). A boolean would be cleared by the *first* unmount even if a second
 * overlay is still up. A counter that is pushed and popped in an effect gives the
 * same answer for the simple case and stays correct for the nested one.
 *
 * The counter can never go below zero: `popOverlay` clamps, because an unmount
 * without a matching mount (a hot reload, a thrown error inside the effect) must
 * not leave the pill permanently hidden.
 *
 * ## Why `useSyncExternalStore`
 *
 * Same reason as the scroll store: the writer is a component far from the
 * reader, and the alternative is a context provider that every modal would have
 * to be wrapped in. This is a dozen lines and cannot be mis-mounted.
 */
import { useEffect, useSyncExternalStore } from 'react';

let count = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // A subscriber must never be able to break a modal opening.
    }
  }
}

/** Registers an overlay. Call from an effect, never during render. */
export function pushOverlay(): void {
  count += 1;
  emit();
}

/** Unregisters an overlay. Clamped at zero — see the file header. */
export function popOverlay(): void {
  count = Math.max(0, count - 1);
  emit();
}

/** Test/hot-reload hook: forget every registration. */
export function resetOverlays(): void {
  count = 0;
  emit();
}

/** Current overlay depth. Exported for the visibility resolver and for tests. */
export function overlayCount(): number {
  return count;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): number {
  return count;
}

/** Live overlay depth for components that react to it (the pill does). */
export function useOverlayCount(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Marks the calling component's lifetime as "an overlay is open".
 *
 * ```ts
 * useOverlayPresence();   // inside a Modal's content
 * ```
 *
 * `active` exists so a modal that stays mounted but is closed can release the
 * slot without unmounting — `Modal visible={false}` keeps its children alive on
 * Android.
 */
export function useOverlayPresence(active = true): void {
  useEffect(() => {
    if (!active) return;
    pushOverlay();
    return () => popOverlay();
  }, [active]);
}
