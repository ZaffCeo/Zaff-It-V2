import { chromium as pw } from 'playwright-core';
const browser = await pw.launch({
  executablePath: '/tmp/chromium',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--single-process'],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await page.goto('http://127.0.0.1:8090/', { waitUntil: 'networkidle', timeout: 90000 });
await page.waitForTimeout(2000);
await page.getByText('Get started', { exact: false }).first().click();
await page.waitForTimeout(3000);

const audit = async (label) => {
  const r = await page.evaluate(() => {
    const W = window.innerWidth,
      H = window.innerHeight;
    const probs = [];
    const els = [...document.querySelectorAll('*')];

    for (const el of els) {
      const b = el.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      const cs = getComputedStyle(el);
      const txt = (el.textContent || '').trim();
      const own = el.children.length === 0 ? txt : '';

      // 1. text clipped horizontally (text nodes whose parent overflows)
      if (own && (b.right > W + 1 || b.left < -1)) {
        probs.push({
          t: 'CLIP',
          s: `"${own.slice(0, 28)}" left=${b.left.toFixed(0)} right=${b.right.toFixed(0)}`,
        });
      }
      // 2. horizontal overflow on scrollable containers
      if (
        el.scrollWidth > el.clientWidth + 2 &&
        cs.overflowX !== 'visible' &&
        cs.overflowX !== 'auto' &&
        cs.overflowX !== 'scroll'
      ) {
        probs.push({
          t: 'OVERFLOW-X',
          s: `${el.tagName} scrollW=${el.scrollWidth} clientW=${el.clientWidth}`,
        });
      }
      // 3. tap targets under 44
      const clickable =
        el.getAttribute('role') === 'button' || el.tagName === 'BUTTON' || cs.cursor === 'pointer';
      if (clickable && (b.width < 44 || b.height < 44) && el.children.length === 0 && own) {
        probs.push({
          t: 'SMALL-TAP',
          s: `"${own.slice(0, 20)}" ${Math.round(b.width)}x${Math.round(b.height)}`,
        });
      }
      // 4. tiny font
      if (own && parseFloat(cs.fontSize) < 10) {
        probs.push({ t: 'TINY-FONT', s: `"${own.slice(0, 20)}" ${cs.fontSize}` });
      }
    }
    const uniq = [];
    const seen = new Set();
    for (const p of probs) {
      const k = p.t + p.s;
      if (!seen.has(k)) {
        seen.add(k);
        uniq.push(p);
      }
    }
    return { W, uniq: uniq.slice(0, 30) };
  });

  const by = {};
  r.uniq.forEach((p) => {
    (by[p.t] ||= []).push(p.s);
  });
  console.log(`\n── ${label} ─────────────────────────────`);
  if (!Object.keys(by).length) console.log('  clean');
  for (const [t, list] of Object.entries(by)) {
    console.log(`  ${t} (${list.length}):`);
    list.slice(0, 6).forEach((s) => console.log(`     ${s}`));
  }
};

await audit('HOME');
for (const t of ['Explore', 'Basket', 'Orders']) {
  await page.getByText(t, { exact: true }).last().click();
  await page.waitForTimeout(2200);
  await audit(t.toUpperCase());
}
await browser.close();
