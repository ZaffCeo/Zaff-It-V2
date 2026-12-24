/**
 * The two questions Zaffy can answer from data alone, with no model in the path.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 * "mera wallet kitna hai" and "aaj kya offer hai" are the most-asked personal
 * questions in the pilot, and both used to cost TWO model rounds: one to decide
 * which tool to call, one to phrase the row that came back. Neither round was
 * doing judgement — the tool has no arguments and the answer is a number and a
 * list. The model was being paid to look up a mapping we already have
 * (`matchLiveTopic`) and to write a sentence with nothing to decide in it.
 *
 * So the mapping and the sentence live here: plan → tool → format. A wallet
 * balance comes back in ~50ms, the number cannot be paraphrased into a different
 * number, and the free-tier quota is not spent on it.
 *
 * ── WHAT THIS FILE REFUSES TO DO ────────────────────────────────────────────
 * No model, no inference, no "helpful" additions:
 *
 *   - Every number is printed as received, floored to an integer. Never summed,
 *     never rounded up, never converted to rupees (Z-Coins are coins; the
 *     conversion, if any, is at checkout and is not ours to invent).
 *   - Expired and locked coins are never described as spendable. The tool
 *     returns them separately precisely so this cannot happen by accident.
 *   - An offer's terms come from its own row, truncated — not summarised. A
 *     discount invented here would be repeated verbatim to every customer.
 *   - A formatter that cannot understand the row returns `null`, which sends the
 *     caller back to the model path. Degrading to a model call is fine;
 *     degrading to a wrong number is not.
 *
 * Everything is pure, so `apps/mobile/__tests__/zaffy-direct-answers.test.ts`
 * can pin it with fixtures — no database, no provider, no clock.
 */
import type { FaqLanguage } from './faq.ts';
import { matchLiveTopic } from './faq.ts';
import { listIntent } from './shoppingList.ts';
import { inr } from './money.ts';

export type DirectTool =
  'get_my_wallet' | 'get_offers' | 'get_my_orders' | 'get_last_order_items' | 'get_shopping_list';

/** How much of an offer description is quoted before it is cut. */
export const OFFER_DESCRIPTION_LIMIT = 90;
/** More than this many offers is a wall of text, not an answer. */
export const OFFER_LIST_LIMIT = 3;

/**
 * Which question can be answered by which tool, or null.
 *
 * Deliberately narrow. Both branches are "read one row and print it"; anything
 * that needs a choice (which order? which shop? which pack?) stays with the
 * model, because a deterministic path that guesses is worse than a slow one.
 *
 * Anonymous sessions are excluded: there is no wallet and no customer-specific
 * offer without a user, and an anon request that reached here would be answered
 * from an empty result.
 */
/**
 * How-to and troubleshooting questions are not lookups.
 *
 * "coupon lag gaya nahi" and "promo code kaise lagaye" both match the coupon
 * topic, and the direct path used to answer them by printing the live offers
 * list — a wrong answer to a support question, and a confident one. A balance
 * or a list is only the answer when the question asks for the value; anything
 * with a "how" or a "not working" in it is asking for help, which is FAQ copy or
 * the model, not a formatter.
 */
const HOW_TO =
  /\bkaise\b|\bkaisay\b|\bhow\s+(to|do|can|should)\b|\bnahi\b|\bnot\b|\bgalat\b|\bproblem\b|\bissue\b|\berror\b|\bfail/i;

export function directPlan(question: string, role: string, accessMode: string): DirectTool | null {
  if (role !== 'customer' || accessMode !== 'user') return null;
  if (HOW_TO.test(question)) return null;
  /* Repeating a shop is its own topic: "wohi order phir se" is not a tracking
     question, and it must not depend on the topic list knowing the phrase. */
  if (repeatOrderQuestion(question)) return 'get_last_order_items';
  /* Reading the list is a lookup; adding to it is a write and stays with the
     tool loop, where the customer is asked before anything changes. */
  if (listIntent(question) === 'show') return 'get_shopping_list';
  switch (matchLiveTopic(question)) {
    case 'wallet_zcoin':
      return 'get_my_wallet';
    case 'coupon':
      return 'get_offers';
    case 'order_tracking':
      /* Only a first-person status question. "order track kaise kare" is the
       * FAQ's how-to, and "order kahan hai" without "mera" could be about a
       * friend's order — both stay on the model path. */
      return orderStatusQuestion(question) ? 'get_my_orders' : null;
    default:
      return null;
  }
}

/**
 * "mera order kahan hai" — first person plus an order word, and not a how-to.
 *
 * The possessive is the whole guard: it is what turns a general question into
 * one that has exactly one answer, the caller's own latest order.
 */
export function orderStatusQuestion(question: string): boolean {
  if (!/\b(mera|meri|mere|my)\b/i.test(question)) return false;
  if (!/\border\b|ऑर्डर/i.test(question)) return false;
  return !/\bkaise\b|\bhow\s+(do|can|to)\b|\bkahan\s+se\b/i.test(question);
}

/**
 * "wohi order phir se" — the repeat marker is the whole guard.
 *
 * Repeating a shop is the one request where guessing is expensive: a wrong
 * order means the customer pays twice. So the marker must be explicit
 * ("repeat", "phir se", "wohi", "same order", "pichhla"), and a bare "order"
 * never reaches here. The tool then reads the caller's own latest order, so the
 * answer is a fact rather than a memory of one.
 */
export function repeatOrderQuestion(question: string): boolean {
  if (!/\border\b|ऑर्डर|order/i.test(question)) return false;
  return REPEAT_MARKER.test(question);
}

const REPEAT_MARKER =
  /\brepeat\b|\bagain\b|\bre-?order\b|\bsame\s+order\b|\bphir\s*se\b|\bfir\s*se\b|\bwohi\b|\bwahi\b|\bwo\s+hi\b|\bwah[i]\s+hi\b|\bpichhl?[ae]\b|\bpichle\b|\bdobara\b|\bdubara\b|फिर\s*से|दोबारा|वही|वो\s*ही|पिछल|पिछले/i;

interface WalletRow {
  zcoin_spendable?: unknown;
  zcoin_unlocked_estimate?: unknown;
  zcoin_expired_recent?: unknown;
}

/** Positive integer or null — never NaN, never a float, never negative. */
function count(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.floor(n));
}

/** "120" → breaks nothing; Indian grouping for the rare large balance. */
function coins(n: number): string {
  return n.toLocaleString('en-IN');
}

const WALLET_COPY: Record<
  FaqLanguage,
  { has: (n: string) => string; none: string; expired: (n: string) => string }
> = {
  en: {
    has: (n) => `You have ${n} Z-Coins ready to spend.`,
    none: 'No Z-Coins are spendable right now.',
    expired: (n) => ` ${n} coins expired recently and can no longer be used.`,
  },
  hi: {
    has: (n) => `आपके पास ${n} Z-Coins खर्च करने के लिए तैयार हैं।`,
    none: 'अभी कोई Z-Coin खर्च करने लायक नहीं है।',
    expired: (n) => ` ${n} कॉइन हाल में expire हो गए और अब इस्तेमाल नहीं हो सकते।`,
  },
  mwr: {
    has: (n) => `थारे पास ${n} Z-Coins खर्च करण खातिर तैयार है।`,
    none: 'अजे कोई Z-Coin खर्च करण जोगो कोनी है।',
    expired: (n) => ` ${n} कॉइन हाल में expire हो गया अर अबे काम कोनी आवै।`,
  },
  'hi-Latn': {
    has: (n) => `Aapke paas ${n} Z-Coins kharch karne ke liye taiyaar hain.`,
    none: 'Abhi koi Z-Coin kharch karne layak nahi hai.',
    expired: (n) => ` ${n} coin haal me expire ho gaye aur ab use nahi ho sakte.`,
  },
};

/**
 * The wallet answer, or null when the row is not one we understand.
 *
 * `zcoin_spendable` is the only number the customer may be told they can spend
 * (it already applies expiry and the cap). Unlocked and expired counts exist so
 * the sentence can be honest about coins that are not usable.
 */
export function formatWalletAnswer(result: unknown, language: FaqLanguage): string | null {
  if (!result || typeof result !== 'object') return null;
  const row = result as WalletRow;
  const spendable = count(row.zcoin_spendable);
  if (spendable === null) return null;
  const expired = count(row.zcoin_expired_recent) ?? 0;
  const copy = WALLET_COPY[language] ?? WALLET_COPY.en;

  if (spendable === 0) {
    /* "Neither" is a real answer and a useful one: zero spendable with coins in
     * the ledger means something expired, and the customer needs to know why. */
    return copy.none + (expired > 0 ? copy.expired(coins(expired)) : '');
  }
  return copy.has(coins(spendable)) + (expired > 0 ? copy.expired(coins(expired)) : '');
}

interface OfferRow {
  title?: unknown;
  description?: unknown;
  ends_at?: unknown;
}

const OFFER_COPY: Record<
  FaqLanguage,
  { head: (n: number) => string; tail: string; empty: string }
> = {
  en: {
    head: () => 'Live offers right now:',
    tail: 'Terms are applied at checkout.',
    empty: 'No offers are live right now — the Coupons screen shows them the moment they start.',
  },
  hi: {
    head: () => 'अभी चालू ऑफर:',
    tail: 'छूट checkout पर लगेगी।',
    empty: 'अभी कोई ऑफर चालू नहीं है — शुरू होते ही Coupons स्क्रीन पर दिखेंगे।',
  },
  mwr: {
    head: () => 'अजे चालू ऑफर:',
    tail: 'छूट checkout पर लागैलो।',
    empty: 'अजे कोई ऑफर चालू कोनी है — शुरू होवै तो Coupons स्क्रीन पर दिखैलो।',
  },
  'hi-Latn': {
    head: () => 'Abhi chalu offers:',
    tail: 'Discount checkout par lagega.',
    empty: 'Abhi koi offer chalu nahi hai — shuru hote hi Coupons screen par dikhenge.',
  },
};

function oneLine(text: unknown): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "31 Dec" — a date the customer can act on, not an ISO string. */
function shortDate(value: unknown): string {
  const raw = oneLine(value);
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * The offers answer, or null when there is nothing we can print.
 *
 * Titles and descriptions are quoted from the row, cut at
 * `OFFER_DESCRIPTION_LIMIT`. The discount amount is never quoted, because
 * `promo_campaigns` does not hold one — the rules are applied at checkout.
 */
export function formatOffersAnswer(result: unknown, language: FaqLanguage): string | null {
  if (!result || typeof result !== 'object') return null;
  const offers = (result as { offers?: unknown }).offers;
  if (!Array.isArray(offers)) return null;
  const copy = OFFER_COPY[language] ?? OFFER_COPY.en;
  const rows = offers.slice(0, OFFER_LIST_LIMIT) as OfferRow[];

  const lines = rows
    .map((row) => {
      const title = oneLine(row.title);
      if (!title) return '';
      const description = oneLine(row.description);
      const cut =
        description.length > OFFER_DESCRIPTION_LIMIT
          ? `${description.slice(0, OFFER_DESCRIPTION_LIMIT).trimEnd()}…`
          : description;
      const ends = shortDate(row.ends_at);
      const suffix = ends ? ` (till ${ends})` : '';
      return `• ${title}${cut ? ` — ${cut}` : ''}${suffix}`;
    })
    .filter(Boolean);

  if (lines.length === 0) return copy.empty;
  return `${copy.head(lines.length)}\n${lines.join('\n')}\n${copy.tail}`;
}

/**
 * Order status, printed from the caller's own latest row.
 *
 * ── WHY ─────────────────────────────────────────────────────────────────────
 * "mera order kahan hai" is the question a customer asks while standing at the
 * door. It cost a model round to write a sentence around a status word that the
 * database already stores — and the sentence the model wrote could be wrong
 * about the stage, which is the one thing it must not be.
 *
 * ── WHAT IT WILL NOT SAY ────────────────────────────────────────────────────
 * No ETA (`orders` has no eta_minutes column — AUDIT H17), no rider name, no
 * promise about the next stage. The status bucket is printed, the order number
 * and total are printed, the timestamp is printed, and nothing else. An unknown
 * status is echoed verbatim rather than mapped to the nearest guess.
 */
type OrderRow = {
  order_number?: unknown;
  status?: unknown;
  total_paise?: unknown;
  payment_method?: unknown;
  placed_at?: unknown;
  created_at?: unknown;
  delivered_at?: unknown;
};

type OrderBucket =
  'awaiting_payment' | 'placed' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled' | 'refund';

const STATUS_BUCKET: Record<string, OrderBucket> = {
  created: 'placed',
  payment_pending: 'awaiting_payment',
  placed: 'placed',
  accepted: 'placed',
  preparing: 'preparing',
  ready_for_pickup: 'preparing',
  rider_assigned: 'on_the_way',
  picked_up: 'on_the_way',
  out_for_delivery: 'on_the_way',
  delivered: 'delivered',
  cancelled: 'cancelled',
  refund_pending: 'refund',
  refunded: 'refund',
};

const ORDER_COPY: Record<FaqLanguage, Record<OrderBucket, string>> = {
  en: {
    awaiting_payment: 'Payment is still pending, so the shop has not started it yet.',
    placed: 'The shop has your order.',
    preparing: 'It is being packed at the shop.',
    on_the_way: 'A rider has it — it is on the way to you.',
    delivered: 'It was delivered.',
    cancelled: 'This order was cancelled.',
    refund: 'A refund is in process for this order.',
  },
  hi: {
    awaiting_payment: 'पेमेंट बाकी है, इसलिए दुकान ने अभी शुरू नहीं किया।',
    placed: 'दुकान को आपका ऑर्डर मिल गया है।',
    preparing: 'दुकान पर पैक हो रहा है।',
    on_the_way: 'राइडर लेकर निकल गया है — रास्ते में है।',
    delivered: 'डिलीवर हो गया।',
    cancelled: 'यह ऑर्डर कैंसिल हो गया।',
    refund: 'इस ऑर्डर का रिफंड प्रोसेस में है।',
  },
  'hi-Latn': {
    awaiting_payment: 'Payment baaki hai, isliye dukaan ne abhi shuru nahi kiya.',
    placed: 'Dukaan ko aapka order mil gaya hai.',
    preparing: 'Dukaan par pack ho raha hai.',
    on_the_way: 'Rider le kar nikal gaya hai — raste me hai.',
    delivered: 'Deliver ho gaya.',
    cancelled: 'Ye order cancel ho gaya.',
    refund: 'Is order ka refund process me hai.',
  },
  mwr: {
    awaiting_payment: 'पेमेंट बाकी है, इण कारण दुकान अजे शुरू कोनी कियो।',
    placed: 'दुकान नै थारो ऑर्डर मिल गयो है।',
    preparing: 'दुकान पर पैक हो रह्यो है।',
    on_the_way: 'राइडर लेई निकल गयो है — रस्तै में है।',
    delivered: 'डिलीवर हो गयो।',
    cancelled: 'यो ऑर्डर कैंसिल हो गयो।',
    refund: 'इण ऑर्डर को रिफंड प्रोसेस में है।',
  },
};

const ORDER_FRAME: Record<
  FaqLanguage,
  { none: string; more: (n: number) => string; when: string }
> = {
  en: {
    none: 'You have not placed any order yet.',
    more: (n) => `You have ${n} older orders in the Orders tab.`,
    when: 'Placed',
  },
  hi: {
    none: 'आपने अभी तक कोई ऑर्डर नहीं किया।',
    more: (n) => `आपके ${n} पुराने ऑर्डर Orders टैब में हैं।`,
    when: 'ऑर्डर',
  },
  'hi-Latn': {
    none: 'Aapne abhi tak koi order nahi kiya.',
    more: (n) => `Aapke ${n} purane order Orders tab me hain.`,
    when: 'Order',
  },
  mwr: {
    none: 'थे अजे तक कोई ऑर्डर कोनी कियो।',
    more: (n) => `थारा ${n} पुराना ऑर्डर Orders टैब में है।`,
    when: 'ऑर्डर',
  },
};

/** "24 Dec, 6:40 pm" in IST — the clock the customer is standing in. */
function whenIst(value: unknown): string {
  const raw = oneLine(value);
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
  const time = d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
  return `${date}, ${time}`;
}

/**
 * The order answer, or null when the rows are not the shape we expect.
 *
 * An empty list is a real answer ("you have not placed an order yet") and is
 * returned as text: spending a model call to say that would be absurd.
 */
export function formatOrderAnswer(result: unknown, language: FaqLanguage): string | null {
  if (!Array.isArray(result)) return null;
  const copy = ORDER_COPY[language] ?? ORDER_COPY.en;
  const frame = ORDER_FRAME[language] ?? ORDER_FRAME.en;
  if (result.length === 0) return frame.none;

  const rows = result as OrderRow[];
  const latest = rows.find((r) => oneLine(r.order_number) !== '');
  if (!latest) return null;

  const status = oneLine(latest.status).toLowerCase();
  const bucket = STATUS_BUCKET[status];
  /* An unmapped status is echoed, never guessed: a wrong stage is worse than a
   * raw word, and the raw word at least matches what the Orders tab shows. */
  const statusLine = bucket ? copy[bucket] : `${status || 'status unknown'}.`;

  const number = oneLine(latest.order_number);
  const total = inr(latest.total_paise, { trimZeros: true });
  const method = oneLine(latest.payment_method).toUpperCase();
  const head = `${number} · ${total}${method ? ` · ${method}` : ''}`;
  const placed = whenIst(latest.placed_at ?? latest.created_at);
  const when = placed ? `\n${frame.when}: ${placed}` : '';

  const older = rows.filter((r) => oneLine(r.order_number) !== '').length - 1;
  const tail = older > 0 ? `\n${frame.more(older)}` : '';
  return `${head}\n${statusLine}${when}${tail}`;
}

/* -------------------------------------------------------------------------
 * "Order again" — the last order, itemised, so the customer can say yes.
 * ---------------------------------------------------------------------- */
interface RepeatItem {
  name?: unknown;
  qty?: unknown;
  unit_price_paise?: unknown;
}

interface RepeatOrder {
  order_number?: unknown;
  status?: unknown;
  total_paise?: unknown;
  placed_at?: unknown;
  items?: unknown;
}

/** More than this many items is a receipt, not a reminder. */
export const REPEAT_ITEM_LIMIT = 6;

const REPEAT_COPY: Record<
  FaqLanguage,
  {
    none: string;
    head: (number: string, total: string) => string;
    more: (n: number) => string;
    cta: string;
  }
> = {
  en: {
    none: 'You have not ordered anything yet, so there is nothing to repeat.',
    head: (number, total) => `Your last order ${number}${total ? ` · ${total}` : ''}:`,
    more: (n) => `…and ${n} more item${n === 1 ? '' : 's'}.`,
    cta: 'Say "haan" and I will put the same items in your cart.',
  },
  hi: {
    none: 'आपने अभी तक कुछ ऑर्डर नहीं किया, इसलिए दोहराने को कुछ नहीं है।',
    head: (number, total) => `आपका पिछला ऑर्डर ${number}${total ? ` · ${total}` : ''}:`,
    more: (n) => `…और ${n} चीज़ें।`,
    cta: '"हाँ" कहिए, मैं वही सामान कार्ट में डाल देता हूँ।',
  },
  'hi-Latn': {
    none: 'Aapne abhi tak kuch order nahi kiya, isliye repeat karne ko kuch nahi hai.',
    head: (number, total) => `Aapka pichhla order ${number}${total ? ` · ${total}` : ''}:`,
    more: (n) => `…aur ${n} cheezein.`,
    cta: '"Haan" boliye, main wahi saaman cart mein daal deta hoon.',
  },
  mwr: {
    none: 'थे अजे तांई कुछ ऑर्डर कोनी कियो, तो दोहरावण जैसी कुछ कोनी।',
    head: (number, total) => `थारो पिछलो ऑर्डर ${number}${total ? ` · ${total}` : ''}:`,
    more: (n) => `…अर ${n} चीज़ां।`,
    cta: '"हाँ" कहो, मैं वही सामान कार्ट में घाल दूं।',
  },
};

/**
 * The last order as a short list, or null when the row is not the shape we
 * expect (the caller then falls back to the model).
 *
 * Prices are printed per line only when the tool sent them; a line whose price
 * is missing is printed without one rather than with a zero.
 */
export function formatRepeatAnswer(result: unknown, language: FaqLanguage): string | null {
  const copy = REPEAT_COPY[language] ?? REPEAT_COPY.en;
  if (!result || typeof result !== 'object') return null;
  const order = result as RepeatOrder;
  const number = oneLine(order.order_number);
  if (!number) return copy.none;
  if (!Array.isArray(order.items)) return null;

  const items = (order.items as RepeatItem[])
    .map((i) => {
      const name = oneLine(i.name);
      const qty = count(i.qty);
      if (!name || qty === null || qty === 0) return null;
      const price = Number(i.unit_price_paise);
      const suffix =
        Number.isFinite(price) && price > 0 ? ` — ${inr(price, { trimZeros: true })}` : '';
      return `${qty} × ${name}${suffix}`;
    })
    .filter((line): line is string => line !== null);

  /* No readable item means we cannot describe the order; guessing is worse. */
  if (items.length === 0) return null;

  const total = Number(order.total_paise);
  const totalText = Number.isFinite(total) && total > 0 ? inr(total, { trimZeros: true }) : '';
  const shown = items.slice(0, REPEAT_ITEM_LIMIT);
  const hidden = items.length - shown.length;

  const lines = [copy.head(number, totalText), ...shown.map((i) => `• ${i}`)];
  if (hidden > 0) lines.push(copy.more(hidden));
  lines.push(copy.cta);
  return lines.join('\n');
}
