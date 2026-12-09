#!/usr/bin/env node
/**
 * Generates the Lottie JSON used by the ZAFF navigation bar.
 *
 * Two animations, both authored to the brand palette (gold #FFC703 on white):
 *
 *   zaff-indicator.json — the "activate" flourish. Plays once when the user
 *     taps the centre ZAFF button: two expanding gold rings fade out from the
 *     centre while a soft bloom pulses in. 36 frames @ 60fps = 600ms.
 *
 *   zaff-shimmer.json — a continuous diagonal sheen that sweeps across the
 *     gold button. Low opacity, 90 frames @ 60fps = 1.5s loop. Used only on
 *     the customer bar, never on the dark consoles.
 *
 *   zaff-cart-burst.json — eight gold sparks thrown outward from the centre,
 *     each on its own radius and decay. Plays once, 42 frames = 700ms. Fires
 *     when the basket count goes UP, i.e. the moment the customer actually got
 *     something they wanted — not on remove, which is a correction, not a win.
 *
 *   zaff-sparkle.json — a slow four-point star twinkle, 90 frames = 3s loop,
 *     very low amplitude. Sits behind the "MOST POPULAR" badge on the welcome
 *     carousel so the recommended offer is the one thing on that card that is
 *     subtly alive.
 *
 * Why generate rather than hand-write: these are procedural (rings, a rotated
 * gradient bar). Generating keeps the geometry honest and reviewable, and lets
 * the palette live in one place instead of being pasted into JSON blobs.
 *
 * Run: node scripts/generate-lottie.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(HERE, '..', 'apps', 'mobile', 'src', 'assets', 'lottie');

const GOLD = [1, 0.7804, 0.0118, 1]; // #FFC703
const GOLD_LIGHT = [1, 0.8275, 0.302, 1]; // #FFD34D
const FR = 60;

/** Minimal Lottie helpers — keeps the generated file readable. */
const anim = (name, frames, layers) => ({
  v: '5.9.0',
  fr: FR,
  ip: 0,
  op: frames,
  w: 200,
  h: 200,
  nm: name,
  ddd: 0,
  assets: [],
  layers,
  markers: [],
});

/** Ellipse "ring" built from a stroked ellipse path. */
const ringLayer = ({ name, sizeFrom, sizeTo, opacityKeys, strokeWidth, delay }) => ({
  ddd: 0,
  ind: delay,
  ty: 4,
  nm: name,
  sr: 1,
  ks: {
    o: { a: 1, k: opacityKeys },
    r: { a: 0, k: 0 },
    p: { a: 0, k: [100, 100, 0] },
    a: { a: 0, k: [0, 0, 0] },
    // uniform scale from sizeFrom to sizeTo (percent of the 100px artboard)
    s: {
      a: 1,
      k: [
        { t: 0, s: [sizeFrom, sizeFrom, 100], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
        { t: 36, s: [sizeTo, sizeTo, 100] },
      ],
    },
  },
  ao: 0,
  shapes: [
    {
      ty: 'gr',
      it: [
        { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [88, 88] }, nm: 'ellipse' },
        {
          ty: 'st',
          c: { a: 0, k: GOLD },
          o: { a: 0, k: 100 },
          w: { a: 0, k: strokeWidth },
          lc: 1,
          lj: 1,
          nm: 'stroke',
        },
        {
          ty: 'tr',
          p: { a: 0, k: [0, 0] },
          a: { a: 0, k: [0, 0] },
          s: { a: 0, k: [100, 100] },
          r: { a: 0, k: 0 },
          o: { a: 0, k: 100 },
          sk: { a: 0, k: 0 },
          sa: { a: 0, k: 0 },
          nm: 'transform',
        },
      ],
      nm: 'ring',
    },
  ],
  ip: 0,
  op: 36,
  st: 0,
  bm: 0,
});

/** Soft solid bloom that pops and settles. */
const bloomLayer = () => ({
  ddd: 0,
  ind: 99,
  ty: 4,
  nm: 'bloom',
  sr: 1,
  ks: {
    o: {
      a: 1,
      k: [
        { t: 0, s: [0], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
        { t: 8, s: [70], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
        { t: 36, s: [0] },
      ],
    },
    r: { a: 0, k: 0 },
    p: { a: 0, k: [100, 100, 0] },
    a: { a: 0, k: [0, 0, 0] },
    s: {
      a: 1,
      k: [
        { t: 0, s: [40, 40, 100], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
        { t: 36, s: [130, 130, 100] },
      ],
    },
  },
  ao: 0,
  shapes: [
    {
      ty: 'gr',
      it: [
        { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [96, 96] }, nm: 'ellipse' },
        { ty: 'fl', c: { a: 0, k: GOLD_LIGHT }, o: { a: 0, k: 100 }, r: 1, nm: 'fill' },
        {
          ty: 'tr',
          p: { a: 0, k: [0, 0] },
          a: { a: 0, k: [0, 0] },
          s: { a: 0, k: [100, 100] },
          r: { a: 0, k: 0 },
          o: { a: 0, k: 100 },
          sk: { a: 0, k: 0 },
          sa: { a: 0, k: 0 },
          nm: 'transform',
        },
      ],
      nm: 'bloom-g',
    },
  ],
  ip: 0,
  op: 36,
  st: 0,
  bm: 0,
});

const indicator = anim('zaff-indicator', 36, [
  bloomLayer(),
  ringLayer({
    name: 'ring-outer',
    sizeFrom: 55,
    sizeTo: 190,
    strokeWidth: 3,
    delay: 1,
    opacityKeys: [
      { t: 0, s: [0], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
      { t: 6, s: [85], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
      { t: 36, s: [0] },
    ],
  }),
  ringLayer({
    name: 'ring-inner',
    sizeFrom: 45,
    sizeTo: 130,
    strokeWidth: 5,
    delay: 2,
    opacityKeys: [
      { t: 0, s: [0], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
      { t: 5, s: [95], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
      { t: 30, s: [0] },
    ],
  }),
]);

/**
 * Shimmer: a thin light bar clipped to a circle, rotating and sweeping.
 * Deliberately subtle (max 34% opacity) — a highlight, not a disco.
 */
const shimmerBar = () => ({
  ddd: 0,
  ind: 1,
  ty: 4,
  nm: 'sheen',
  sr: 1,
  ks: {
    o: {
      a: 1,
      k: [
        { t: 0, s: [0], i: { x: [0.3], y: [1] }, o: { x: [0.5], y: [0] } },
        { t: 12, s: [34], i: { x: [0.4], y: [1] }, o: { x: [0.5], y: [0] } },
        { t: 72, s: [34], i: { x: [0.4], y: [1] }, o: { x: [0.5], y: [0] } },
        { t: 90, s: [0] },
      ],
    },
    r: { a: 0, k: -22 },
    p: { a: 0, k: [100, 100, 0] },
    a: { a: 0, k: [0, 0, 0] },
    s: { a: 0, k: [100, 100, 100] },
  },
  ao: 0,
  shapes: [
    {
      ty: 'gr',
      it: [
        {
          ty: 'rc',
          p: { a: 0, k: [0, 0] },
          s: { a: 0, k: [26, 240] },
          r: { a: 0, k: 13 },
          nm: 'bar',
        },
        { ty: 'fl', c: { a: 0, k: [1, 1, 1, 1] }, o: { a: 0, k: 100 }, r: 1, nm: 'fill' },
        {
          ty: 'tr',
          p: {
            a: 1,
            k: [
              { t: 0, s: [-90, 100], i: { x: [0.25], y: [1] }, o: { x: [0.5], y: [0] } },
              { t: 90, s: [290, 100] },
            ],
          },
          a: { a: 0, k: [0, 0] },
          s: { a: 0, k: [100, 100] },
          r: { a: 0, k: 0 },
          o: { a: 0, k: 100 },
          sk: { a: 0, k: 0 },
          sa: { a: 0, k: 0 },
          nm: 'transform',
        },
      ],
      nm: 'sheen-g',
    },
  ],
  ip: 0,
  op: 90,
  st: 0,
  bm: 0,
});

const shimmer = anim('zaff-shimmer', 90, [shimmerBar()]);

/**
 * Eight sparks thrown out from the centre.
 *
 * Each spark is a small rounded rect rotated to its own angle, translated
 * outward along that angle, and faded out. The rotation is baked into the layer
 * transform rather than drawn into the path, so one spark geometry serves all
 * eight and the shape stays a perfect capsule.
 */
const sparkLayer = (index, total, { reach, size, delay }) => {
  const angle = (360 / total) * index;
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad) * reach;
  const dy = Math.sin(rad) * reach;
  return {
    ddd: 0,
    ind: index,
    ty: 4,
    nm: `spark-${index}`,
    sr: 1,
    ks: {
      o: {
        a: 1,
        k: [
          { t: delay, s: [0], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
          { t: delay + 6, s: [100], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
          { t: delay + 34, s: [0] },
        ],
      },
      r: { a: 0, k: angle },
      p: {
        a: 1,
        k: [
          { t: delay, s: [100, 100, 0], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
          { t: delay + 34, s: [100 + dx, 100 + dy, 0] },
        ],
      },
      a: { a: 0, k: [0, 0, 0] },
      s: {
        a: 1,
        k: [
          { t: delay, s: [100, 100, 100], i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } },
          { t: delay + 34, s: [40, 40, 100] },
        ],
      },
    },
    ao: 0,
    shapes: [
      {
        ty: 'gr',
        it: [
          {
            ty: 'rc',
            p: { a: 0, k: [0, 0] },
            s: { a: 0, k: [size, size * 2.6] },
            r: { a: 0, k: size / 2 },
            nm: 'spark',
          },
          { ty: 'fl', c: { a: 0, k: GOLD }, o: { a: 0, k: 100 }, r: 1, nm: 'fill' },
          {
            ty: 'tr',
            p: { a: 0, k: [0, 0] },
            a: { a: 0, k: [0, 0] },
            s: { a: 0, k: [100, 100] },
            r: { a: 0, k: 0 },
            o: { a: 0, k: 100 },
            sk: { a: 0, k: 0 },
            sa: { a: 0, k: 0 },
            nm: 'transform',
          },
        ],
        nm: 'spark-g',
      },
    ],
    ip: 0,
    op: 42,
    st: 0,
    bm: 0,
  };
};

const SPARKS = 8;
const cartBurst = anim(
  'zaff-cart-burst',
  42,
  Array.from({ length: SPARKS }, (_, i) =>
    sparkLayer(i, SPARKS, {
      reach: 46,
      size: 5,
      // Alternate the delay so it does not read as one rigid ring.
      delay: i % 2 === 0 ? 0 : 3,
    }),
  ),
);

/**
 * Four-point star twinkle.
 *
 * A four-point star is two overlapping diamonds; drawn as a single path it is
 * cleaner, but a Lottie `sr` (star) primitive is exactly this shape and keeps
 * the generator honest about intent. Amplitude is low on purpose — this sits
 * behind a badge, not on top of the artwork.
 */
const twinkle = anim('zaff-sparkle', 90, [
  {
    ddd: 0,
    ind: 0,
    ty: 4,
    nm: 'star',
    sr: 1,
    ks: {
      o: {
        a: 1,
        k: [
          { t: 0, s: [18], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } },
          { t: 30, s: [70], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } },
          { t: 60, s: [18], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } },
          { t: 90, s: [18] },
        ],
      },
      r: {
        a: 1,
        k: [
          { t: 0, s: [0], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } },
          { t: 90, s: [45] },
        ],
      },
      p: { a: 0, k: [100, 100, 0] },
      a: { a: 0, k: [0, 0, 0] },
      s: {
        a: 1,
        k: [
          { t: 0, s: [78, 78, 100], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } },
          { t: 30, s: [100, 100, 100], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } },
          { t: 60, s: [78, 78, 100] },
        ],
      },
    },
    ao: 0,
    shapes: [
      {
        ty: 'gr',
        it: [
          {
            ty: 'sr',
            sy: 1,
            d: 1,
            pt: { a: 0, k: 4 },
            p: { a: 0, k: [0, 0] },
            r: { a: 0, k: 0 },
            or: { a: 0, k: 40 },
            os: { a: 0, k: 0 },
            ir: { a: 0, k: 9 },
            is: { a: 0, k: 0 },
            nm: 'star-path',
          },
          { ty: 'fl', c: { a: 0, k: GOLD_LIGHT }, o: { a: 0, k: 100 }, r: 1, nm: 'fill' },
          {
            ty: 'tr',
            p: { a: 0, k: [0, 0] },
            a: { a: 0, k: [0, 0] },
            s: { a: 0, k: [100, 100] },
            r: { a: 0, k: 0 },
            o: { a: 0, k: 100 },
            sk: { a: 0, k: 0 },
            sa: { a: 0, k: 0 },
            nm: 'transform',
          },
        ],
        nm: 'star-g',
      },
    ],
    ip: 0,
    op: 90,
    st: 0,
    bm: 0,
  },
]);

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'zaff-indicator.json'), JSON.stringify(indicator));
writeFileSync(join(OUT_DIR, 'zaff-shimmer.json'), JSON.stringify(shimmer));
writeFileSync(join(OUT_DIR, 'zaff-cart-burst.json'), JSON.stringify(cartBurst));
writeFileSync(join(OUT_DIR, 'zaff-sparkle.json'), JSON.stringify(twinkle));
console.log('wrote', join(OUT_DIR, 'zaff-indicator.json'));
console.log('wrote', join(OUT_DIR, 'zaff-shimmer.json'));
console.log('wrote', join(OUT_DIR, 'zaff-cart-burst.json'));
console.log('wrote', join(OUT_DIR, 'zaff-sparkle.json'));
