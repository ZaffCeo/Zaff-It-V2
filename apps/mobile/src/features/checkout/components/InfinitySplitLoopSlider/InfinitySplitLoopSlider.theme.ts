/**
 * The Infinity-Z slider's palette — every colour the design was drawn with, named.
 *
 * The brief's slider is a dark capsule with brushed gold: a track at `#181A20`, a
 * gold ramp from `#FFE270` through `#F5A623` to `#B87914`, and one mint `#22C55E`
 * that means *paid*. Those are the founder's own values and they are kept exactly;
 * what this file adds is the naming, because a colour that exists only inside a
 * stylesheet cannot be changed once, and the hex-literal ratchet in this repo
 * exists to keep that from happening again.
 *
 * Deliberately *not* `WARM.cta`: the slider is an object lit from within (gold on
 * near-black), not a brand-filled surface, and forcing the brand green onto it
 * would make it look like a second button rather than the last gesture.
 */
export const INFINITY_SLIDER_COLOURS = {
  /** Track body. Near-black with a blue cast, not pure black. */
  track: '#181A20',
  /** Track hairline while idle. */
  trackBorder: 'rgba(245, 166, 35, 0.38)',
  /** Track hairline once the order is placed. */
  trackBorderConfirmed: '#22C55E',
  /*
   * Progress wash behind the thumb — a *gradient* rather than a flat tint.
   *
   * Measured from a screenshot: a flat `rgba(245,166,35,0.12)` over the near-black
   * capsule computes to `rgb(51,42,32)`, and at full drag that covered the whole
   * capsule in a colour the eye reads as muddy dark brown. Light behind a thumb
   * should fall off away from the thumb, so the wash is transparent at the left
   * end and gold at the leading edge.
   */
  trailIdle: 'rgba(245,166,35,0.0)',
  trailArmed: 'rgba(255,214,0,0.30)',
  trailConfirmed: 'rgba(34,197,94,0.26)',
  /** Prompt text. Warm white, never #FFF: the capsule is warm, not clinical. */
  promptText: '#FFFDF9',
  /** The ∞ glyph itself. */
  promptGlyph: '#FFC703',
  /** Spinner inside the prompt. */
  spinner: '#FFD600',
  /** Thumb body and its rim. */
  thumb: '#23262F',
  thumbBorder: 'rgba(255, 214, 0, 0.55)',
  thumbGlow: '#F5A623',
  /** Dock behind the right half-loop. */
  dock: 'rgba(255, 255, 255, 0.04)',
  dockBorder: 'rgba(245, 166, 35, 0.22)',
  /** Locked dock: mint rim, mint wash, mint glow. */
  dockLockedBorder: '#22C55E',
  dockLockedWash: 'rgba(34, 197, 94, 0.12)',
  dockLockedGlow: '#22C55E',
  /** Confirmed row. */
  confirmedText: '#FFFDF9',
  confirmedAmount: '#22C55E',
  confirmedBadge: '#22C55E',
  /** The tick drawn *inside* the mint badge. */
  confirmedTick: '#181A20',
  /*
   * The emblem's own light.
   *
   * The mark is the real one (`assets/brand/zaff-infinity-mark.png`, cut from the
   * founder's logo file with its black backplate keyed out), so the slider no
   * longer draws an approximation of it — which also means the glow has to be
   * light *behind a photograph-grade object* rather than a stroke on a canvas.
   * Three discs bloom behind it at different opacities: gold 0.34 wide, gold 0.34
   * tight, and the near-white core. Mint is not in the light — a green disc behind
   * gold metal tints the artwork; it belongs to the rim, the trail and the
   * sentence, which is where `paid` is actually said.
   */
  emblemHaloGold: 'rgba(255, 199, 3, 0.34)',
  emblemCoreGold: 'rgba(255, 226, 112, 0.85)',
  emblemHaloMint: 'rgba(34, 197, 94, 0.40)',
} as const;
