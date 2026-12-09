/**
 * Cart flight events — a tiny bus between "an item was added or removed" and
 * "the cart pill that should feel it".
 *
 * ## Why a bus instead of props
 *
 * `addToCart` is called from eight screens. Threading a callback from each one up
 * to the tab bar would mean eight new props, eight chances to forget one, and a
 * screen that silently stops animating. The store is the single place that
 * *knows* the basket changed, but the store is also the worst place to fire an
 * animation from: it is persisted, it is read by reducers, and firing side
 * effects inside `set()` is how a cart update turns into a render loop.
 *
 * So the store stays pure and the *screens* emit. Every call site already has a
 * layout position for the product it just added (it is rendering the button), so
 * the emissary has exactly the one thing the animation needs and the store does
 * not have: where on the screen the item came from.
 *
 * ## Why not a context
 *
 * A context would force every screen to be wrapped by a provider that the tab bar
 * owns, which inverts the dependency (screens do not know the bar exists). A
 * module-scope emitter is the smaller tool for a one-way, fire-and-forget signal
 * with no state to read back.
 *
 * ## Ordering guarantees
 *
 * Listener call order is insertion order. Nothing here is async; a listener that
 * throws is isolated so one broken animation cannot stop a cart update from
 * being reflected in the bar.
 */

export interface CartFlightEvent {
  /** Where the flying token starts, in window coordinates. */
  from: { x: number; y: number };
  /** `add` flies into the pill; `remove` flees out of it and fades. */
  kind: 'add' | 'remove';
  /**
   * What to draw on the token: usually a tiny product thumbnail so the
   * animation reads as *that item* moving, not a generic dot.
   */
  imageUri?: string | null;
  /** Fallback glyph/emoji when there is no image (most catalogue items). */
  glyph?: string;
  /** Distinguishes rapid repeats of the same product for React keys. */
  id: number;
}

type Listener = (event: CartFlightEvent) => void;

const listeners = new Set<Listener>();

let nextId = 1;

/**
 * Emit a flight. Safe to call from anywhere, including a screen that unmounts
 * immediately after (the listener owns the animation's lifetime, not the caller).
 */
export function emitCartFlight(event: Omit<CartFlightEvent, 'id'>): void {
  const payload: CartFlightEvent = { ...event, id: nextId++ };
  for (const listener of listeners) {
    try {
      listener(payload);
    } catch {
      // An animation must never break the cart action that triggered it.
    }
  }
}

/** Subscribe. Returns an unsubscribe function — always call it on unmount. */
export function onCartFlight(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Measures a view for the flight's origin.
 *
 * The caller owns the ref because only it knows which element is the "source"
 * (the add button, the quantity stepper, the row). Returns `null` rather than
 * throwing when the view is gone — a flight without an origin is better skipped
 * than crashed.
 */
export type MeasuredView = {
  measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void;
} | null;

export function measureOrigin(
  view: MeasuredView,
): Promise<{ x: number; y: number; width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!view) {
      resolve(null);
      return;
    }
    try {
      view.measureInWindow((x, y, width, height) => {
        if ([x, y, width, height].some((n) => !Number.isFinite(n))) {
          resolve(null);
          return;
        }
        resolve({ x, y, width, height });
      });
    } catch {
      resolve(null);
    }
  });
}
