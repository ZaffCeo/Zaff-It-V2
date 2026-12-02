const rootRequire = (await import('node:module')).createRequire('/home/user/Zaff-It-V2/package.json');
const { JSDOM } = rootRequire('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost:8788/', pretendToBeVisual: true,
});
globalThis.window = dom.window; globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch (e) { Object.defineProperty(globalThis, 'navigator', { get: () => dom.window.navigator, configurable: true }); }
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 16);
globalThis.cancelAnimationFrame = clearTimeout;
dom.window.requestAnimationFrame = globalThis.requestAnimationFrame;
const warn = console.error; console.error = (...a) => { const s = String(a[0]||''); if (s.includes('not implemented')||s.includes('useLayoutEffect')) return; warn(...a); };

const { default: fs } = await import('node:fs');
fs.writeFileSync('/tmp/typingtest/bundle.js', '');
const esbuild = rootRequire('/home/user/Zaff-It-V2/node_modules/esbuild');
const esbuildStubPlugin = {
  name: 'stub-native-subdeps',
  setup(build) {
    build.onResolve({ filter: /^(react-native-safe-area-context|@shopify\/flash-list|react-native-svg)$/ }, (args) => ({
      path: '/home/user/Zaff-It-V2/apps/mobile/tests/typing-harness/stubs/' + (args.path.includes('flash-list') ? 'flashlist.tsx' : args.path.includes('svg') ? 'rnsvg.tsx' : 'safe-area.tsx'),
    }));
    const stubDir = '/home/user/Zaff-It-V2/apps/mobile/tests/typing-harness/stubs/expo-stubs.tsx';
    build.onResolve({ filter: /^(expo-font|expo-image-picker|expo-linear-gradient|expo-speech|expo-secure-store|expo-asset|react-native-reanimated|expo-image)$/ }, (args) => ({ path: args.path === 'react-native-reanimated' ? '/home/user/Zaff-It-V2/apps/mobile/tests/typing-harness/stubs/reanimated.ts' : stubDir }));
    build.onResolve({ filter: /^react-native(\/.+)?$/ }, (args) => {
      if (args.path === 'react-native') return { path: '/home/user/Zaff-It-V2/apps/mobile/tests/typing-harness/stubs/rn-shim.js' };
      const sub = args.path.slice('react-native/'.length);
      const cand = '/home/user/Zaff-It-V2/node_modules/react-native-web/dist/' + sub + '.js';
      const cand2 = '/home/user/Zaff-It-V2/node_modules/react-native-web/dist/' + sub + '/index.js';
      const fsx = rootRequire('node:fs');
      if (fsx.existsSync(cand)) return { path: cand };
      if (fsx.existsSync(cand2)) return { path: cand2 };
      return { path: '/home/user/Zaff-It-V2/apps/mobile/tests/typing-harness/stubs/rn-shim.js' };
    });
  },
};
await (async () => {
  // Generate the screen copy at runtime (asset depth differs from src/)
  const fsx2 = rootRequire('node:fs');
  const srcScreen = fsx2.readFileSync('/home/user/Zaff-It-V2/apps/mobile/src/screens/customer/CustomerHomeScreen.tsx', 'utf8');
  fsx2.mkdirSync('/home/user/Zaff-It-V2/apps/mobile/tests/typing-harness/.gen', { recursive: true });
  fsx2.writeFileSync('/home/user/Zaff-It-V2/apps/mobile/tests/typing-harness/.gen/HomeScreen.tsx', srcScreen.replace(/require\('\.\.\/\.\.\/\.\.\/assets\//g, "require('../../../assets/"));
  await esbuild.build({
entryPoints: [process.env.SOS_TEST ? 'tests/typing-harness/sos-entry.tsx' : process.env.VIP_TEST ? 'tests/typing-harness/vip-entry.tsx' : process.env.TIERS_TEST ? 'tests/typing-harness/tiers-entry.tsx' : process.env.LOGIN_TEST ? 'tests/typing-harness/login-entry.tsx' : process.env.PDP_TEST ? 'tests/typing-harness/pdp-entry.tsx' : process.env.STORE_TEST ? 'tests/typing-harness/store-entry.tsx' : process.env.CART_TEST ? 'tests/typing-harness/cart-entry.tsx' : process.env.NAV_TEST ? 'tests/typing-harness/nav-entry.tsx' : process.env.IMG_TEST ? 'tests/typing-harness/imgentry.tsx' : 'tests/typing-harness/entry.tsx'], absWorkingDir: '/home/user/Zaff-It-V2/apps/mobile',
    bundle: true, platform: 'browser', format: 'iife',
    outfile: 'tests/typing-harness/bundle.js',
    define: { 'process.env.NODE_ENV': '"production"', 'global': 'window', '__DEV__': 'false' },
        plugins: [esbuildStubPlugin],
    tsconfig: 'tsconfig.json',
    loader: { '.png': 'file', '.jpg': 'file', '.js': 'jsx', '.ttf': 'file', '.webp': 'file' },
    logLevel: 'info',
  });
})();
try {
  dom.window.matchMedia = dom.window.matchMedia || ((q) => ({ matches: false, media: q, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} }));
  globalThis.matchMedia = globalThis.matchMedia || dom.window.matchMedia;
  dom.window.ResizeObserver = dom.window.ResizeObserver || class { observe(){} unobserve(){} disconnect(){} };
  globalThis.ResizeObserver = globalThis.ResizeObserver || dom.window.ResizeObserver;
  globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe(){} unobserve(){} disconnect(){} };
  globalThis.ShadowRoot = dom.window.ShadowRoot || class ShadowRoot {};
  dom.window.ShadowRoot = dom.window.ShadowRoot || globalThis.ShadowRoot;
  globalThis.CSSStyleSheet = dom.window.CSSStyleSheet;
  globalThis.Element = dom.window.Element;
  globalThis.Node = dom.window.Node;
  globalThis.customElements = dom.window.customElements;
  dom.window._getAnimationTimestamp = () => Date.now();
  globalThis._getAnimationTimestamp = dom.window._getAnimationTimestamp;
  dom.window.onerror = (msg) => { console.log('WINDOW ONERROR:', msg); };
  await import('/home/user/Zaff-It-V2/apps/mobile/tests/typing-harness/bundle.js');
} catch (e) { console.log('IMPORT FAIL:', e && e.message); console.log(e && e.stack ? String(e.stack).slice(0, 900) : ''); }
await new Promise((r) => setTimeout(r, 2500));
if (process.env.SOS_TEST) {
  const body = document.body.textContent.replace(/\s+/g, ' ');
  console.log('SOS BODY:', body.slice(0, 400));
  const has = (re) => re.test(body);
  const checks = [
    ['sosfab', has(/SOS/)],
    ['duty', has(/RIDER DUTY STATUS/)],
    ['assignment', has(/NEW DELIVERY OFFER|ACTIVE DELIVERY/)],
    ['ordercode', has(/#MKR-1042/)],
  ];
  const failed = checks.filter(([, ok]) => !ok);
  console.log('SOS CHECKS:', checks.map(([n, ok]) => `${n}:${ok ? 'PASS' : 'FAIL'}`).join(' '));
  console.log(failed.length === 0 ? 'RESULT: SOS_OK' : 'RESULT: FAIL sos');
  process.exit(failed.length === 0 ? 0 : 2);
}
if (process.env.VIP_TEST) {
  const body = document.body.textContent.replace(/\s+/g, ' ');
  console.log('VIP BODY:', body.slice(0, 500));
  const has = (re) => re.test(body);
  const checks = [
    ['header', has(/Zaff Concierge VIP/)],
    ['privileges', has(/Your VIP Privileges/)],
    ['perks5', has(/100% Free Priority Delivery/) && has(/Wholesale Mandi Rates/) && has(/0-Minute Runner Priority/)],
    ['composer', has(/Instant Concierge/) && has(/Dispatch Runner/)],
    ['quickruns', has(/Emergency Meds/) && has(/VIP Run/) && has(/Mandi Pure/)],
    ['honest-draw', has(/VIP Lucky Draw/) && has(/COMING SOON/)],
    ['upsell', has(/Join VIP/) || has(/ACTIVE VIP/)],
  ];
  const failed = checks.filter(([, ok]) => !ok);
  console.log('VIP CHECKS:', checks.map(([n, ok]) => `${n}:${ok ? 'PASS' : 'FAIL'}`).join(' '));
  console.log(failed.length === 0 ? 'RESULT: VIP_OK' : 'RESULT: FAIL vip');
  process.exit(failed.length === 0 ? 0 : 2);
}
if (process.env.TIERS_TEST) {
  const body = document.body.textContent;
  const fails = (body.match(/:FAIL/g) ?? []).length;
  const passes = (body.match(/:PASS/g) ?? []).length;
  console.log('TIERS:', body.replace(/\s+/g, ' ').slice(0, 600));
  console.log(fails === 0 && passes >= 14 ? 'RESULT: TIERS_OK' : 'RESULT: FAIL tiers');
  process.exit(fails === 0 && passes >= 14 ? 0 : 2);
}
if (process.env.LOGIN_TEST) {
  // W34 cream login is a TWO-STEP flow: choice cards (OTP / Passkey) render
  // first, the phone input only mounts after "Continue with OTP" is tapped.
  // One-step legacy builds jump straight to the phone form.
  const clickByText = (re) => {
    const btns = [...document.querySelectorAll('div[role=button],button,[role=button]')];
    const el = btns.find((b) => re.test(b.textContent || ''));
    if (el) el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    return el;
  };
  if (document.querySelectorAll('input').length === 0) {
    console.log('CHOICE STEP: tapping "Continue with OTP"');
    clickByText(/^Continue with OTP/);
    await new Promise((r) => setTimeout(r, 900));
  }
  const allBtns = [...document.querySelectorAll('div[role=button],button,[role=button]')];
  const btn = allBtns.find((b) => /OTP bhejo|Send OTP|Send code|Get Started|Bhejo|Continue/i.test(b.textContent || ''));
  const inputs = [...document.querySelectorAll('input')];
  console.log('LOGIN INPUTS:', inputs.length, 'CTA:', btn ? btn.textContent.trim().slice(0,30) : 'none');
  const setVal2 = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  for (const ch of '9829012345') {
    const inp = inputs[0];
    if (!inp) break;
    setVal2.call(inp, inp.value + ch);
    inp.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 10));
  }
  await new Promise((r) => setTimeout(r, 400));
  if (btn) { btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }
  await new Promise((r) => setTimeout(r, 900));
  const body = document.body.textContent.replace(/\s+/g, ' ');
  console.log('AFTER SEND:', body.slice(0, 320));
  const demoMatch = body.match(/Demo (?:OTP|code): (\d{6})/);
  console.log('DEMO CODE VISIBLE:', demoMatch ? demoMatch[1] : 'NO');
  if (!demoMatch) process.exit(1);

  // Phase 2: true 6-box OTP input — digit-by-digit typing must distribute,
  // auto-advance, and auto-submit on the 6th digit -> demo session created.
  const otpInputs = [...document.querySelectorAll('input')].filter(
    (el) => el.getAttribute('maxlength') === '1' || /digit \d/.test(el.getAttribute('aria-label') || ''),
  );
  console.log('OTP BOXES:', otpInputs.length);
  if (otpInputs.length < 6) { console.log('RESULT: FAIL otp-boxes'); process.exit(1); }
  const code = demoMatch[1];
  for (let d = 0; d < 6; d++) {
    const box = otpInputs[d];
    setVal2.call(box, code[d]);
    box.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
  }
  await new Promise((r) => setTimeout(r, 1200));
  const probeUser = document.querySelector('[data-testid=probe-user]')?.textContent ?? 'none';
  const probeRole = document.querySelector('[data-testid=probe-role]')?.textContent ?? 'none';
  // dedicated selector: ErrorRetryBanner renders accessibilityRole=alert
  const alertBanner = document.querySelector('[role=alert]');
  console.log('PROBE USER:', probeUser, '| ROLE:', probeRole);
  console.log('ERROR BANNER:', alertBanner ? 'YES' : 'NO');
  const ok = probeUser.startsWith('dev-customer') && probeRole === 'customer' && !alertBanner;
  console.log(ok ? 'RESULT: LOGIN_SESSION_OK' : 'RESULT: FAIL session');
  if (!ok) process.exit(2);

  // Phase 3: positional slot preservation — backspace a MIDDLE box (2) after a
  // full fill; later digits must NOT shift left (joined-string bug).
  otpInputs[2].dispatchEvent(
    new dom.window.KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }),
  );
  await new Promise((r) => setTimeout(r, 300));
  const cleared = otpInputs[2].value === '';
  const laterIntact = otpInputs[4].value === code[4] && otpInputs[5].value === code[5];
  console.log('SLOT CLEARED:', cleared, '| LATER SLOTS INTACT:', laterIntact);
  // retype the cleared digit — slots must reconstruct the original code
  setVal2.call(otpInputs[2], code[2]);
  otpInputs[2].dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 500));
  const rejoined = otpInputs.every((el) => el.value !== '');
  console.log('SLOT PRESERVATION:', cleared && laterIntact && rejoined ? 'PASS' : 'FAIL');
  if (!(cleared && laterIntact && rejoined)) process.exit(2);

  // Phase 3.5: two-char PASTE whose first digit EQUALS the slot value must
  // still DISTRIBUTE (correction branch requires a preceding digit keydown,
  // which a paste never has). Old prefix heuristic produced 1xx456 instead.
  const pasteBox = otpInputs[1];
  const pasteTarget = pasteBox.value;
  setVal2.call(pasteBox, pasteTarget + '3');
  pasteBox.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 400));
  const distributed = otpInputs[1].value === pasteTarget && otpInputs[2].value === '3';
  console.log('PASTE DISTRIBUTES:', distributed ? 'PASS' : 'FAIL');
  if (!distributed) process.exit(2);
  // and it must NOT auto-submit the (possibly shifted) code — no error banner
  const bannerAfterPaste = document.querySelector('[role=alert]');
  console.log('AUTO-SUBMIT SUPPRESSED:', bannerAfterPaste ? 'FAIL' : 'PASS');
  if (bannerAfterPaste) process.exit(2);

  // Phase 4: screen-level back control in the PRODUCTION single-route state —
  // LoginOtp mounts alone (branch swap), so back flips hasCompletedOnboarding
  // and the navigator swaps to the splash/onboarding branch.
  // Phase 4: back control, two levels in the W34 cream flow —
  //   1) OTP step -> choice card step (in-screen back, same route)
  //   2) choice step -> navigator branch swap (splash/onboarding)
  // Legacy single-step builds went straight to the branch swap.
  const backBtn = document.querySelector('[aria-label="Back"], [aria-label="back"]');
  console.log('BACK BTN:', backBtn ? 'found' : 'missing');
  if (!backBtn) process.exit(2);
  backBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 700));
  const choiceShown = /Continue with OTP/i.test(document.body.textContent || '');
  console.log('BACK TO CHOICE STEP:', choiceShown ? 'PASS' : 'FAIL');
  if (choiceShown) {
    const backBtn2 = document.querySelector('[aria-label="Back"], [aria-label="back"]');
    if (backBtn2) backBtn2.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 900));
  }
  const splashShown = document.body.textContent.includes('SPLASH STUB');
  console.log('BACK WORKS:', choiceShown && splashShown ? 'PASS' : 'FAIL');
  process.exit(choiceShown && splashShown ? 0 : 2);
}
if (process.env.PDP_TEST) {
  const body = document.body.textContent.replace(/\s+/g, ' ');
  console.log('PDP BODY:', body.slice(0, 420));
  const has = (re) => re.test(body);
  const checks = [
    ['title', has(/India Gate Basmati Rice/)],
    ['brand-sub', has(/India Gate · 5 kg/)],
    ['assurance', has(/In Stock/) && has(/Quality Assured/)],
    ['price', has(/₹459/) && has(/₹499/)],
    ['off-badge', has(/8% OFF/)],
    ['pack-size', has(/Choose Pack Size/) && has(/Selected: 5 kg/)],
    ['local-shops', has(/Available from Local Shops/)],
    ['trust-strip', has(/Local Shop Sourced/) && has(/25-30 MIN/) && has(/Easy Returns/)],
    ['info-accordion', has(/Product Information/)],
    ['cta', has(/Add to Basket/)],
    ['back-btn', !!document.querySelector('[aria-label="Go back"]')],
    ['share-btn', !!document.querySelector('[aria-label="Share product"]')],
    ['wishlist-btn', !!document.querySelector('[aria-label="Save to wishlist"]')],
  ];
  const failed = checks.filter(([, ok]) => !ok);
  console.log('PDP CHECKS:', checks.map(([n, ok]) => `${n}:${ok ? 'PASS' : 'FAIL'}`).join(' '));
  console.log(failed.length === 0 ? 'RESULT: PDP_OK' : 'RESULT: FAIL pdp');
  process.exit(failed.length === 0 ? 0 : 2);
}

if (process.env.STORE_TEST) {
  const body = document.body.textContent.replace(/\s+/g, ' ');
  console.log('STORE BODY:', body.slice(0, 300));
  const checks = [
    ['store-name', body.includes('Sharma General Store')],
    ['back-btn', !!document.querySelector('[aria-label="Back"]')],
    ['honest-error', /Try again|Dobara Try Karein|load nahi|Could not load/i.test(body)],
    ['no-fake-stock', !/In Stock/.test(body) || /Could not load|load nahi/i.test(body)],
  ];
  const failed = checks.filter(([, ok]) => !ok);
  console.log('STORE CHECKS:', checks.map(([n, ok]) => `${n}:${ok ? 'PASS' : 'FAIL'}`).join(' '));
  console.log(failed.length === 0 ? 'RESULT: STORE_OK' : 'RESULT: FAIL store');
  process.exit(failed.length === 0 ? 0 : 2);
}

if (process.env.CART_TEST) {
  const body = document.body.textContent.replace(/\s+/g, ' ');
  console.log('CART BODY:', body.slice(0, 420));
  const checks = [
    ['item-1', body.includes('India Gate Basmati Rice')],
    ['item-2', body.includes('Amul Butter')],
    ['store-name', body.includes('Sharma General Store')],
    ['place-order-btn', /Place order/i.test(body)],
    ['summary-labels', /Subtotal|Delivery|Handling|To Pay/i.test(body)],
  ];
  const failed = checks.filter(([, ok]) => !ok);
  console.log('CART CHECKS:', checks.map(([n, ok]) => `${n}:${ok ? 'PASS' : 'FAIL'}`).join(' '));
  console.log(failed.length === 0 ? 'RESULT: CART_OK' : 'RESULT: FAIL cart');
  process.exit(failed.length === 0 ? 0 : 2);
}

if (process.env.NAV_TEST) {
  const body = document.body.textContent.replace(/\s+/g, ' ');
  console.log('NAV BODY:', body.slice(0, 360));
  const checks = [
    ['five-tabs', body.includes('Home') && body.includes('Explore') && body.includes('Orders') && body.includes('Basket') && body.includes('ZAFF')],
    ['basket-badge', body.includes('3')],
    ['celebration', body.includes('Order Placed') && body.includes('ZAF-MK-1001')],
    ['empty-mascot', /Tokri bilkul khaali hai|Your cart is empty/i.test(body)],
    ['aria-tab', !!document.querySelector('[aria-label="Home"]')],
  ];
  const failed = checks.filter(([, ok]) => !ok);
  console.log('NAV CHECKS:', checks.map(([n, ok]) => `${n}:${ok ? 'PASS' : 'FAIL'}`).join(' '));
  console.log(failed.length === 0 ? 'RESULT: NAV_OK' : 'RESULT: FAIL nav');
  process.exit(failed.length === 0 ? 0 : 2);
}

if (process.env.IMG_TEST) {
  const body = document.body.textContent;
  console.log('IMG BODY:', body.slice(0, 200));
  console.log(body.includes('EXPO IMAGE SCENE') ? 'RESULT: IMG_OK' : 'RESULT: FAIL img');
  process.exit(body.includes('EXPO IMAGE SCENE') ? 0 : 2);
}

// WAVE-16: founder's OWN search design is back on home. Default mode = home
// smoke + the original search typing regression, now against the new bar
// (aria-label "Search Zaff-It") + Parchi scan button presence.
console.log('ROOT CHILDREN:', document.getElementById('root').childNodes.length, 'HTMLLEN:', document.getElementById('root').innerHTML.length);
const bodyHome = document.body.textContent.replace(/\s+/g, ' ');
const checks = {
  // Copy proofread pass (d5b6c3f..) writes "Need it?" with a space; older
  // builds used "Need-It?". Accept both so copy edits don't fail the smoke.
  brand: /Need[- ]?It\??\s*Zaff-It/i.test(bodyHome),
  searchBar: !!document.querySelector('[aria-label="Search Zaff-It"]'),
  parchiScan: !!document.querySelector('[aria-label="Scan shopping list"]'),
  voice: !!document.querySelector('[aria-label="Voice search"]'),
  coupon: /ZAFFFIRST/i.test(bodyHome),
  askZaffy: /Ask Zaffy|Zaffy/i.test(bodyHome),
  stores: /verified partner/i.test(bodyHome),
};
console.log('HOME CHECKS:', JSON.stringify(checks));
// Real DOM typing check: type into the founder search bar input. Suggestions
// box must open and the typed text must stay committed (the original bug).
const searchInput = document.querySelector('[aria-label="Search Zaff-It"]');
let typedOk = false;
let typedValue = '';
const setVal = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
let suggestionsOpen = false;
if (searchInput) {
  searchInput.dispatchEvent(new dom.window.Event('focus', { bubbles: true }));
  const sample = 'doodh';
  for (const ch of sample) {
    setVal.call(searchInput, searchInput.value + ch);
    searchInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 15));
  }
  await new Promise((r) => setTimeout(r, 800));
  // CR fix: re-query AFTER the wait — a header remount replaces the input
  // node, and the detached node keeps stale text. Require the MOUNTED input
  // to be the same node (no remount in window), connected, and holding the
  // typed value.
  const liveInput = document.querySelector('[aria-label="Search Zaff-It"]');
  const remountFree = liveInput === searchInput;
  typedValue = liveInput ? liveInput.value : '';
  typedOk = !!liveInput && liveInput.isConnected && typedValue === sample && remountFree;
  const bodyTyped = document.body.textContent.replace(/\s+/g, ' ');
  suggestionsOpen = /Suggestions|No matching results|See all results/i.test(bodyTyped);
  console.log(
    'TYPED VALUE:', JSON.stringify(typedValue),
    '| MOUNTED NODE SAME:', remountFree,
    '| SUGGESTIONS BOX:', suggestionsOpen ? 'OPEN' : 'closed',
  );
  console.log(typedOk ? 'RESULT: TYPING_OK' : 'RESULT: FAIL typing');
} else {
  console.log('SEARCH INPUT: missing');
}
// suggestions visibility now GATES the verdict (CR fix) — logged-only was weak
const allOk = Object.values(checks).every(Boolean) && typedOk && suggestionsOpen;
console.log(allOk ? 'RESULT: HOME_SMOKE_OK' : 'RESULT: FAIL');
process.exit(allOk ? 0 : 2);
