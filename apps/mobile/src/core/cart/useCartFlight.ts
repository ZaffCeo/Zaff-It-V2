/**
 * `useCartFlight` — wires a product's add/remove control to the flying-token
 * animation without the screen having to know the animation exists.
 *
 * ## Usage
 *
 * ```tsx
 * const flight = useCartFlight();
 *
 * <Pressable
 *   ref={flight.refFor(item.product_id)}
 *   onPress={() => {
 *     flight.launch({ kind: 'add', productId: item.product_id, glyph: '🍅' });
 *     addToCart(payload);
 *   }}
 * />
 * ```
 *
 * The ref is per product, not one shared ref: a grid has dozens of add buttons
 * and the token must leave from the one that was actually tapped.
 *
 * ## Why it measures *before* the state change
 *
 * `measureInWindow` is async, and the cart update re-renders immediately. If the
 * screen measured after the update the node could already be unmounted (a "1 in
 * cart" button is replaced by a stepper) and the flight would silently not
 * happen. Capturing the rect first and then emitting keeps the origin stable.
 *
 * ## Why the glyph
 *
 * Most catalogue items have no image, so the token would otherwise be a blank
 * white disc flying across the screen — which reads as a rendering bug. The
 * store already carries an emoji-art fallback (`pickProductArt`); passing it
 * through makes the token recognisably *that* item.
 */
import { useCallback, useMemo, useRef } from 'react';
/*
 * `ViewInstance`, not `View`. In react-native 0.88 `View` is the *component*
 * type, so `useRef<View>` and `(node: View) => void` describe a function, not a
 * mounted node — and `node.measureInWindow` stops typechecking. `ViewInstance`
 * is the host instance the ref actually receives.
 */
import type { ViewInstance } from 'react-native';
import { emitCartFlight, measureOrigin } from './cartFlightBus';

export interface LaunchOptions {
  kind: 'add' | 'remove';
  /** Key used to find the source view. Must match a `refFor` key. */
  productId: string;
  imageUri?: string | null;
  glyph?: string;
}

export interface CartFlight {
  /** Registers the source view for a product. Pass to `ref` on the control. */
  refFor: (productId: string) => (node: ViewInstance | null) => void;
  /** Measures the source and emits the flight. Fire-and-forget. */
  launch: (options: LaunchOptions) => void;
}

export function useCartFlight(): CartFlight {
  const views = useRef(new Map<string, ViewInstance>());

  const refFor = useCallback(
    (productId: string) => (node: ViewInstance | null) => {
      if (node) views.current.set(productId, node);
      else views.current.delete(productId);
    },
    [],
  );

  const launch = useCallback((options: LaunchOptions) => {
    const node = views.current.get(options.productId) ?? null;
    void measureOrigin(node as never).then((rect) => {
      if (!rect) return;
      emitCartFlight({
        kind: options.kind,
        // Centre of the control, so a token leaves from the middle of the button
        // rather than its top-left corner.
        from: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
        imageUri: options.imageUri ?? null,
        glyph: options.glyph,
      });
    });
  }, []);

  return useMemo(() => ({ refFor, launch }), [launch, refFor]);
}

export default useCartFlight;
