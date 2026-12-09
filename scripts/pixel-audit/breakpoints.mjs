import { chromium as pw } from 'playwright-core';
const browser = await pw.launch({
  executablePath: '/tmp/chromium',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--single-process'],
  headless: true,
});

// Indian market reality: 360 (Redmi 9A), 390 (iPhone), 412 (Samsung M), 320 (old small)
for (const W of [320, 360, 412]) {
  const page = await browser.newPage({ viewport: { width: W, height: 800 }, deviceScaleFactor: 1 });
  await page.goto('http://127.0.0.1:8090/', { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(1800);
  await page.getByText('Get started', { exact: false }).first().click();
  await page.waitForTimeout(2800);

  const r = await page.evaluate(() => {
    const W = window.innerWidth;
    const out = [];
    for (const el of document.querySelectorAll('*')) {
      const b = el.getBoundingClientRect();
      if (b.width < 1) continue;
      if (b.right > W + 1) {
        const t = el.children.length === 0 ? (el.textContent || '').trim() : '';
        if (t) out.push(`"${t.slice(0, 22)}" right=${b.right.toFixed(0)}>${W}`);
      }
    }
    // category grid columns
    const cats = [...document.querySelectorAll('*')].filter(
      (e) =>
        /Fresh Fruits|Dairy & Milk|Grocery & Atta/.test(e.textContent || '') &&
        e.children.length === 0,
    );
    const first = cats[0]?.getBoundingClientRect();
    const second = cats[1]?.getBoundingClientRect();
    return {
      clipped: out.slice(0, 6),
      cardW: first ? Math.round(first.width) : null,
      gap: first && second ? Math.round(second.left - first.right) : null,
    };
  });
  console.log(
    `W=${W}: clipped=${r.clipped.length ? r.clipped.join(' | ') : 'none ✔'}  firstCardLabel w=${r.cardW}`,
  );
  await page.close();
}
await browser.close();
