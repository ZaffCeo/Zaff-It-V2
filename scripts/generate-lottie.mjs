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

const GOLD = [1, 0.7804, 0.0118, 1];      // #FFC703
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
        { ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [26, 240] }, r: { a: 0, k: 13 }, nm: 'bar' },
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

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'zaff-indicator.json'), JSON.stringify(indicator));
writeFileSync(join(OUT_DIR, 'zaff-shimmer.json'), JSON.stringify(shimmer));
console.log('wrote', join(OUT_DIR, 'zaff-indicator.json'));
console.log('wrote', join(OUT_DIR, 'zaff-shimmer.json'));
