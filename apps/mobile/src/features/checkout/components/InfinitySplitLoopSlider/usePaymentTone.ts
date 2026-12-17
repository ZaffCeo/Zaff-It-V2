/**
 * The tone now belongs to the live slider, so this module only re-exports it.
 *
 * `InfinitySplitLoopSlider` is dead code kept alive by its own test suite; duplicating the
 * player here would have meant two decoders and two files to keep in step. The single
 * implementation lives one directory up, next to the component that uses it.
 */
export { usePaymentTone } from '../usePaymentTone';
