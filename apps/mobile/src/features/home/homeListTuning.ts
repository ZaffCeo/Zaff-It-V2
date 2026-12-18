/**
 * How much of the home feed each renderer mounts before the user gets there.
 *
 * Both halves are one decision — "do not mount twenty cells to show three" — expressed
 * in the vocabulary each list actually has, which is why the two objects share no keys.
 * They live here rather than inline in the screen for a mundane reason with a real
 * consequence: the screen has a line budget, and the budget exists so that the next
 * person adding a prop has to think about where it belongs.
 *
 * ## FlashList (native)
 *
 * It renders against an estimate and draws ahead of the viewport. Without both numbers
 * it measures every slot as it goes and mounts nothing early, so the first screen after
 * a cold start fills in while the user is already looking at it — the "slow" feel is
 * mostly this.
 *
 * ## FlatList (web)
 *
 * It mounts its first batch synchronously and then grows it in timed batches, and its
 * defaults (ten cells, a 21-screen window) are sized for a 2015 phone. The home feed's
 * first cells are a full-width header and two rails, so ten cells is more than a screen
 * and mounting them all before first paint is exactly the jank we are avoiding. Three
 * to start, six per batch, a window of nine screens.
 *
 * Nothing here changes what is on screen, only when it mounts.
 */

export interface WebListTuning {
  initialNumToRender: number;
  maxToRenderPerBatch: number;
  windowSize: number;
  updateCellsBatchingPeriod: number;
}

export interface NativeListTuning {
  estimatedItemSize: number;
  drawDistance: number;
}

export const WEB_LIST_TUNING: WebListTuning = {
  initialNumToRender: 3,
  maxToRenderPerBatch: 6,
  windowSize: 9,
  updateCellsBatchingPeriod: 32,
};

export const NATIVE_LIST_TUNING: NativeListTuning = {
  estimatedItemSize: 320,
  drawDistance: 600,
};
