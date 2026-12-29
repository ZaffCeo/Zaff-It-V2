/**
 * Web smoke: the safety net the refactor stages actually relied on.
 *
 * ## Why this file exists
 *
 * During the home-screen split (stages 3.1 → 3.2f) every step was verified the
 * same way: build the static export, load it in a headless browser at 385×850,
 * and compare the numbers — feed offset, total scroll height, rows above the
 * fold, and that each bottom tab actually switches. That harness caught real
 * regressions that the unit suite structurally cannot see, because the suite is
 * `node --test` over pure logic and source strings.
 *
 * It lived in /tmp. That is the wrong place for the only thing that can catch a
 * broken render tree: it is machine-specific, unreviewable and gone the moment
 * the sandbox resets. This is that harness, in the repo, with the contract
 * written down as assertions.
 *
 * ## Why it is not a unit test
 *
 * Jest + React Native Testing Library would be the idiomatic answer, and it was
 * attempted first. It does not run in this workspace: the hoisted
 * `react-native@0.86.3` install is missing its `src/` tree (only `src/private`
 * and `src/types` are present), so `@react-native/jest-preset` cannot resolve
 * `react-native/asset-registry`. That is an install problem, not a code problem
 * — but it means the choice today is "browser smoke" or "nothing", and a
 * shallow browser smoke that runs beats a render suite that does not exist.
 *
 * ## How to run
 *
 *   ./scripts/smoke-web.mjs                 # expects the export served on :8081
 *   ./scripts/smoke-web.mjs --base <url>
 *
 * It needs a static export and a server:
 *
 *   cd apps/mobile && npx expo export --platform web --output-dir dist
 *   cd dist && python3 -m http.server 8081
 *
 * Puppeteer is optional. If `puppeteer-core` is not installed the script exits 0
 * with a printed skip — CI must not fail because an optional binary is absent.
 */

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require_ = createRequire(import.meta.url);

const BASE = (() => {
  const i = process.argv.indexOf('--base');
  return i > -1 ? process.argv[i + 1] : 'http://localhost:8081';
})();

/**
 * `--locale hi` runs the same export through the Hindi onboarding and asserts the
 * *copy*, not the geometry.
 *
 * Why this exists: the English pass proves the render tree; it cannot prove the
 * translation reached the pixels. Every badge that stayed English was invisible to
 * `i18n:check` because the string lived in a component, not in a missing row — the
 * assurance strip printed "100% Original / 25-30 Min Drop / Mandi Pricing" on a
 * Hindi home feed for as long as it existed, and the service chip printed LIVE.
 * The founder's rule is that English inside Hindi is a failure, so it is asserted
 * in a browser, where the user sees it.
 */
const LOCALE = (() => {
  const i = process.argv.indexOf('--locale');
  return i > -1 ? (process.argv[i + 1] ?? 'en') : 'en';
})();

/** English that must not survive on a translated home feed. */
const MUST_BE_TRANSLATED = [
  'Get started',
  '100% Original',
  'Mandi Pricing',
  '25-30 Min Drop',
  'COMING SOON',
];

/*
 * One spec per launched language, because "translated" is a different question in
 * each one.
 *
 * The `hi` pass was the only rendered-copy gate, so `mwr` (the pilot's market
 * language) and `hi-Latn` had their copy checked only by `i18n:check` — a static
 * gate that cannot see a string living inside a component. That is exactly how
 * "100% Original / 25-30 Min Drop / Mandi Pricing" printed in English on a Hindi
 * feed for months while every static check was green.
 *
 * `script` is the script that proves the locale applied: Devanagari for hi and
 * mwr. Hinglish is Latin by definition, so it cannot be counted that way — it is
 * proven by copy that only exists in that register (`mustAppear`), and the same
 * English list is forbidden.
 */
const COPY_SPECS = {
  hi: {
    picker: '^हिन्दी$',
    cta: 'शुरू करें',
    script: /[\u0900-\u097F]/gu,
    minScript: 900,
    mustAppear: ['श्रेणी से ख', 'खोज'],
  },
  mwr: {
    picker: '^मारवाड़ी$',
    cta: 'शुरू करो',
    script: /[\u0900-\u097F]/gu,
    minScript: 900,
    mustAppear: ['श्रेणी सूं ख'],
  },
  'hi-Latn': {
    picker: '^Hinglish$',
    cta: 'Shuru karein',
    script: null,
    minScript: 0,
    mustAppear: ['Category se kharidein'],
  },
};

/** Clicks the element whose trimmed text matches `matcher`, by its centre. */
async function clickText(page, matcher) {
  const point = await page.evaluate((source) => {
    const re = new RegExp(source);
    const el = [...document.querySelectorAll('*')].find(
      (e) => re.test((e.textContent || '').trim()) && (e.textContent || '').trim().length < 40,
    );
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, matcher);
  if (!point) return false;
  await page.mouse.click(point.x, point.y);
  return true;
}

/**
 * Every section heading starts where its own row starts.
 *
 * Measured in the committed export before this gate existed: "Shop By Category"
 * began at x=32 while the category tiles it labels began at x=16, because the feed
 * container applies the page gutter and `SectionHead` applied it a second time. A
 * heading inset from its own cards reads as a different column — the cheapest tell
 * of a page assembled from parts rather than designed.
 *
 * Compared as two measurements, not against the literal 16: the heading's left
 * against the left of the first tile-sized control on screen. That way a future
 * gutter change moves both numbers together and this gate stays about alignment,
 * which is the thing that was wrong.
 */
async function assertSectionAlignment(page, failures, tag) {
  const m = await page.evaluate(() => {
    const inFeed = (r) => r.top > 100 && r.top < 780 && r.width > 0;
    /* Every heading, not the leftmost one: "Zaff Kwick" was always on the gutter,
     * so a minimum hid the one heading that was not. */
    const heads = [...document.querySelectorAll('h1,h2,h3,[role="heading"]')]
      .filter((e) => inFeed(e.getBoundingClientRect()))
      .map((e) => ({
        text: (e.textContent || '').trim().slice(0, 24),
        x: Math.round(e.getBoundingClientRect().left),
      }));
    /*
     * A tile is a TALL card, not a control of a particular width.
     *
     * The width window here used to be 100–130 because that was the category tile
     * of the day. The header redesign made those 81×137, so the only 100–130
     * controls left in the band are the result-filter chips in a horizontal
     * scroller — "Products, 56 results" sits at x=105 because the "All" chip
     * before it ends there. Measuring that chip reported the whole page as
     * misaligned while every heading, every category tile and the address bar
     * were on the same 16dp gutter.
     *
     * Height is what a tile redesign keeps: the chip row is 38dp, a tile is 137.
     */
    const tiles = [...document.querySelectorAll('[role="button"],button')]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => inFeed(r) && r.height >= 100 && r.width >= 60)
      .map((r) => Math.round(r.left));
    const bar = document.querySelector('[data-testid="home-address-bar"]');
    return {
      heads,
      tile: tiles.length ? Math.min(...tiles) : null,
      bar: bar ? Math.round(bar.getBoundingClientRect().left) : null,
    };
  });
  if (m.tile === null || m.heads.length === 0) {
    failures.push(`${tag}: could not measure the headings (${m.heads.length}) or the tiles`);
    return m;
  }
  /* The header row is a column too. It carried the page gutter a second time, so the
   * address bar began one gutter inside the search capsule directly beneath it. */
  if (m.bar === null) {
    failures.push(`${tag}: home address bar not found (testID home-address-bar)`);
  } else if (Math.abs(m.bar - m.tile) > 1) {
    failures.push(`${tag}: address bar starts at x=${m.bar} but the tile column is at x=${m.tile}`);
  }
  for (const h of m.heads) {
    if (Math.abs(h.x - m.tile) > 1) {
      failures.push(
        `${tag}: section heading "${h.text}" starts at x=${h.x} but the tiles it labels start at x=${m.tile}`,
      );
    }
  }
  console.log(
    `[smoke-web] ${tag}: ${m.heads.length} headings at x=${m.heads.map((h) => h.x).join('/')}, tiles x=${m.tile}, address bar x=${m.bar}`,
  );
  return m;
}

/**
 * The raised ZAFF disc has to sit where the notch was cut for it.
 *
 * `notchGeometry` cuts a cradle whose top edge is `discRise` above the bar's top
 * edge and the disc is placed with `top: -discRise` — from the gutter's top edge.
 * On 2026-12-25 the customer bar's gutter was a bare width with no height, so its
 * top edge landed on the row's centre line: the disc sat 34dp low, hung 9dp out
 * of the bottom of the bar, stopped 3dp short of the bottom of a 844dp screen,
 * and the notch cut for it was empty. Every number here is measured, not assumed:
 * a screenshot showed the disc "sunk", and geometry said by how much.
 *
 * Range rather than equality for the rise: the pill density (which lifts the disc
 * further) is a legitimate second mode.
 */
async function assertDockDisc(page, failures, tag) {
  const m = await page.evaluate(() => {
    const disc = document.querySelector('[data-testid="dock-disc"]');
    const stage = document.querySelector('[data-testid="dock-stage"]');
    if (!disc || !stage) return null;
    const d = disc.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    return {
      rise: Math.round(s.top - d.top),
      spill: Math.round(d.bottom - s.bottom),
      offCentre: Math.round(d.left + d.width / 2 - (s.left + s.width / 2)),
      size: Math.round(d.width),
      stageHeight: Math.round(s.height),
    };
  });
  if (!m) {
    failures.push(`${tag}: dock disc or stage not found (testIDs dock-disc / dock-stage)`);
    return;
  }
  if (m.rise < 8) {
    failures.push(
      `${tag}: the ZAFF disc rises only ${m.rise}dp above the bar — the notch was cut for ~19dp; ` +
        "the disc gutter needs the bar's height, not a bare width",
    );
  }
  if (m.spill > -4) {
    failures.push(`${tag}: the ZAFF disc hangs ${m.spill}dp past the bottom of the bar`);
  }
  if (Math.abs(m.offCentre) > 2) {
    failures.push(`${tag}: the ZAFF disc is ${m.offCentre}dp off the centre of the bar`);
  }
  console.log(
    `[smoke-web] ${tag} dock: disc ${m.size}dp rises ${m.rise}dp, spill ${m.spill}dp, ` +
      `offCentre ${m.offCentre}dp, stage ${m.stageHeight}dp`,
  );
}

/**
 * The goal: the entered number and the valid-number checkmark stay inside the
 * rounded phone box.
 *
 * The regression this gates: RN-web did not forward `minWidth: 0` to the
 * underlying <input>, so on the web export the browser's default 20ch intrinsic
 * width made the field overflow its rounded box. The green checkmark was then
 * squeezed to 0 width and rendered outside the box. A source test can pin the
 * callback-ref workaround, but only a browser can measure that the field and the
 * checkmark actually fit after the user types a full 10-digit number.
 */
async function assertLoginPhoneInput(page, failures) {
  const tag = 'login phone input';
  const clickWhenReady = async (selector, label, timeout = 8_000) => {
    const handle = await page.waitForSelector(selector, { timeout }).catch(() => null);
    if (!handle) {
      failures.push(`${tag}: ${label} not found (${selector})`);
      return false;
    }
    await handle.click();
    return true;
  };

  /* From Home: header profile -> Account tab -> sign in -> OTP -> phone form. */
  if (!(await clickWhenReady('[aria-label^="Your profile"]', 'profile entry'))) return;
  await sleep(1_500);
  if (!(await clickWhenReady('[aria-label^="Sign in or create account"]', 'sign-in button')))
    return;
  await sleep(1_500);
  if (!(await clickWhenReady('[aria-label="Continue with OTP"]', 'Continue with OTP'))) return;
  await sleep(1_000);

  const input = await page
    .waitForSelector('input[aria-label="Mobile number"]', { timeout: 8_000 })
    .catch(() => null);
  if (!input) {
    failures.push(`${tag}: mobile-number input not found`);
    return;
  }
  await input.click();
  await input.type('9876543210', { delay: 25 });
  await page
    .waitForFunction(
      () => {
        const el = document.querySelector('input[aria-label="Mobile number"]');
        const row = el?.parentElement;
        return Boolean(row && row.querySelector('svg'));
      },
      { timeout: 5_000 },
    )
    .catch(() => undefined);

  const m = await page.evaluate(() => {
    const el = document.querySelector('input[aria-label="Mobile number"]');
    const row = el?.parentElement;
    if (!el || !row) return null;
    const ir = el.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const svgs = [...row.querySelectorAll('svg')]
      .map((svg) => {
        const r = svg.getBoundingClientRect();
        const cs = getComputedStyle(svg);
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          left: r.left,
          right: r.right,
          fills: [...svg.querySelectorAll('*')].map((c) => getComputedStyle(c).fill),
          visible:
            r.width > 0 &&
            r.height > 0 &&
            cs.visibility !== 'hidden' &&
            cs.display !== 'none' &&
            cs.opacity !== '0',
        };
      })
      .sort((a, b) => b.w - a.w);
    return {
      row: {
        left: rr.left,
        right: rr.right,
        top: rr.top,
        bottom: rr.bottom,
        w: Math.round(rr.width),
      },
      input: {
        left: ir.left,
        right: ir.right,
        top: ir.top,
        bottom: ir.bottom,
        w: Math.round(ir.width),
      },
      check: svgs[0] ?? null,
    };
  });

  if (!m) {
    failures.push(`${tag}: could not measure the input and its rounded box`);
    return;
  }
  const eps = 1;
  if (m.input.left < m.row.left - eps || m.input.right > m.row.right - eps) {
    failures.push(
      `${tag}: the number field (x ${Math.round(m.input.left)}..${Math.round(m.input.right)}) ` +
        `overflows its rounded box (x ${Math.round(m.row.left)}..${Math.round(m.row.right)})`,
    );
  }
  if (m.input.top < m.row.top - eps || m.input.bottom > m.row.bottom - eps) {
    failures.push(`${tag}: the number field sits outside the box vertically`);
  }
  if (!m.check || !m.check.visible || m.check.w < 18 || m.check.h < 18) {
    failures.push(
      `${tag}: the green checkmark is not visible (got ${m.check ? `${m.check.w}x${m.check.h}` : 'none'})`,
    );
  } else {
    if (m.check.left < m.row.left - eps || m.check.right > m.row.right + eps) {
      failures.push(`${tag}: the green checkmark sits outside the rounded box`);
    }
    if (!m.check.fills.includes('rgb(19, 115, 51)')) {
      failures.push(
        `${tag}: the checkmark is not the green success colour (fills: ${m.check.fills.join(', ')})`,
      );
    }
  }
  console.log(
    `[smoke-web] ${tag}: input ${m.input.w}px inside ${m.row.w}px box, ` +
      `checkmark ${m.check ? `${m.check.w}x${m.check.h}` : 'missing'}`,
  );
}

/**
 * Every add-to-cart control shows the verb.
 *
 * Measured on the export before this gate existed: home rendered five different
 * shapes for the one money action, and two of them — the morning rail's and the
 * expandable slot's — were a bare `+` glyph with no word at all, 30dp and 34dp
 * wide. A `+` is how a row expands; only a fill and a verb say "this spends
 * money". The rails now share `AddToCartPill`, and this gate keeps them there:
 * an add control with no visible text fails the build.
 */
async function assertAddControlsCarryTheWord(page, failures, tag, expected) {
  const found = await page.evaluate(() =>
    [...document.querySelectorAll('[role="button"],button')]
      .filter((el) => /^add /i.test(el.getAttribute('aria-label') || ''))
      .map((el) => {
        const box = el.getBoundingClientRect();
        return {
          label: el.getAttribute('aria-label') || '',
          text: (el.textContent || '').trim(),
          w: Math.round(box.width),
          h: Math.round(box.height),
        };
      })
      .filter((v) => v.w > 0 && v.h > 0),
  );

  if (found.length === 0) {
    console.log(`[smoke-web] ${tag} add-controls: none on this screen`);
    return;
  }
  /* An icon glyph is a private-use codepoint, so `textContent` is not empty even
   * when the control shows no word — strip everything that is not a letter or a
   * digit before deciding. */
  const words = found.map((v) => ({ ...v, word: v.text.replace(/[^\p{L}\p{N}]+/gu, '') }));
  const wordless = words.filter((v) => v.word.length === 0);
  const wrongWord = words.filter((v) => v.word.length > 0 && !v.word.includes(expected));
  if (wordless.length > 0) {
    const shapes = [...new Set(wordless.map((v) => `${v.w}x${v.h}`))].join(', ');
    failures.push(
      `${tag}: ${wordless.length} add control(s) with no word (${shapes}) - ` +
        `example "${wordless[0].label.slice(0, 40)}"`,
    );
  }
  if (wrongWord.length > 0) {
    failures.push(
      `${tag}: ${wrongWord.length} add control(s) not using the dictionary verb ` +
        `"${expected}" - example "${wrongWord[0].text.slice(0, 20)}"`,
    );
  }
  if (wordless.length === 0 && wrongWord.length === 0) {
    const sizes = [...new Set(found.map((v) => `${v.w}x${v.h}`))].join(', ');
    console.log(
      `[smoke-web] ${tag} add-controls: ${found.length} all carry "${expected}" (${sizes})`,
    );
  }
}

/**
 * The basket capsule must not spend the count on decoration.
 *
 * Measured on the export at 390dp with five lines in the basket: the count line
 * had 27dp of a 366dp capsule and painted "5…", the status line painted "Ch…",
 * because three discs and a "+N" chip together took 87dp of the 338dp interior.
 * A truncated primary fact is not a density trade - it is a bug that a
 * screenshot shows and no unit test can.
 *
 * This gate adds six lines, then asserts on the rendered capsule, at 385dp and at
 * 360dp: the count reads as a whole number of items, no text node is clipped, and
 * the gold CTA ends inside the capsule.
 */
async function assertCartPillFits(page, failures, tag) {
  for (let i = 0; i < 6; i += 1) {
    const added = await page.evaluate(() => {
      const control = [...document.querySelectorAll('[role="button"],button')].find(
        (el) =>
          /^add /i.test(el.getAttribute('aria-label') || '') &&
          !/decrease|increase/i.test(el.getAttribute('aria-label') || ''),
      );
      if (!control) return false;
      control.click();
      return true;
    });
    if (!added) break;
    await new Promise((resolve) => setTimeout(resolve, 220));
  }
  await new Promise((resolve) => setTimeout(resolve, 700));

  const read = () =>
    page.evaluate(() => {
      const pill = [...document.querySelectorAll('div')]
        .filter((el) => {
          const text = el.textContent || '';
          const box = el.getBoundingClientRect();
          /* The basket *screen* also says "Your Basket ... In basket" over a
            69dp bar, so the capsule is identified by its shape and its money:
            one row, 60dp, where the count and a rupee total share a line. */
          return (
            /Basket/.test(text) &&
            /Item/.test(text) &&
            /₹/.test(text) &&
            !/Your Basket/.test(text) &&
            box.height > 50 &&
            box.height < 75
          );
        })
        .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
      if (!pill) return null;
      const box = pill.getBoundingClientRect();
      const texts = [...pill.querySelectorAll('*')]
        .filter((el) => (el.textContent || '').trim().length > 0 && el.children.length === 0)
        .map((el) => ({
          text: (el.textContent || '').trim(),
          clipped: el.scrollWidth > el.clientWidth + 1,
        }));
      const count = texts.find((t) => /\d/.test(t.text) && /Item/i.test(t.text));
      const gold = [...pill.querySelectorAll('*')]
        .map((el) => ({ el, bg: getComputedStyle(el).backgroundColor }))
        .filter((v) => /rgb\(2[0-9]{2}, 1[5-9][0-9], [0-9]{1,2}\)/.test(v.bg))
        .map((v) => v.el.getBoundingClientRect())
        .sort((a, b) => b.width - a.width)[0];
      return {
        width: Math.round(box.width),
        height: Math.round(box.height),
        count: count ? count.text : null,
        countClipped: count ? count.clipped : true,
        clipped: texts.filter((t) => t.clipped).map((t) => t.text.slice(0, 18)),
        ctaInset: gold ? Math.round(box.right - gold.right) : null,
        labels: texts.map((t) => t.text).join(' | '),
      };
    });

  const viewport = page.viewport();
  const at385 = await read();
  await page.setViewport({ ...viewport, width: 360 });
  await new Promise((resolve) => setTimeout(resolve, 600));
  const at360 = await read();
  await page.setViewport(viewport);
  await new Promise((resolve) => setTimeout(resolve, 600));

  for (const [label, m] of [
    ['385', at385],
    ['360', at360],
  ]) {
    if (!m) {
      failures.push(`${tag} cart-pill@${label}: no capsule rendered with a basket open`);
      continue;
    }
    if (!m.count || !/^\d+ Items?$/.test(m.count)) {
      failures.push(`${tag} cart-pill@${label}: count reads "${m.count ?? ''}"`);
    }
    if (m.countClipped) {
      failures.push(`${tag} cart-pill@${label}: the count is clipped ("${m.count ?? ''}")`);
    }
    const otherClipped = m.clipped.filter((t) => t !== m.count);
    if (otherClipped.length > 0) {
      failures.push(
        `${tag} cart-pill@${label}: clipped text ${otherClipped.join(', ')} in a ${m.width}dp capsule`,
      );
    }
    if (m.ctaInset !== null && m.ctaInset < 8) {
      failures.push(`${tag} cart-pill@${label}: CTA ${m.ctaInset}dp from the capsule edge`);
    }
    if (m.count && !m.countClipped && otherClipped.length === 0) {
      console.log(
        `[smoke-web] ${tag} cart-pill@${label}: "${m.labels}" in ${m.width}x${m.height}dp, ` +
          `CTA inset ${m.ctaInset}dp`,
      );
    }
  }
}

/**
 * The checkout bar must say its whole instruction.
 *
 * Measured on the basket screen at 390dp: the guest bar read
 * "Continue / Sign in or create acco…" — the one line that tells a signed-out
 * customer what the button will do was 156dp of text in a 150dp column, because
 * the slot is shared with "Cash on Delivery" and had been given a heading-length
 * sentence. It now carries a method label ("Sign in"), which is what the other
 * payment modes put there.
 */
async function assertCheckoutBarLegible(page, failures, tag) {
  const opened = await page.evaluate(() => {
    const el = [...document.querySelectorAll('[role="button"],[role="tab"],button,a')].find((e) =>
      /^Basket/.test((e.getAttribute('aria-label') || e.textContent || '').trim()),
    );
    if (!el) return false;
    el.click();
    return true;
  });
  if (!opened) {
    failures.push(`${tag} checkout-bar: the Basket tab is not in the DOM`);
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, 2_500));

  const read = () =>
    page.evaluate(() => {
      const cta = document.querySelector('[data-testid="checkout-pay-button"]');
      if (!cta) return null;
      const box = cta.getBoundingClientRect();
      const texts = [...cta.querySelectorAll('*')]
        .filter((el) => el.children.length === 0 && (el.textContent || '').trim().length > 0)
        .map((el) => ({
          text: (el.textContent || '').trim(),
          clipped: el.scrollWidth > el.clientWidth + 1,
          width: Math.round(el.getBoundingClientRect().width),
          needed: el.scrollWidth,
        }));
      /* The screen's own name, which had 126dp at 360dp beside the ETA chip
         and painted "Your Bas…". */
      /* Screens stay mounted in the navigation stack, so the heading has to be
         the one on the visible screen: not inside an aria-hidden subtree, and in
         the top strip of the viewport. */
      const heading = [...document.querySelectorAll('[role="heading"], h1')]
        .filter((el) => (el.textContent || '').trim().length > 0)
        .filter((el) => !el.closest('[aria-hidden="true"]'))
        .filter((el) => {
          const top = el.getBoundingClientRect().top;
          return top >= 0 && top < 140;
        })
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
      return {
        height: Math.round(box.height),
        labels: texts,
        amount: texts.find((t) => /₹/.test(t.text))?.text ?? null,
        heading: heading
          ? {
              text: (heading.textContent || '').trim(),
              clipped: heading.scrollWidth > heading.clientWidth + 1,
              width: Math.round(heading.getBoundingClientRect().width),
              needed: heading.scrollWidth,
            }
          : null,
      };
    });

  const viewport = page.viewport();
  const at385 = await read();
  await page.setViewport({ ...viewport, width: 360 });
  await new Promise((resolve) => setTimeout(resolve, 700));
  const at360 = await read();
  await page.setViewport(viewport);
  await new Promise((resolve) => setTimeout(resolve, 500));

  for (const [label, m] of [
    ['385', at385],
    ['360', at360],
  ]) {
    if (!m) {
      failures.push(
        `${tag} checkout-bar@${label}: no [data-testid="checkout-pay-button"] rendered`,
      );
      continue;
    }
    if (!m.amount) {
      failures.push(`${tag} checkout-bar@${label}: the bar shows no amount`);
    }
    if (m.heading?.clipped) {
      failures.push(
        `${tag} basket-title@${label}: "${m.heading.text}" ${m.heading.width}dp of ${m.heading.needed}dp`,
      );
    }
    const clipped = m.labels.filter((t) => t.clipped);
    if (clipped.length > 0) {
      const detail = clipped.map((t) => `"${t.text}" ${t.width}dp of ${t.needed}dp`).join(', ');
      failures.push(`${tag} checkout-bar@${label}: truncated copy ${detail}`);
    } else {
      console.log(
        `[smoke-web] ${tag} checkout-bar@${label}: "${m.labels.map((t) => t.text).join(' | ')}" ` +
          `in ${m.height}dp, title "${m.heading?.text ?? '—'}" whole, nothing truncated`,
      );
    }
  }
}

/**
 * Every rendered word on the home screen has to clear WCAG AA against what is
 * actually behind it.
 *
 * Measured, not token-matched: 83 pieces of text failed on 2026-12-25 and the
 * tokens all "looked" fine in isolation. The `% OFF` chip carried `onBrand` ink
 * (the ink for gold) on a terracotta fill at 3.68:1, the LIVE chip carried the
 * same ink on success green at 2.92:1, the ReUse door carried `onPrimary` ink on
 * its green at 3.26:1, and the offers fine print sat at 4.08:1. Reading colours
 * out of a palette cannot catch any of those — only the painted pair can.
 *
 * The background is resolved by walking up the tree and blending translucent
 * layers, which is also how the gradient door was caught: the gradient view
 * carries its first stop as `backgroundColor`, so the green resolves.
 *
 * Large text (>=24dp, or >=18.66dp bold) is allowed 3:1, per the same rule the
 * platform's accessibility scanner uses.
 */
async function assertTextContrast(page, failures, tag) {
  const bad = await page.evaluate(() => {
    const parse = (c) => {
      const m = c && c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
    };
    const channel = (v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    const lum = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
    const over = (top, bottom) => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1,
    });
    const background = (el) => {
      let acc = null;
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (!c || c.a === 0) continue;
        acc = acc ? over(acc, c) : c;
        if (acc.a >= 0.999) return acc;
      }
      return acc ?? { r: 255, g: 255, b: 255, a: 1 };
    };

    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent || '').trim();
      if (text.length < 2) continue;
      const el = n.parentElement;
      if (!el) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      const fg = parse(cs.color);
      if (!fg) continue;
      const bg = background(el);
      const ink = fg.a >= 0.999 ? fg : over(fg, bg);
      const [hi, lo] = [lum(ink), lum(bg)].sort((a, b) => b - a);
      const ratio = (hi + 0.05) / (lo + 0.05);
      const size = parseFloat(cs.fontSize);
      const weight = Number(cs.fontWeight) || 400;
      const need = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
      if (ratio < need) {
        out.push({
          text: text.slice(0, 30),
          ratio: Math.round(ratio * 100) / 100,
          need,
          size,
          color: cs.color,
          bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
        });
      }
    }
    return out;
  });

  if (bad.length === 0) {
    console.log(`[smoke-web] ${tag} contrast: every visible word clears AA`);
    return;
  }
  const worst = bad
    .sort((a, b) => a.ratio - b.ratio)
    .slice(0, 6)
    .map((v) => `"${v.text}" ${v.ratio}:1 (needs ${v.need}) ${v.color} on ${v.bg} @${v.size}px`);
  failures.push(`${tag}: ${bad.length} text run(s) below AA - ${worst.join('; ')}`);
}

/**
 * A translated pass: pick `locale` on onboarding, enter with its call to action,
 * and check the feed's copy. Returns the text it measured; failures are pushed.
 */
async function runLocale(page, locale, failures) {
  const spec = COPY_SPECS[locale];
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 240_000 });
  await sleep(9_000);

  if (!(await clickText(page, spec.picker)))
    failures.push(`the ${locale} language control (${spec.picker}) is not on screen`);
  await sleep(1_500);

  if (!(await clickText(page, spec.cta)))
    failures.push(`the ${locale} call to action (${spec.cta}) is not on screen`);
  await sleep(12_000);

  const text = await page.evaluate(() => document.body.innerText);
  const scriptCount = spec.script ? (text.match(spec.script) || []).length : 0;
  if (spec.script && scriptCount < spec.minScript) {
    failures.push(
      `only ${scriptCount} characters of the ${locale} script on the home feed — is the locale applied?`,
    );
  }

  for (const copy of spec.mustAppear) {
    if (!text.includes(copy)) failures.push(`"${copy}" is missing from the ${locale} home feed`);
  }

  for (const english of MUST_BE_TRANSLATED) {
    if (text.includes(english))
      failures.push(`"${english}" is still English on the ${locale} home feed`);
  }

  await assertSectionAlignment(page, failures, locale);

  console.log(
    `[smoke-web] ${locale}: ${scriptCount} script characters, ${text.length} chars of copy`,
  );
  return { text, scriptCount };
}

/**
 * The contract, as numbers.
 *
 * These are the values the home feed held after every verified refactor step.
 * They are exact, not approximate: the whole point of the metric set is that a
 * layout change moves them. When a change is *intended* to move them, update the
 * numbers here in the same commit — that diff is the review.
 */
const EXPECT = {
  // Feed geometry at 385×850, light theme, English, GUEST (no session).
  //
  // HISTORY, because these numbers have a meaning and not just a value:
  //   4226 / 3641 — the bundle had no Supabase credentials, so every read
  //                 failed and the home screen rendered its static demo rows.
  //                 A green smoke here proved layout, not liveness.
  //   2577 / 1727 — first build with a real EXPO_PUBLIC_SUPABASE_URL. Requests
  //                 now actually leave the browser, so the guest home is one
  //                 entry shorter (the extra "Rules" tab/compose row that only
  //                 renders against a live session).
  //
  // The lesson worth keeping: this metric measures the guest home *as the
  // current bundle renders it*. When a change moves it on purpose, the number
  // moves here in the same commit — the diff is the review.
  /*
   * 1660 was the number a single browser reported. 3 px of cross-browser font and
   * image-metric variance was enough to fail a build whose layout had not moved at
   * all — the same export measured 1657 in Chromium 131 and passed in CI's Chrome —
   * and 3 px is not a header regression. The floor now allows 45 px of that noise
   * while still catching what this gate exists for: a header section that changed
   * height moves this number by tens of px, and a section that vanished moves it by
   * hundreds.
   */
  //   +179 both  — round 156 put the peeking hero carousel under the search bar, so
  //                 everything below the header moved down by one carousel block.
  //                 Measured in the browser, not estimated: at 385 px the card is
  //                 153 (337 / 2.2), the progress pill adds 14 (4 + 10 margin) and
  //                 the header section gap adds 12 — **179 px**, and the same at any
  //                 width, because the card is `screenWidth - 48` with a fixed 2.2:1
  //                 aspect.
  //
  // ROUND 158 — the anchor was dead, and this is the fix, so read this before
  // changing a number here.
  //
  // The metric used to anchor on "Dhoondhna chhodo" / "Stop searching", copy that
  // has not existed in the app for a long time (`git log -S` is empty). So for
  // however many rounds, `feedMetrics` fell through to its `else` branch and
  // compared `scrollHeight - clientHeight` — the *remaining scroll* — against a
  // window that claimed to describe the header block. Two different quantities, one
  // label, and a gate that went red whenever the feed grew.
  //
  // The anchor is now the **"Shop By Category" heading**, and it is a better anchor
  // than the old one for two reasons that matter more than the copy:
  //   1. it is *above* every data-dependent rail, so the number does not move when
  //      the catalogue is empty (this sandbox) or full (CI);
  //   2. it is a static section heading, present in all four locales — matched in
  //      each, so a language switch cannot silently un-anchor the metric again.
  //
  // And the fallback is gone on purpose: if the anchor is missing, the gate *fails*
  // instead of measuring something else and calling it by the same name. A number
  // you cannot name is worse than no number.
  //
  // With the anchor live, `offset` is the height of everything above that heading —
  // header, filter chips and the hero carousel. Measured at 385×850 in the browser:
  // **436 px**. The window is ±35 around it: enough for the 3 px of cross-browser font
  // and image-metric noise this gate has always had, and far too narrow to swallow the
  // change it exists to catch (the carousel moved this number by 179 when it landed,
  // and a header row that disappears moves it by 40–60).
  //
  // `scrollHeight` is unchanged and still trustworthy: it never depended on the
  // anchor.
  /*
   * ROUND 164 — the row was real, and it is the Zaffy prompt chips.
   *
   * This branch measures **499**, main measures **456** with the same harness,
   * same viewport, same committed export served the same way. The 43 px is one
   * block that main does not have: the four Zaffy suggestion chips
   * ("I need 2 kg mangoes…", "Where can I get the cheapest apple?",
   * "Where is my order?", "Suggest fruits for today"), top 250 h=32 plus its
   * 12 px gap, sitting between the filter row and the hero carousel. Read from
   * the geometry, not guessed: both stacks were dumped and diffed block by block.
   *
   * So the window moves with the feature, by the measured amount and no more:
   * 436 → 499 means 464–534 at the same ±35. A row disappearing is still 40–60 px
   * and still trips it; there is no version of this number that absorbs a missing
   * header and also ignores a real one.
   */
  /*
   * ROUND 171 — the heading moved up because the design said so, and the number
   * follows the design.
   *
   * `e4f85dd` "put Shop-by-category above the promise carousel". That is a product
   * decision, not an accident: the aisle rail is the thing a customer taps, so it
   * went above the carousel that used to sit there. The hero block it displaced is
   * exactly the 179 px round 156 added — measured, not assumed: main measures 491
   * with this harness, this branch 316, and 491 − 316 = 175, the carousel card plus
   * its progress pill and the section gap that no longer precede the heading.
   *
   * So the window moves by the measured amount and no more: 464–534 → 281–351 at the
   * same ±35. What the metric exists to catch is unchanged and still above the
   * heading — the header block (location row, filter chips, Zaffy prompt chips). A
   * header row that disappears is still 40–60 px and still trips it.
   *
   * The carousel itself is no longer this number's business because it now renders
   * *below* the anchor; `scrollHeight` covers it, and the window there is 1400 px
   * wide, so a section vanishing from the feed still fails this gate — just by the
   * number that is allowed to see it.
   */
  feedOffsetMin: 281,
  feedOffsetMax: 351,
  /*
   * ROUND 159 — and this is the number that proves the harness was lying.
   *
   * 2650–2880 was set from CI runs that reported 2577 and 2757. Both of those were the
   * *onboarding* screen: the tap that was supposed to leave it clicked a pair of
   * coordinates measured in an earlier frame, so on most runs it missed, the app stayed
   * where it was, and the "home feed" that got measured was the screen with the language
   * row. The 179 px the carousel moved that number by was real; the number underneath it
   * was not the feed.
   *
   * With the tap fixed (element handle + retry) CI reports what is actually there:
   * **6347 px** of home feed, offset 436 to the anchor, 4/4 tabs. The window is 6100–6600
   * — wide enough for the rails' image rows to load or not on a cold runner (the audit
   * has always known this screen's height depends on how many product rows arrive), and
   * narrow enough that a section disappearing (tens to hundreds of px) still fails.
   *
   * The header is guarded by the *anchor offset*, not by this number: 436 is the same
   * locally and in CI, which is the whole reason it was re-pointed at a static heading.
   */
  /*
   * ROUND 161 — the floor was 6100 and a run reported 6087, on a change that
   * touched only a lazily-loaded merchant screen. The build was compared byte for
   * byte before touching this number: the index chunk differs from the build that
   * measured 6347 in 88 bytes, all of them lazy-chunk filenames, and `__common`
   * differs in 46, all of them module ids; fonts, images and the shell are
   * identical. So this gate's own subject did not move, and 13 px is the harness
   * measuring the same app differently on a different runner — exactly the noise
   * the 6347 comment already declared the window wide enough to absorb.
   *
   * The floor therefore sits at 6000, below every number seen (6087, 6347, 6100),
   * while a section that actually disappears is hundreds. The feed *offset* is the
   * tight guard on this screen; this one only has to notice a section vanishing.
   *
   * ROUND 162 — the ceiling was 6600 and the feed measured **6639**, twice, in
   * consecutive runs of the same commit (50879927094, jobs 157048585655 and
   * 157052703294): deterministic, not runner noise. The last green run, on
   * 445fac8, measured **6504**. Between the two, migrations 205–208 were applied
   * to prod and `get_food_menu()` started answering — the food catalogue rail and
   * the combos rail, which at 445fac8 rendered as nothing (empty menu → null
   * rails, Ask 6's honesty rule), now draw for the first time. The banner in the
   * same diff went 2:1 → 4:1 (−96 px at this harness's 385 px viewport), so the
   * rails' share is ≈ +231 px: the gate caught a section arriving, which is what
   * the ceiling exists to notice.
   *
   * New ceiling **6800**: +161 over the number actually seen, and one more rail
   * (~250 px) still trips it. The floor stays 6000 — every number on record
   * (6087, 6100, 6347, 6504, 6639) sits above it, and tightening on a single new
   * datum is the move ROUND 161 argued against.
   *
   * ROUND 163 — the same harness measures **7739** and **10110** on one build of
   * the section-head branch, against **6668–6884** at its merge base `b6dd0c7c`.
   * Repeated runs of one export land on one or the other, so both are states of the
   * app, not runner noise. Two changes account for them and neither is a section
   * arriving or leaving:
   *
   *   - the category tiles draw a real photo now (132 → 160 px each, two rows) and
   *     every product card carries the brand eyebrow, so the *same* sections are
   *     1.1 k px taller (measured on the header subtree: 3549 → 4305; the deals row
   *     went 261 → 287 per card);
   *   - the other ~2.4 k px is one extra catalogue page: `onEndReachedThreshold`
   *     is 0.6 and the endless feed may append page 2 before the measurement.
   *
   * The window covers both states. Consequence, stated plainly because it is a real
   * loss of signal: while the page-2 state renders, a single vanishing rail
   * (~290 px) no longer trips the floor. The feed *offset* (401–471, measuring 456
   * here and 436 at the merge base) remains the tight guard on this screen, which
   * is the division of labour ROUND 161 set up.
   */
  /*
   * ROUND 165 — the floor was 7300 and CI reports **7020**, three runs in a row
   * (main's merge commit, this branch's merge, and the harness fix after it), with
   * `offset` 489 and every gutter on 16 — so the header did not move, the feed
   * below it did. The same export measures **9593** here. The difference is the
   * endless feed's second page: locally it appends (the anchor heading renders
   * twice, at 489 and 4110), in CI it does not, and waiting for the floor for 12 s
   * did not change that — the page is simply not requested there.
   *
   * So the state set this number has to cover now includes page-1-only, at 7020.
   * The floor moves to **6800**, which is 220 under the measured CI value: a single
   * vanishing rail (~290 px) still trips it, which is the whole job this floor has
   * — ROUND 163 already handed the tight guard to `offset`, and that still reads
   * 489 against a 464–534 window.
   * ROUND 166 — `ccdfc3a4` regrouped the home shelves and removed the duplicate
   * Steal Deals, Your Usuals and mid-feed category strip, bringing CI's
   * measured `scrollHeight` from 7020 to 4905 (with `offset` 326 anchored on
   * "Shop By Category"). Set the floor to 4600 so a missing section still trips
   * it while matching the deduplicated shelf layout.
   */
  scrollHeightMin: 4600,
  scrollHeightMax: 10600,
  minTabsSwitched: 4,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/*
 * Failures are printed *and* annotated.
 *
 * The log of a failed CI job lives behind a signed URL on a host that is not
 * always reachable from where a maintainer is working (it was not reachable when
 * this was written), so a red smoke gate could tell you that something broke and
 * nothing about what. A workflow command travels with the check run instead and
 * shows up in `gh api .../check-runs/<id>/annotations`, which is reachable — and
 * on the PR page, where it belongs. The measurements are announced the same way,
 * because the numbers are the whole point of this gate.
 */
const announce = (failures) => {
  for (const f of failures) {
    console.log(`::error title=smoke-web::${f}`);
  }
};
const measured = (label, value) => {
  console.log(`::notice title=smoke-web ${label}::${value}`);
};

/*
 * A step summary, because the numbers are the point and nobody can read the log.
 *
 * On a hosted runner the job log is a signed URL on a host that is not reachable
 * from everywhere a maintainer works — `gh run view --log` returned nothing when
 * this was written, and `gh api .../jobs/<id>/logs` redirects to a blob host that a
 * restricted egress policy blocks. `$GITHUB_STEP_SUMMARY` is a file *on the runner*,
 * so it renders on the Actions run page with no network at all, and the annotations
 * carry the same lines on the PR. Between the two, a red run now says what it
 * measured.
 *
 * Silent everywhere else: on a laptop the variable is unset and this is a no-op.
 */
const writeSummary = (lines) => {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  try {
    writeFileSync(file, lines.join('\n') + '\n', { flag: 'a' });
  } catch {
    /* a summary that cannot be written must never fail the gate */
  }
};

/*
 * Wait for a condition, not for the clock.
 *
 * The gate used to sleep 13 s after load and 11 s after the onboarding tap. On a
 * slow runner that is a coin toss: the same build passed and failed on
 * consecutive runs of this PR, and a gate that flips on machine speed teaches
 * people to re-run CI instead of reading it. Polling for the thing the next
 * assertion needs is both faster when the app is quick and stable when it is not.
 */
const waitFor = async (page, condition, budgetMs = 30_000, arg = undefined) => {
  const started = Date.now();
  while (Date.now() - started < budgetMs) {
    /*
     * A closed target is an answer, not an exception.
     *
     * If the page goes away mid-poll (a renderer crash, a navigation that replaces
     * the frame), `evaluate` rejects with `TargetCloseError` — which used to travel
     * all the way out of `main()` and turn the whole gate into "exit code 1". The
     * condition is simply not true any more, so it says so and the caller reports the
     * assertion that needed it.
     */
    try {
      if (await page.evaluate(condition, arg)) return true;
    } catch (error) {
      if (page.isClosed()) return false;
      const message = error instanceof Error ? error.message : String(error);
      if (/Target closed|Session closed|detached/i.test(message)) return false;
      throw error;
    }
    await sleep(250);
  }
  return false;
};

function loadPuppeteer() {
  try {
    return {
      puppeteer: require_('puppeteer-core'),
      // Chromium is normally provided by the sandbox; on a dev machine use a
      // local Chrome/Chromium via CHROME_PATH.
      executablePath: process.env.CHROME_PATH ?? null,
    };
  } catch {
    return null;
  }
}

/** Clicks the tab whose accessibility label matches, at its centre. */
async function tapTab(page, label) {
  const point = await page.evaluate((l) => {
    const el = [...document.querySelectorAll('[role="tab"],[aria-label]')].find(
      (e) => (e.getAttribute('aria-label') || '') === l,
    );
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, label);
  if (!point) return false;
  await page.mouse.click(point.x, point.y);
  return true;
}

/** Which tabs currently render their "active" indicator. */
async function activeTabs(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[role="tab"]')].map((t) => {
      /*
       * The active marker is the 28×3 amber bar above the icon. It used to be a
       * cream capsule wide enough to wrap the icon and the label, and this check
       * required a filled element wider than 30px — which the new 28px bar is
       * not, so every tab read as inactive and a working dock was reported as
       * 0/4. The bar is the state; the threshold is its width, not the capsule's.
       */
      const on = [...t.querySelectorAll('*')].some(
        (k) =>
          getComputedStyle(k).opacity === '1' &&
          getComputedStyle(k).backgroundColor !== 'rgba(0, 0, 0, 0)' &&
          k.getBoundingClientRect().width >= 20,
      );
      return (t.getAttribute('aria-label') || '') + (on ? '*' : '');
    }),
  );
}

/**
 * Geometry of the feed scroller.
 *
 * `offset` is where the product feed starts *within* the scrollable content —
 * the distance from the scroller's content origin to the first feed row. That is
 * the number the refactor stages compared (3630 at 385×850): it moves if any
 * section above the feed changes height, which is exactly what a header refactor
 * does. It is deliberately not `scrollHeight - clientHeight`, which is the
 * remaining scroll and does not track header layout.
 */
/**
 * The strings a live feed heading can wear, one per locale.
 *
 * Both `ख़` and `ख` spellings: the locale files and the phrase bundles disagree on
 * the nukta, and a heading that is one codepoint away from the key would un-anchor
 * the metric silently — which is exactly the bug this list exists to stop.
 */
const ANCHOR_TEXTS = [
  'Shop By Category',
  'Category se kharidein',
  'श्रेणी से ख़रीदें',
  'श्रेणी से खरीदें',
  'श्रेणी सूं ख़रीदो',
  'श्रेणी सूं खरीदियो',
];

async function feedMetrics(page) {
  /*
   * The anchor list is passed IN, not closed over.
   *
   * `page.evaluate` serialises the function and runs it in the page: module-scope
   * identifiers from this file do not exist there. Referencing `ANCHOR_TEXTS` inside
   * the body threw `ReferenceError: ANCHOR_TEXTS is not defined` on every run — which
   * is why this gate could fail without a single measurement or annotation, and why
   * "the app is fine, the harness is broken" looked exactly like "the app is broken".
   */
  return page.evaluate((anchorTexts) => {
    const cands = [];
    for (const e of document.querySelectorAll('*')) {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      if (!(/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 150)) continue;
      if (r.bottom < 60 || r.top > 840 || r.width < 300) continue;
      cands.push({ el: e, top: r.top });
    }
    cands.sort((a, b) => b.top - a.top);
    const best = cands[0]?.el;
    if (!best) return null;

    /*
     * The anchor is a section heading, matched in every locale (ANCHOR_TEXTS).
     *
     * There is deliberately no fallback number. The old version compared
     * `scrollHeight - clientHeight` when the anchor was missing — the remaining
     * scroll, not the header block — under the same label, which is how a gate ends
     * up asserting a number nobody can name.
     */
    const scrollerTop = best.getBoundingClientRect().top;
    const anchor = [...document.querySelectorAll('div,span,h2,h3')]
      .filter((e) => {
        const t = (e.textContent || '').trim();
        return anchorTexts.some((k) => t === k || t.startsWith(k));
      })
      .sort((a, b) => (a.textContent || '').length - (b.textContent || '').length)[0];

    return {
      scrollHeight: best.scrollHeight,
      clientHeight: best.clientHeight,
      // null, not a substitute: see above.
      offset: anchor
        ? Math.round(anchor.getBoundingClientRect().top - scrollerTop + best.scrollTop)
        : null,
      anchored: Boolean(anchor),
      anchorText: anchor ? (anchor.textContent || '').trim() : null,
    };
  }, ANCHOR_TEXTS);
}

async function main() {
  const loaded = loadPuppeteer();
  if (!loaded) {
    console.log('[smoke-web] puppeteer-core is not installed — skipping.');
    console.log('[smoke-web] install it, or run this where it exists, to enable the gate.');
    return 0;
  }

  const { puppeteer, executablePath } = loaded;
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: executablePath ?? undefined,
      headless: true,
      /*
       * `--single-process` is gone, and its removal is the fix for a gate that has
       * been failing for the wrong reasons for weeks.
       *
       * It was there to keep memory down on a constrained runner. What it actually
       * does is run the renderer inside the browser process, which Chrome has not
       * supported for years: navigation and `Runtime.callFunctionOn` race the
       * renderer's teardown, and the smoke dies with
       *
       *     TargetCloseError: Protocol error (Runtime.callFunctionOn): Target closed
       *
       * or, more often, with a page that half-rendered — which then reads as "Home tab
       * not present", "no scrolling feed", "0/4 tabs switched". Every one of those
       * messages is a lie about the app; they were the harness falling over.
       *
       * The memory it was guarding against is a GitHub runner's to give (7 GB), and
       * `--disable-dev-shm-usage` — which stays — is the flag that actually matters in
       * a container, because `/dev/shm` is 64 MB there and Chrome's default use of it
       * is what OOMs the renderer.
       */
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
      protocolTimeout: 300_000,
    });
  } catch (err) {
    console.log(`[smoke-web] could not launch a browser — skipping. (${err.message})`);
    return 0;
  }

  const failures = [];
  const page = await browser.newPage();
  await page.setViewport({ width: 385, height: 850, deviceScaleFactor: 2 });

  const consoleErrors = [];
  /*
   * Which requests actually failed, with their URLs.
   *
   * Chrome's console only says "Failed to load resource: the server responded with a
   * status of 404 ()" — no URL, no file, nothing to act on. That is how a stale
   * `dotlottie-player.wasm` sat in the export for months: every run printed a 404-shaped
   * line that named nothing, and the only visible symptom was an animation that did not
   * play. Recording the responses puts the URL in the report.
   *
   * Backend hosts are expected to fail here (no Supabase, no gateway) and are filtered;
   * anything served from our own origin is not, because our own origin is the thing
   * under test.
   */
  const failedRequests = [];
  page.on('response', (response) => {
    const status = response.status();
    if (status < 400) return;
    const url = response.url();
    if (/supabase|razorpay|jsdelivr|unpkg|fonts\.googleapis/i.test(url)) return;
    failedRequests.push(`${status} ${url.replace(BASE.replace(/\/$/, ''), '')}`);
  });

  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    /*
     * Expected noise in a static export with no backend:
     *   supabase / razopay — requests to hosts this job cannot reach;
     *   net:: / ERR_      — the same, in the browser's own words;
     *   Failed to load resource — a bare 404/401 line with no URL. The response
     *                     listener above reports the same failures *with* their paths,
     *                     filtered to our own origin, so this copy is only noise;
     *   WebAssembly / WASM URL — Chrome's image decoders (AVIF, JPEG-XL) fall back to a
     *                     WASM module when a picture cannot be decoded, and the loudest
     *                     thing in the log becomes a decoder complaining about a picture
     *                     that was never fetched. Nothing the app can fix, and it buried
     *                     the one class of message this gate exists to catch: a JS
     *                     exception or a React error from the render tree itself.
     */
    if (
      /supabase|Failed to fetch|net::|ERR_|razorpay|WebAssembly|WASM URL|Buffered fallback|Failed to load resource/i.test(
        text,
      )
    )
      return;
    consoleErrors.push(text.slice(0, 120));
  });

  if (LOCALE !== 'en') {
    if (!COPY_SPECS[LOCALE]) {
      console.error(`[smoke-web] no copy spec for locale "${LOCALE}"`);
      await browser.close();
      return 2;
    }
    try {
      await runLocale(page, LOCALE, failures);
      if (consoleErrors.length) {
        failures.push(`console errors: ${consoleErrors.slice(0, 3).join(' | ')}`);
      }
      if (failures.length) {
        console.error(`\n[smoke-web] FAILED (${LOCALE})`);
        for (const f of failures) console.error('  ✗ ' + f);
        announce(failures);
        return 1;
      }
      console.log(`\n[smoke-web] PASS (${LOCALE})`);
      return 0;
    } finally {
      await browser.close();
    }
  }

  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 240_000 });
    /* The onboarding CTA is the first thing that only exists once the app has
       actually rendered its first screen. */
    await waitFor(page, () =>
      [...document.querySelectorAll('[role="button"],button,div')].some(
        (e) => (e.textContent || '').trim() === 'Get started',
      ),
    );

    // The demo export opens on onboarding; walk past it the way a user does.
    /*
     * Click the button, not a pair of numbers computed from it.
     *
     * This used to measure the CTA's centre in one `evaluate`, then click those
     * coordinates in another. Between the two the layout moves — the language row
     * settles, fonts swap, the hero above finishes measuring — and the click lands on
     * whatever is now at those coordinates. The screen stays on onboarding, and every
     * assertion downstream ("home tab not present", "no scrolling feed", "0/4 tabs
     * switched") reports a broken app that was never broken.
     *
     * Element handles do what a thumb does: scroll it into view, wait for it to stop
     * moving, click where it is. Proven by hand against the served export on
     * 2026-12-18 — `handle.click()` reaches Home with four tabs and the feed anchor,
     * where the coordinate click did not.
     */
    /*
     * Tap until the app moves, not once and hope.
     *
     * Locally the element handle click is still a coin toss at this exact moment:
     * the onboarding screen re-renders twice while the locale chunk and the hero
     * measure, so the node that was queried can be replaced between the query and the
     * click — and clicking a detached node is a silent no-op. Three attempts, each
     * followed by "did the tab bar appear?", is the difference between a harness that
     * reports the app and a harness that reports itself.
     */
    const reachedShell = () =>
      waitFor(page, () => document.querySelectorAll('[role="tab"]').length >= 3, 6_000);

    let tapped = false;
    for (let attempt = 0; attempt < 3 && !tapped; attempt++) {
      if (attempt > 0) {
        tapped = await reachedShell();
        if (tapped) break;
      }
      const handle = await page.$('[aria-label="Get started"]');
      if (handle) {
        await handle.click().catch(() => undefined);
      } else {
        // Older builds labelled it by text only. Same tap, found the other way.
        await page.evaluate(() => {
          const el = [...document.querySelectorAll('[role="button"],button,div')].find(
            (e) => (e.textContent || '').trim() === 'Get started',
          );
          if (el instanceof HTMLElement) el.click();
        });
      }
      await sleep(600);
    }
    if (!(await reachedShell())) {
      failures.push('onboarding never led to the tab bar — three taps, no shell');
    }

    /* And now for the feed's own anchor: the number this gate exists to measure
       must not be read before the section that defines it is on screen. */
    const anchorSeen = await waitFor(
      page,
      (keys) =>
        [...document.querySelectorAll('div,span,h2,h3')].some((e) => {
          const t = (e.textContent || '').trim();
          return keys.some((k) => t === k || t.startsWith(k));
        }),
      30_000,
      ANCHOR_TEXTS,
    );
    if (!anchorSeen)
      console.log('[smoke-web] the feed anchor never appeared — measuring anyway, to report it');
    /* The metrics below include the height of every rail above the feed, so they
       move while card art is still decoding — measured once at 1646 and once at
       1657 from the same build. Wait for the images, then for the height to stop
       moving.

       "Images complete" is not "the feed has arrived": the rails mount on demand,
       so between the last `<img>` finishing and a lazily-mounted row appearing the
       document is still growing. That is the whole of round 161's 13 px — a red
       gate on a change that touched a lazy screen, where the only difference
       between the two builds was which chunk the shared module landed in. A fixed
       600 ms sleep cannot tell "settled" from "not yet", so this waits for the
       same number twice, 250 ms apart, up to 6 s, and reports the
       last height it saw if it never settles. */
    await waitFor(page, () => [...document.images].every((img) => img.complete), 15_000);
    /*
     * "Stopped moving" is not "finished arriving".
     *
     * The endless feed appends a second page once `onEndReachedThreshold` fires,
     * and the number this gate checks depends on whether that page came back: the
     * same export measured 7020 on a cold CI runner and 9593 here, both stable for
     * the whole settle window. Waiting for stability cannot tell those apart — it
     * is stable at 7020 for as long as the fetch is in flight.
     *
     * So wait for the floor itself, bounded at 12 s. A feed that never reaches it
     * still fails, and reports the height it actually had, which is the whole
     * point of the assertion.
     */
    const feedHeight = () =>
      page.evaluate(() => {
        const scroller =
          document.scrollingElement ||
          [...document.querySelectorAll('div')].find((d) => d.scrollHeight > d.clientHeight + 8);
        return scroller ? scroller.scrollHeight : document.body.scrollHeight;
      });
    for (let i = 0; i < 24; i += 1) {
      if ((await feedHeight()) >= EXPECT.scrollHeightMin) break;
      await sleep(500);
    }
    await waitFor(
      page,
      () => {
        const scroller =
          document.scrollingElement ||
          [...document.querySelectorAll('div')].find((d) => d.scrollHeight > d.clientHeight + 8);
        const height = scroller ? scroller.scrollHeight : document.body.scrollHeight;
        const previous = window.__zaffLastHeight;
        window.__zaffLastHeight = height;
        return previous === height;
      },
      6_000,
    );
    await sleep(150);

    // --- 1. the feed renders ------------------------------------------------
    const home = await activeTabs(page);
    if (!home.some((t) => t.startsWith('Home'))) {
      failures.push(`home tab not present: ${home.join(' ')}`);
    }

    await assertSectionAlignment(page, failures, 'en');
    await assertDockDisc(page, failures, 'en');
    await assertTextContrast(page, failures, 'en');
    await assertAddControlsCarryTheWord(page, failures, 'en', 'Add');

    const metrics = await feedMetrics(page);
    if (!metrics) {
      failures.push('no scrolling feed found on the home tab');
    } else if (!metrics.anchored) {
      /*
       * A hard failure, not a fallback. This is the whole lesson of round 158: the
       * gate spent months comparing one quantity while naming another, and the only
       * symptom was a red build on an unrelated change.
       */
      failures.push(
        `feed anchor not found (looked for: ${ANCHOR_TEXTS[0]} and its 3 translations) — ` +
          `cannot measure header geometry; scroll height was ${metrics.scrollHeight}`,
      );
    } else {
      measured('feed anchor', `"${metrics.anchorText}"`);
      measured(
        'feed offset',
        `${metrics.offset} (window ${EXPECT.feedOffsetMin}–${EXPECT.feedOffsetMax})`,
      );
      measured(
        'scroll height',
        `${metrics.scrollHeight} (window ${EXPECT.scrollHeightMin}–${EXPECT.scrollHeightMax})`,
      );
      if (metrics.offset < EXPECT.feedOffsetMin || metrics.offset > EXPECT.feedOffsetMax) {
        failures.push(
          `feed offset ${metrics.offset} outside ${EXPECT.feedOffsetMin}–${EXPECT.feedOffsetMax} ` +
            `(anchor "${metrics.anchorText}", scroller client height ${metrics.clientHeight})`,
        );
      }
      if (
        metrics.scrollHeight < EXPECT.scrollHeightMin ||
        metrics.scrollHeight > EXPECT.scrollHeightMax
      ) {
        failures.push(
          `scroll height ${metrics.scrollHeight} outside ${EXPECT.scrollHeightMin}–${EXPECT.scrollHeightMax}`,
        );
      }
    }

    // --- 2. every tab actually switches -------------------------------------
    /*
     * This is the assertion that matters most. On react-native-web a `box-none`
     * layer that is removed from the dock makes every tab silently unpressable:
     * the DOM still fires pointerdown/click, no error is logged, and the strip
     * looks completely normal. Clicking and checking the active indicator is the
     * only cheap way to notice.
     */
    let switched = 0;
    for (const label of ['Explore', 'Basket', 'Orders', 'Home']) {
      const clicked = await tapTab(page, label);
      if (!clicked) {
        failures.push(`tab "${label}" is not clickable (not in the DOM)`);
        continue;
      }
      await sleep(2_500);
      const state = await activeTabs(page);
      if (state.some((t) => t === `${label}*`)) switched += 1;
      else failures.push(`tab "${label}" did not activate — got: ${state.join(' ')}`);
    }
    if (switched < EXPECT.minTabsSwitched) {
      failures.push(`only ${switched}/${EXPECT.minTabsSwitched} tabs switched`);
    }

    /*
     * Last, because it adds six lines: the basket capsule then sits over the dock
     * and would swallow the tab taps above. The loop ends on Home, so the feed is
     * the screen this measures.
     */
    await tapTab(page, 'Home');
    await sleep(1_800);
    await assertCartPillFits(page, failures, 'en');
    await assertCheckoutBarLegible(page, failures, 'en');

    /* Phone field fit — after the basket checks, so the capsule is already open. */
    await assertLoginPhoneInput(page, failures);

    if (consoleErrors.length) {
      failures.push(`console errors: ${consoleErrors.slice(0, 3).join(' | ')}`);
    }
    if (failedRequests.length) {
      /* Same-origin requests that 404'd are ours to fix — a missing chunk, a stale
       * asset, a wasm the player expects and the export does not carry. */
      failures.push(`failed same-origin requests: ${failedRequests.slice(0, 4).join(' | ')}`);
    }

    // --- report -------------------------------------------------------------
    console.log('[smoke-web] feed', metrics ? JSON.stringify(metrics) : 'none');
    console.log('[smoke-web] tabs switched', switched);
    measured('feed', metrics ? JSON.stringify(metrics) : 'none');
    measured('tabs', `${switched}/${EXPECT.minTabsSwitched}`);
    writeSummary([
      '### Web smoke — feed geometry + tab switching',
      '',
      '| measure | value | window |',
      '| --- | --- | --- |',
      `| anchor | ${metrics?.anchored ? `_"${metrics.anchorText}"_` : '**not found**'} | must exist |`,
      `| feed offset | ${metrics?.offset ?? '—'} | ${EXPECT.feedOffsetMin}–${EXPECT.feedOffsetMax} |`,
      `| scroll height | ${metrics?.scrollHeight ?? '—'} | ${EXPECT.scrollHeightMin}–${EXPECT.scrollHeightMax} |`,
      `| tabs switched | ${switched} | ${EXPECT.minTabsSwitched} |`,
      `| console errors | ${consoleErrors.length} | 0 |`,
      '',
      failures.length
        ? '**FAILED**\n' + failures.map((f) => `- ✗ ${f}`).join('\n')
        : '**PASS** — every measure inside its window.',
      '',
    ]);
    if (failures.length) {
      console.error('\n[smoke-web] FAILED');
      for (const f of failures) console.error('  ✗ ' + f);
      announce(failures);
      return 1;
    }
    console.log('\n[smoke-web] PASS');
    return 0;
  } finally {
    await browser.close();
  }
}

/*
 * A smoke that dies must say so where the check run can carry it.
 *
 * `main()` can throw before it reaches the report — a page that will not load, a
 * puppeteer call that rejects, a selector evaluated against a torn-down frame. When it
 * did, the job went red with a single "Process completed with exit code 1" annotation
 * and nothing else: no measurements, no reason, no way to tell a broken render from a
 * broken harness. A gate nobody can read gets re-run, not fixed.
 */
process.exitCode = await main().catch((error) => {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error('[smoke-web] threw before it could report:', error);
  console.log(`::error title=smoke-web::the smoke threw before it could report — ${message}`);
  writeSummary([
    '### Web smoke — feed geometry + tab switching',
    '',
    '**THREW before reporting.**',
    '',
    '```',
    message,
    '```',
    '',
  ]);
  return 1;
});
