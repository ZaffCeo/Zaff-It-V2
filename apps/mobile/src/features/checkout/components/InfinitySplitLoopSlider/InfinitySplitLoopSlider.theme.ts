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
  /** Progress wash behind the thumb: gold, then mint as it arms. */
  trailIdle: 'rgba(245,166,35,0.10)',
  trailArmed: 'rgba(245,166,35,0.24)',
  trailConfirmed: 'rgba(34,197,94,0.20)',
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
} as const;

/**
 * Brushed-gold ramp for the Infinity-Z stroke.
 *
 * Three stops, same argument the ZAFF disc makes: a two-stop ramp reads as a flat
 * colour under a diagonal gradient, three reads as a moulded emblem.
 */
export const INFINITY_GOLD_STOPS = [
  { offset: '0%', color: '#FFE270' },
  { offset: '50%', color: '#F5A623' },
  { offset: '100%', color: '#B87914' },
] as const;
