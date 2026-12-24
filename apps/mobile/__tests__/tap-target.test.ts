/**
 * Tap-target floor: 44 × 44 dp, the number both platform guidelines pick, per
 * pressable element.
 *
 * ── WHERE THIS CAME FROM ────────────────────────────────────────────────────
 * Two earlier audits found sub-44 discs by eye (`social-links.test.ts` records
 * the home screen's 24), and both stopped at the screen they were looking at.
 * The rule is not screen-specific: a 36dp close button is 36dp on the security
 * modal, on the checkout header, and on the rider's SOS sheet.
 *
 * ── WHAT COUNTS ─────────────────────────────────────────────────────────────
 * Only what the code states. A pressable with an explicit numeric `width` and
 * `height` (or `minWidth`/`minHeight`) below 44 fails unless the same tag pads
 * itself with `hitSlop` — 36dp + 4dp on each side is 44dp of finger, which is
 * the thing being measured. Layout-derived sizes (flex, padding, children) are
 * out of scope: reading them would mean running Yoga, and a test that guesses
 * would be worse than no test.
 *
 * Measured 2026-12-23: 28 controls across 16 files sat under the floor — the
 * chat header's four 36dp buttons, the SOS close disc, the stepper +/- on the
 * home rails (22–30dp wide), and ten back arrows at 34–40dp. Each one now pads
 * itself by `ceil((44 - size) / 2)` dp, which moves no pixel on screen and only
 * widens the touch area.
 *
 * ── WHY A CEILING ───────────────────────────────────────────────────────────
 * Same shape as `a11y-pressable-labels.test.ts`: per-file numbers, all zero,
 * and they may only go down. Fixing a file without lowering its number fails,
 * so the debt cannot grow back through a quiet revert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

/**
 * The numbers come from `TOUCH_TARGETS`, not from this file: a test that hardcodes
 * 44 can drift from the token every screen already imports.
 */
const TOKENS = readFileSync(join(root, 'packages/shared/src/tokens.ts'), 'utf8');
const tokenNumber = (name: string): number => {
  const m = new RegExp(`${name}: (\\d+)`).exec(TOKENS);
  assert.ok(m, `TOUCH_TARGETS.${name} not found in packages/shared/src/tokens.ts`);
  return Number(m[1]);
};
const MIN_TARGET = tokenNumber('minSize');

/** All zero: every sized pressable pads itself to 44dp. May only go down. */
const TAP_TARGET_DEBT: Record<string, number> = {};
const TOTAL_CEILING = 0;

const sourceFiles = (): string[] =>
  execFileSync('git', ['ls-files', 'apps/mobile/src'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((f) => f.endsWith('.tsx'));

/** Opening tags with brace depth tracked, so `>` inside a style object is not the end. */
const openingTags = (src: string): { tag: string; line: number }[] => {
  const out: { tag: string; line: number }[] = [];
  const re = /<(Pressable|TouchableOpacity|TouchableHighlight|PressableScale)\b/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    let depth = 0;
    let i = m.index;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      else if (ch === '>' && depth === 0) break;
    }
    out.push({ tag: src.slice(m.index, i + 1), line: src.slice(0, m.index).split('\n').length });
    re.lastIndex = i;
  }
  return out;
};

/**
 * Style objects declared in one file, as name → declaration body.
 *
 * Depth-aware rather than regex-per-block: `borderRadius: RADII.full, shadow: { … }`
 * inside a style would otherwise cut the body at the first `}` and the size
 * would be read from whatever came next.
 */
const styleBodies = (src: string): Map<string, string> => {
  const out = new Map<string, string>();
  const open = /(?:StyleSheet\.create|createStyles)\s*\(\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = open.exec(src))) {
    let depth = 0;
    const start = m.index + m[0].length - 1;
    let i = start;
    for (; i < src.length; i += 1) {
      if (src[i] === '{') depth += 1;
      else if (src[i] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const body = src.slice(start + 1, i);
    const entry = /(?:^|\n)\s{2,4}(\w+)\s*:\s*\{/g;
    let e: RegExpExecArray | null;
    while ((e = entry.exec(body))) {
      let d = 0;
      let j = body.indexOf('{', e.index);
      const begin = j;
      for (; j < body.length; j += 1) {
        if (body[j] === '{') d += 1;
        else if (body[j] === '}') {
          d -= 1;
          if (d === 0) break;
        }
      }
      out.set(e[1], body.slice(begin + 1, j));
      entry.lastIndex = j;
    }
    open.lastIndex = i;
  }
  return out;
};

const dirCache = new Map<string, Map<string, string>>();
/** The file's own styles plus every sibling style module (`laundryStyles.ts`). */
const stylesFor = (rel: string): Map<string, string> => {
  const cached = dirCache.get(rel);
  if (cached) return cached;
  const abs = join(root, rel);
  const merged = new Map<string, string>();
  // Own declarations win: a sibling module's `cta` is a different button.
  for (const [k, v] of styleBodies(readFileSync(abs, 'utf8'))) merged.set(k, v);
  const dir = dirname(abs);
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.ts') && !f.endsWith('.tsx')) continue;
    const p = join(dir, f);
    if (!existsSync(p)) continue;
    for (const [k, v] of styleBodies(readFileSync(p, 'utf8'))) if (!merged.has(k)) merged.set(k, v);
  }
  dirCache.set(rel, merged);
  return merged;
};

/**
 * Drop nested objects before reading a size: `shadowOffset: { width: 0 }` is not
 * the button's width, and reading it as one reported every shadowed button as 0dp.
 */
const flatten = (body: string): string => {
  let out = body;
  let prev = '';
  while (prev !== out) {
    prev = out;
    out = out.replace(/\{[^{}]*\}/g, '');
  }
  return out;
};

const numeric = (body: string, prop: string): number | null => {
  const m = new RegExp(`(?:^|[\\s,{])${prop}:\\s*(\\d+)\\b`).exec(flatten(body));
  return m ? Number(m[1]) : null;
};

/** A file-local constant a tag may pass to `hitSlop` (`DOT_SLOP`, `ACTION_HIT_SLOP`). */
const localConst = (src: string, name: string): string | null => {
  const m = new RegExp(`const ${name}\\s*=\\s*(\\{[^}]*\\}|\\d+)`).exec(src);
  return m ? m[1] : null;
};

const slopSides = (raw: string): { x: number; y: number } => {
  if (/^\d+$/.test(raw)) return { x: Number(raw), y: Number(raw) };
  const side = (name: string) => {
    const s = new RegExp(`${name}:\\s*(\\d+)`).exec(raw);
    return s ? Number(s[1]) : 0;
  };
  return { x: Math.min(side('left'), side('right')), y: Math.min(side('top'), side('bottom')) };
};

/**
 * `hitSlop={4}`, `hitSlop={{ top: 6, … }}` and `hitSlop={TOUCH_TARGETS.hitSlopDefault}`
 * all count — the token is 8dp a side, which is how most of these controls pass.
 */
const hitSlopExpr = (tag: string): string | null => {
  const at = tag.indexOf('hitSlop={');
  if (at < 0) return null;
  let depth = 0;
  for (let i = tag.indexOf('{', at); i < tag.length; i += 1) {
    if (tag[i] === '{') depth += 1;
    else if (tag[i] === '}') {
      depth -= 1;
      if (depth === 0) return tag.slice(at + 'hitSlop={'.length, i);
    }
  }
  return null;
};

const hitSlop = (tag: string, src: string): { x: number; y: number } => {
  const raw = hitSlopExpr(tag);
  if (!raw) return { x: 0, y: 0 };
  if (/^\d+$/.test(raw)) return { x: Number(raw), y: Number(raw) };
  if (raw.startsWith('{')) return slopSides(raw);
  const ident = raw.replace(/^TOUCH_TARGETS\./, '').trim();
  if (ident !== raw) {
    const token = new RegExp(`${ident}: (\\{[^}]*\\})`).exec(TOKENS);
    if (token) return slopSides(token[1]);
  }
  const local = localConst(src, ident);
  return local ? slopSides(local) : { x: 0, y: 0 };
};

const boxOf = (tag: string, styles: Map<string, string>): { w: number; h: number } | null => {
  const bodies: string[] = [];
  for (const m of tag.matchAll(/styles\.(\w+)/g)) {
    const body = styles.get(m[1]);
    if (body) bodies.push(body);
  }
  for (const m of tag.matchAll(/style=\{\{([^]*?)\}\s*\}/g)) bodies.push(m[1]);
  const pick = (prop: string, alt: string) => {
    for (const b of bodies) {
      const v = numeric(b, prop) ?? numeric(b, alt);
      if (v !== null) return v;
    }
    return null;
  };
  // `minWidth: 0` means "may shrink", not "is 0dp wide".
  const w = pick('width', 'minWidth');
  const h = pick('height', 'minHeight');
  return w === null || h === null || w === 0 || h === 0 ? null : { w, h };
};

test('every sized pressable offers 44 × 44 dp of finger', () => {
  const offenders: Record<string, string[]> = {};
  for (const rel of sourceFiles()) {
    const src = readFileSync(join(root, rel), 'utf8');
    const styles = stylesFor(rel);
    for (const { tag, line } of openingTags(src)) {
      const box = boxOf(tag, styles);
      if (!box) continue;
      const slop = hitSlop(tag, src);
      const w = box.w + slop.x * 2;
      const h = box.h + slop.y * 2;
      if (w >= MIN_TARGET && h >= MIN_TARGET) continue;
      const short = rel.replace('apps/mobile/src/', '');
      (offenders[short] ??= []).push(`${short}:${line} ${box.w}x${box.h} (${w}x${h} with hitSlop)`);
    }
  }

  const detail = Object.entries(offenders)
    .map(([file, list]) => `${file}: ${list.length} under ${MIN_TARGET}dp — ${list.join('; ')}`)
    .join('\n');

  for (const [file, list] of Object.entries(offenders)) {
    const ceiling = TAP_TARGET_DEBT[file] ?? 0;
    assert.ok(
      list.length <= ceiling,
      `${file}: ${list.length} under 44dp, ceiling ${ceiling}\n${list[0]}`,
    );
  }
  const total = Object.values(offenders).reduce((n, list) => n + list.length, 0);
  assert.ok(total <= TOTAL_CEILING, `${total} pressables under ${MIN_TARGET}dp:\n${detail}`);
});
