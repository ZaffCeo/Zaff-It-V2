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

export type DirectTool = 'get_my_wallet' | 'get_offers';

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
export function directPlan(question: string, role: string, accessMode: string): DirectTool | null {
  if (role !== 'customer' || accessMode !== 'user') return null;
  switch (matchLiveTopic(question)) {
    case 'wallet_zcoin':
      return 'get_my_wallet';
    case 'coupon':
      return 'get_offers';
    default:
      return null;
  }
}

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

const WALLET_COPY: Record<FaqLanguage, { has: (n: string) => string; none: string; expired: (n: string) => string }> = {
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

const OFFER_COPY: Record<FaqLanguage, { head: (n: number) => string; tail: string; empty: string }> = {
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
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

/** "31 Dec" — a date the customer can act on, not an ISO string. */
function shortDate(value: unknown): string {
  const raw = oneLine(value);
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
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
      const cut = description.length > OFFER_DESCRIPTION_LIMIT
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
