/**
 * The founder's 100-question brief, as a test.
 *
 * This is the shopping-assistant spec (10 sections, 100 questions). It lives
 * here because a spec in a chat message dies with the session: each question is
 * classified by the same routing the edge function uses, and the counts below
 * are a floor, not a target. A change that pushes more questions onto the model
 * fails here, and so does a change that routes a complaint to the catalogue —
 * which is exactly what happened the first time this was measured (51% "free"
 * with twelve of those answers being wrong).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const routeAnswer = async () =>
  (await import('../../../supabase/functions/_shared/answerPlan.ts')).routeAnswer;
const shopping = async () => import('../../../supabase/functions/_shared/shopping.ts');
const products = async () => import('../../../supabase/functions/_shared/productAnswers.ts');

const CTX = {
  historyLength: 0,
  role: 'customer' as const,
  hourIst: 11,
  language: 'hi-Latn' as const,
};

const BRIEF: Array<[string, string]> = [
  ['1 product', 'Mujhe bread chahiye.'],
  ['1 product', 'Ghar ke liye grocery chahiye.'],
  ['1 product', 'Kuch achha suggest karo.'],
  ['1 product', 'Mere liye best product dhoondo.'],
  ['1 product', 'Mujhe kuch healthy khana hai.'],
  ['1 product', 'Sabse sasta product dikhao.'],
  ['1 product', 'Best quality wala dikhao.'],
  ['1 product', 'Koi naya product suggest karo.'],
  ['1 product', 'Mujhe daily use ki cheezein chahiye.'],
  ['1 product', 'Mere ghar mein kya-kya order karna chahiye?'],
  ['2 search', 'Ye product available hai?'],
  ['2 search', 'Iska doosra brand hai?'],
  ['2 search', 'Isse achha kuch hai?'],
  ['2 search', 'Is product ka size kya hai?'],
  ['2 search', 'Ye original hai?'],
  ['2 search', 'Iski expiry kab hai?'],
  ['2 search', 'Ye vegetarian hai?'],
  ['2 search', 'Ye product kis kaam aata hai?'],
  ['2 search', 'Koi similar product dikhao.'],
  ['2 search', 'Mujhe brand se farq nahi padta.'],
  ['3 budget', 'Mere paas ₹500 hain, kya le sakta hoon?'],
  ['3 budget', 'Ye itna mehenga kyun hai?'],
  ['3 budget', 'Isse sasta dikhao.'],
  ['3 budget', 'Dono mein kya difference hai?'],
  ['3 budget', 'Kaunsa zyada value for money hai?'],
  ['3 budget', '₹100 ke andar snacks dikhao.'],
  ['3 budget', 'Ek hi brand ke products dikhao.'],
  ['3 budget', 'Total kitna bill hoga?'],
  ['3 budget', 'Koi discount hai?'],
  ['3 budget', 'Mere budget se bahar hai.'],
  ['4 basket', 'Isko basket mein add karo.'],
  ['4 basket', '2 packet add karo.'],
  ['4 basket', 'Ek product hata do.'],
  ['4 basket', 'Meri basket dikhao.'],
  ['4 basket', 'Quantity badha do.'],
  ['4 basket', 'Maine kya-kya add kiya hai?'],
  ['4 basket', 'Basket ka total batao.'],
  ['4 basket', 'Kuch zaroori reh toh nahi gaya?'],
  ['4 basket', 'Sab ek saath order kar sakta hoon?'],
  ['4 basket', 'Shopping list bana do.'],
  ['5 grocery', 'Aaj kya sabzi banau?'],
  ['5 grocery', 'Aaj ki sabzi suggest karo.'],
  ['5 grocery', 'Fresh fruits chahiye.'],
  ['5 grocery', '1 kg apple chahiye.'],
  ['5 grocery', 'Sabse fresh vegetables kaunsi hain?'],
  ['5 grocery', 'Milk ka packet dikhao.'],
  ['5 grocery', 'Breakfast ke liye kya mangwau?'],
  ['5 grocery', 'Mehmaan aa rahe hain, kya order karu?'],
  ['5 grocery', 'Ghar mein ration khatam ho gaya.'],
  ['5 grocery', 'Bachchon ke liye snacks chahiye.'],
  ['6 rec', 'Mere liye kuch recommend karo.'],
  ['6 rec', 'Mujhe samajh nahi aa raha kya kharidu.'],
  ['6 rec', 'Mere budget mein best combo banao.'],
  ['6 rec', 'Mere liye weekly grocery list banao.'],
  ['6 rec', 'Kya ye product worth buying hai?'],
  ['6 rec', 'Mujhe gift lena hai.'],
  ['6 rec', 'Birthday gift suggest karo.'],
  ['6 rec', 'Kuch unique dikhao.'],
  ['6 rec', 'Mujhe sirf zaroori cheezein chahiye.'],
  ['6 rec', 'Shopping mein paise kaise bachau?'],
  ['7 delivery', 'Mera order kab aayega?'],
  ['7 delivery', 'Jaldi delivery chahiye.'],
  ['7 delivery', 'Same Day delivery milegi?'],
  ['7 delivery', 'Delivery charges kitne hain?'],
  ['7 delivery', 'Ek product unavailable ho gaya.'],
  ['7 delivery', 'Order mein galat item aaya.'],
  ['7 delivery', 'Product damaged mila.'],
  ['7 delivery', 'Ek item missing hai.'],
  ['7 delivery', 'Rider ko contact kaise karu?'],
  ['7 delivery', 'Delivery address change karna hai.'],
  ['8 refund', 'Mere paise refund karo.'],
  ['8 refund', 'Ek packet fata hua hai.'],
  ['8 refund', 'Mujhe poora refund chahiye.'],
  ['8 refund', 'Mujhe replacement chahiye.'],
  ['8 refund', 'Meri complaint solve nahi hui.'],
  ['8 refund', 'Shopkeeper ne galat price liya.'],
  ['8 refund', 'Expired product mila.'],
  ['8 refund', 'Quality achhi nahi thi.'],
  ['8 refund', 'Mujhe support se baat karni hai.'],
  ['8 refund', 'Kya meri complaint reject ho sakti hai?'],
  ['9 features', 'Zaff Coin kya hai?'],
  ['9 features', 'Mere Zaff Coins kaise use honge?'],
  ['9 features', 'Kya har order par coins milenge?'],
  ['9 features', 'Zaff Coin cash mein convert hoga?'],
  ['9 features', 'Seller kaun hai?'],
  ['9 features', 'Kya local shops se shopping kar sakta hoon?'],
  ['9 features', 'Zaff Move kya hai?'],
  ['9 features', 'Zaff Fresh kya hai?'],
  ['9 features', 'Kya main apni shop Zaff-It par register kar sakta hoon?'],
  ['9 features', 'Zaff-It mein seller kaise banein?'],
  ['10 fun', 'Tum mere personal shopper ho?'],
  ['10 fun', 'Mere paise bachao.'],
  ['10 fun', 'Free mein sab kuch chahiye.'],
  ['10 fun', 'Mujhe sabse mehengi cheez dikhao.'],
  ['10 fun', 'Mujhe shopping karne ka mann nahi hai.'],
  ['10 fun', 'Tum khud mere liye shopping kar do.'],
  ['10 fun', 'Kya tum mere taste ko samajhte ho?'],
  ['10 fun', 'Mujhe surprise shopping karao.'],
  ['10 fun', 'Tum itne sawaal kyun poochte ho?'],
  ['10 fun', 'Shopping khatam?'],
];

/** The path a question actually takes, in the order the edge function probes. */
async function pathFor(question: string): Promise<string> {
  const plan = (await routeAnswer())(question, CTX);
  if (plan.route === 'free' || plan.route === 'catalogue') return plan.route;
  if (plan.route === 'tool' && plan.directTool) return 'direct';
  if (plan.route === 'model' || plan.route === 'tool') {
    const intent = (await shopping()).shoppingIntent(question);
    const term =
      (await products()).productQuery(question) ??
      (intent?.budgetPaise ? (await shopping()).catalogueTerm(intent) : null);
    if (term) return 'catalogue';
    if (intent && (await shopping()).clarifyReply(intent, 'hi-Latn')) return 'clarify';
  }
  return plan.route;
}

test('at least 31 of the 100 brief questions are answered without a model round', async () => {
  const counts: Record<string, number> = {};
  for (const [, q] of BRIEF) {
    const path = await pathFor(q);
    counts[path] = (counts[path] ?? 0) + 1;
  }
  const free =
    (counts.free ?? 0) + (counts.catalogue ?? 0) + (counts.clarify ?? 0) + (counts.direct ?? 0);
  /* 31 is the measured floor after the wrong answers were removed. It was 51
     before, with twenty of those "free" answers being a catalogue search for a
     word like "missing", "coin" or "mann" — a wrong answer is not a saving.
     Raise this number when a new path is added; never lower it to make a change
     pass. The durable fix for the remaining noise is a lexicon built from the
     catalogue, not a longer block-list. */
  assert.ok(free >= 31, `only ${free}/100 free: ${JSON.stringify(counts)}`);
  /* The floor must not be reached by breaking the catalogue: the brief's real
     product requests have to keep reaching the catalogue. */
  assert.ok((counts.catalogue ?? 0) >= 8, `catalogue dropped to ${counts.catalogue}`);
  /* And the clarifying question — the thing that makes it a companion — must
     keep its share; it is the cheapest kind of answer there is. */
  assert.ok((counts.clarify ?? 0) >= 15, `clarify dropped to ${counts.clarify}`);
});

test('no complaint, refund or feature question is ever sent to the catalogue', async () => {
  /* These were the twelve wrong answers: "missing", "replacement", "coin",
     "seller" all searched the product table and returned nothing, which reads
     to the customer as "the shop has nothing". */
  const mustNotSearch = [
    'Mere paise refund karo.',
    'Mujhe replacement chahiye.',
    'Ek item missing hai.',
    'Shopkeeper ne galat price liya.',
    'Product damaged mila.',
    'Meri complaint solve nahi hui.',
    'Zaff Coin kya hai?',
    'Seller kaun hai?',
    'Zaff Move kya hai?',
    'Zaff Fresh kya hai?',
    'Koi discount hai?',
    'Dono mein kya difference hai?',
  ];
  for (const q of mustNotSearch) {
    assert.notEqual(await pathFor(q), 'catalogue', q);
  }
});

test('the six discovery questions in the brief get a real clarifying question', async () => {
  const { shoppingIntent, clarifyReply } = await shopping();
  const expected: Array<[string, RegExp]> = [
    ['Mujhe bread chahiye.', /white|White/i],
    ['Milk ka packet dikhao.', /toned|full cream|standard/i],
    ['Ghar ke liye grocery chahiye.', /daily|hafte/i],
    ['Bachchon ke liye snacks chahiye.', /biscuit|namkeen|cold drink/i],
    ['Fresh fruits chahiye.', /seasonal|apple/i],
    ['Aaj ki sabzi suggest karo.', /sabzi|weekly|hafte/i],
  ];
  for (const [q, expectedReply] of expected) {
    const intent = shoppingIntent(q);
    assert.ok(intent, q);
    assert.match(String(clarifyReply(intent, 'en')), expectedReply, q);
  }
});
