/**
 * Emoji fallback for the produce shelf, pinned.
 *
 * `pickProductArt` is what a product card falls back to when there is no
 * photograph — the state every one of migration 099's 33 lines is in until its
 * plate lands. It used to answer `🛒` for all of them, because the glyph table
 * only knew the eight fruits that shipped first. A cart is not a vegetable.
 *
 * These cases also pin the *negative* rule: a packaged shelf twin keeps its own
 * glyph. "Coconut Oil" must stay an oil drum and "Ginger Tea" a cup, or the app
 * starts advertising fresh produce on a bottle.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { pickProductArt } = await import('../../../packages/shared/src/tokens.ts');

test('produce names get a produce glyph, not the shopping cart', () => {
  const cases: [string, string][] = [
    ['Zaff Fresh Okra (Bhindi)', '🥒'],
    ['Zaff Fresh Bottle Gourd (Lauki)', '🥒'],
    ['Zaff Fresh Brinjal (Baingan)', '🍆'],
    ['Zaff Fresh Pumpkin (Kaddu)', '🎃'],
    ['Zaff Fresh Carrot (Gajar)', '🥕'],
    ['Zaff Fresh Cabbage (Patta Gobhi)', '🥬'],
    ['Zaff Fresh Spinach (Palak)', '🌿'],
    ['Zaff Fresh Fenugreek (Methi)', '🌿'],
    ['Zaff Fresh Green Peas (Matar)', '🫛'],
    ['Zaff Fresh Capsicum (Shimla Mirch)', '🫑'],
    ['Zaff Fresh Green Chilli (Hari Mirch)', '🌶️'],
    ['Zaff Fresh Garlic (Lehsun)', '🧄'],
    ['Zaff Fresh Coconut (Nariyal)', '🥥'],
    ['Zaff Fresh Chikoo (Sapota)', '🍈'],
    ['Zaff Fresh Pear (Nashpati)', '🍐'],
    ['Zaff Fresh Sweet Lime (Mosambi)', '🍋'],
    ['Zaff Fresh Sweet Potato (Shakarkandi)', '🍠'],
  ];
  for (const [name, glyph] of cases) {
    const art = pickProductArt(name);
    assert.equal(art, glyph, `${name} → ${art}`);
    assert.notEqual(art, '🛒', `${name} fell through to the cart`);
  }
});

test('the packaged twin keeps its own glyph', () => {
  assert.equal(pickProductArt('Coconut Oil 500ml'), '🛢️');
  assert.equal(pickProductArt('Ginger Tea 250g'), '🍵');
  assert.notEqual(pickProductArt('Capsicum Masala 100g'), '🫑', 'a masala is not a capsicum');
});

/**
 * The staples that fell through to the shopping cart.
 *
 * "Amul Butter" and "Tata Salt" both rendered 🛒 — the generic grocery glyph —
 * because `PRODUCT_ART` was written for a kirana that sells rice and milk and
 * nothing else. A cart says "this is a shop", not "this is butter".
 */
test('shelf staples get their own glyph, not the cart', () => {
  const cases: Array<[string, string]> = [
    ['Amul Butter 100 g', '🧈'],
    ['Amul Cheese Slices', '🧀'],
    ['Cadbury Dairy Milk Chocolate', '🍫'],
    ['Dabur Honey 500 g', '🍯'],
    ['Colgate Strong Teeth Toothpaste', '🪥'],
    ['Madhur Sugar 5 kg', '🍬'],
    ['Toor Dal 1 kg', '🫘'],
  ];
  for (const [name, glyph] of cases) {
    assert.equal(pickProductArt(name), glyph, `${name} should be ${glyph}`);
  }
});
