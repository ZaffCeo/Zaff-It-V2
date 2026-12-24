/**
 * The shopping list, as language rather than as UI.
 *
 * "monthly grocery list banao: 2 litre doodh, 1 bread aur 500 g chini" is a
 * request a customer makes once a week and a language model answers by guessing
 * at quantities. The quantities are the part that must not be guessed: half a
 * kilo of sugar is a different purchase from five kilos, and a list that says
 * "chini" without a number is a list the customer has to finish by hand.
 *
 * So the parsing lives here, in a pure function with tests, and the reply is a
 * transcription of what was stored. The model is not in this path; the numbers
 * are the customer's own words.
 *
 * What this deliberately refuses:
 *   - a price. A list line is a want; the catalogue owns prices, and a price
 *     copied into a list is wrong the moment a shop changes its rate.
 *   - a product guess. "doodh" stays "doodh" here; matching it to a SKU is the
 *     catalogue's job, and the product_id column is filled only when a real
 *     match exists.
 *   - an unbounded list. `LIST_LIMIT` exists because a list nobody can finish
 *     reading is not a list.
 */
import type { FaqLanguage } from './faq.ts';

export const LIST_LIMIT = 40;
/** More than this many lines in one message is a shopping trip, not a sentence. */
export const LIST_PARSE_LIMIT = 20;

export type ListIntent = 'add' | 'show' | 'clear' | 'cart';

/** Units we recognise, with the Hindi/Hinglish spellings people actually type. */
const UNITS: Record<string, string> = {
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  किलो: 'kg',
  g: 'g',
  gm: 'g',
  gram: 'g',
  grams: 'g',
  ग्राम: 'g',
  l: 'litre',
  ltr: 'litre',
  litre: 'litre',
  liter: 'litre',
  litres: 'litre',
  liters: 'litre',
  लीटर: 'litre',
  ml: 'ml',
  मिली: 'ml',
  packet: 'packet',
  pack: 'packet',
  packets: 'packet',
  पैकेट: 'packet',
  dozen: 'dozen',
  दर्जन: 'dozen',
  piece: 'piece',
  pieces: 'piece',
  pc: 'piece',
  pcs: 'piece',
  नग: 'piece',
};

const NUMBERS: Record<string, number> = {
  aadha: 0.5,
  adha: 0.5,
  आधा: 0.5,
  aadhi: 0.5,
  आधी: 0.5,
  ek: 1,
  एक: 1,
  do: 2,
  दो: 2,
  teen: 3,
  तीन: 3,
  chaar: 4,
  चार: 4,
  paanch: 5,
  पांच: 5,
  छह: 6,
  cheh: 6,
  saat: 7,
  सात: 7,
  aath: 8,
  आठ: 8,
  nau: 9,
  नौ: 9,
  das: 10,
  दस: 10,
};

/** The words that make a sentence a list command, not a product question. */
const LIST_WORD = /\blist\b|\blist\s*me\b|\bsuchi\b|\bसूची\b|लिस्ट/i;
const ADD_WORD = /\badd\b|\bdaal\b|\bdaalo\b|डाल|\bजोड़ो\b|\bjodo\b|\blagao\b|\bलगाओ\b/i;
const SHOW_WORD = /\bdikha\b|\bdikhao\b|\bbatao\b|\bshow\b|\bदिखा\b|\bबता\b|\bkya\s+hai\b/i;
const CLEAR_WORD = /\bclear\b|\bkhali\b|\bkhali\s*karo\b|\bhata\s*do\b|\bसाफ\b|\bखाली\b|\bहटा\b/i;
/* "list se cart banao" is a cart fill, not a list add: the customer is asking
 * the list to *become* a cart, and the words for it ("daal do", "banao") are the
 * same words the add and show paths already claim. So the cart word is checked
 * first and wins. */
const CART_WORD = /\bcart\b|\bbasket\b|कार्ट|बास्केट|\btrolley\b/i;

/** What the customer is asking the list to do, or null. */
export function listIntent(question: string): ListIntent | null {
  if (!LIST_WORD.test(question)) {
    /* "2 litre doodh aur 1 bread list me daal do" carries the list word, but
       "doodh aur bread daal do" without it is a cart request. Refusing the
       second is the safe side of that ambiguity. */
    return null;
  }
  if (CART_WORD.test(question)) return 'cart';
  if (CLEAR_WORD.test(question)) return 'clear';
  if (ADD_WORD.test(question)) return 'add';
  if (SHOW_WORD.test(question)) return 'show';
  /* "monthly grocery list banao" is a create, which for one default list is a
     show: the list already exists and is empty. */
  return /\bbanao\b|\bbana\b|\bbanado\b|\bबनाओ\b|\bबना\b/i.test(question) ? 'show' : null;
}

export interface ListLine {
  name: string;
  qty: number;
  unit: string | null;
}

/** "2", "2.5", "1/2", "aadha", "do" → a number, or null. */
function toNumber(raw: string): number | null {
  const text = raw.trim().toLowerCase();
  if (text === '') return null;
  const fraction = text.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (fraction) {
    const value = Number(fraction[1]) / Number(fraction[2]);
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  const numeric = Number(text);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  return NUMBERS[text] ?? null;
}

function normaliseUnit(raw: string | undefined): string | null {
  if (!raw) return null;
  return UNITS[raw.trim().toLowerCase()] ?? null;
}

/** Words that only exist to frame the request, removed before an item is read. */
const FRAME = [
  /\b(shopping|grocery|groceries|monthly|weekly)\b/gi,
  /\b(list|list\s*me|me|mein|में|मे)\b/gi,
  /\b(add|daal|daalo|daal\s*do|डालो|जोड़ो|jodo|lagao|लगाओ)\b/gi,
  /* A bare "do" is the verb in "daal do" and the number in "do dozen ande";
     the verb is already covered by "daal"/"kar do", so it is not stripped. */
  /\b(karo|kar\s*do|करो|कर\s*दो|dena)\b/gi,
  /\b(banao|bana|banado|बनाओ|बना)\b/gi,
  /\b(mujhe|mera|meri|mere|मुझे|मेरा|मेरी|मेरे|for|my)\b/gi,
  /\b(please|plz|pls|zara|जरा)\b/gi,
  /\b(aur|and|अौर|और|,|;|\+)\b/gi,
];

function stripFrame(text: string): string {
  let out = ` ${text} `;
  for (const pattern of FRAME) out = out.replace(pattern, ' ');
  /* A trailing "do"/"दो" is the verb ("daal do"); at the start it is the number
     ("do dozen ande"), so only the trailing one is removed. */
  out = out.replace(/(^|\s)(do|de|दो)\s*$/i, ' ');
  return out
    .replace(/\s+/g, ' ')
    .replace(/^[\s:\-–—]+/, '')
    .replace(/[\s:\-–—]+$/, '')
    .trim();
}

/**
 * The lines a message asks for, in the customer's own words and quantities.
 *
 * Splitting happens on commas and "aur"/"and" before framing words are removed,
 * so "1 kg atta aur 500 g chini" yields two lines rather than one.
 */
export function parseListItems(question: string): ListLine[] {
  const body = question.replace(/[?.!]+$/g, '');
  const chunks = body
    .split(/,|;|\baur\b|\band\b|और|अौर|\+/i)
    .map((c) => c.trim())
    .filter((c) => c !== '');

  const lines: ListLine[] = [];
  for (const chunk of chunks) {
    if (lines.length >= LIST_PARSE_LIMIT) break;
    const cleaned = stripFrame(chunk);
    if (cleaned === '') continue;

    /* Quantity first ("2 litre doodh") or last ("doodh 2 litre"): both are how
       people type, and both mean the same purchase. */
    let qty: number | null = null;
    let unit: string | null = null;
    let name = cleaned;

    const head = cleaned.match(
      /^(\d+(?:\.\d+)?|\d+\s*\/\s*\d+|[a-z\u0900-\u097F]+)\s+([a-z\u0900-\u097F]+)?\s*(.*)$/i,
    );
    if (head) {
      const candidate = toNumber(head[1]);
      if (candidate !== null) {
        qty = candidate;
        unit = normaliseUnit(head[2]);
        name = (unit ? head[3] : `${head[2] ?? ''} ${head[3] ?? ''}`).trim();
      }
    }

    if (qty === null) {
      const tail = cleaned.match(
        /^(.*?)\s+(\d+(?:\.\d+)?|\d+\s*\/\s*\d+|[a-z\u0900-\u097F]+)\s*([a-z\u0900-\u097F]+)?$/i,
      );
      if (tail) {
        const candidate = toNumber(tail[2]);
        if (candidate !== null) {
          qty = candidate;
          unit = normaliseUnit(tail[3]);
          name = tail[1].trim();
        }
      }
    }

    name = name.replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 80) continue;
    /* A leftover number as the whole name means the chunk was only a quantity. */
    if (/^[\d.\/]+$/.test(name)) continue;

    lines.push({ name, qty: qty ?? 1, unit });
  }
  return lines;
}

const LIST_COPY: Record<
  FaqLanguage,
  {
    empty: string;
    head: (n: number) => string;
    more: (n: number) => string;
    cta: string;
    full: string;
    cartEmpty: string;
    added: (names: string) => string;
  }
> = {
  en: {
    empty: 'Your list is empty. Say "list me 2 litre doodh daal do" and I will start it.',
    head: (n) => `Your list has ${n} item${n === 1 ? '' : 's'}:`,
    more: (n) => `…and ${n} more.`,
    cta: 'Say "list se cart banao" when you want to shop it.',
    full: `A list stops at ${LIST_LIMIT} items — remove something before adding more.`,
    cartEmpty:
      'Your list is empty, so there is nothing to put in the cart yet. Say "list me 2 litre doodh daal do" and then ask me to make the cart.',
    added: (names) => `Added: ${names}.`,
  },
  hi: {
    empty: 'आपकी लिस्ट खाली है। "लिस्ट में 2 लीटर दूध डाल दो" कहिए, मैं शुरू कर देता हूँ।',
    head: (n) => `आपकी लिस्ट में ${n} चीज़ें हैं:`,
    more: (n) => `…और ${n} और।`,
    cta: 'खरीदना हो तो कहिए "लिस्ट से कार्ट बनाओ"।',
    full: `लिस्ट ${LIST_LIMIT} चीज़ों पर रुक जाती है — पहले कुछ हटाइए।`,
    cartEmpty:
      'आपकी लिस्ट खाली है, कार्ट में डालने को कुछ नहीं है। पहले कहिए "लिस्ट में 2 लीटर दूध डाल दो", फिर कार्ट बनवाइए।',
    added: (names) => `जोड़ दिया: ${names}।`,
  },
  'hi-Latn': {
    empty:
      'Aapki list khali hai. "List me 2 litre doodh daal do" boliye, main shuru kar deta hoon.',
    head: (n) => `Aapki list me ${n} cheezein hain:`,
    more: (n) => `…aur ${n} aur.`,
    cta: 'Kharidna ho to boliye "list se cart banao".',
    full: `List ${LIST_LIMIT} cheezon par ruk jaati hai — pehle kuch hataiye.`,
    cartEmpty:
      'Aapki list khali hai, cart me daalne ko kuch nahi. Pehle kahiye "list me 2 litre doodh daal do", phir cart banwaiye.',
    added: (names) => `Jod diya: ${names}.`,
  },
  mwr: {
    empty: 'थारी लिस्ट खाली है। "लिस्ट में 2 लीटर दूध घाल दो" कहो, मैं शुरू कर दूं।',
    head: (n) => `थारी लिस्ट में ${n} चीज़ां हैं:`,
    more: (n) => `…अर ${n} और।`,
    cta: 'खरीदणो हो तो कहो "लिस्ट सूं कार्ट बणाओ"।',
    full: `लिस्ट ${LIST_LIMIT} चीज़ां पर रुक जावे — पैलां कुछ हटावो।`,
    cartEmpty:
      'थारी लिस्ट खाली है, कार्ट में घालण खातर कुछ कोनी। पैली कहो "लिस्ट में 2 लीटर दूध घाल दो", फेर कार्ट बणवाओ।',
    added: (names) => `घाल दिया: ${names}।`,
  },
};

export interface ListRow {
  name?: unknown;
  qty?: unknown;
  unit?: unknown;
  checked?: unknown;
}

function oneLine(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

/** Quantity without a trailing ".0", so "2 litre" never reads "2.0 litre". */
function qtyText(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : String(Number(qty.toFixed(2)));
}

/**
 * The list as a short reply, or null when the rows are not the shape we expect.
 *
 * Ticked items are shown last and marked, because "what is left" is the question
 * a list answers, and a ticked line is not left.
 */
export function formatListReply(rows: unknown, language: FaqLanguage): string | null {
  const copy = LIST_COPY[language] ?? LIST_COPY.en;
  if (!Array.isArray(rows)) return null;
  if (rows.length === 0) return copy.empty;

  const lines = (rows as ListRow[])
    .map((r) => {
      const name = oneLine(r.name);
      if (!name) return null;
      const qty = Number(r.qty);
      const unit = oneLine(r.unit);
      const amount =
        Number.isFinite(qty) && qty > 0 ? `${qtyText(qty)}${unit ? ` ${unit}` : ''} ` : '';
      const tick = r.checked === true ? ' ✓' : '';
      return { text: `${amount}${name}${tick}`, done: r.checked === true };
    })
    .filter((line): line is { text: string; done: boolean } => line !== null);

  if (lines.length === 0) return copy.empty;
  const ordered = [...lines.filter((l) => !l.done), ...lines.filter((l) => l.done)];
  const shown = ordered.slice(0, 10);
  const hidden = ordered.length - shown.length;

  const out = [copy.head(lines.length), ...shown.map((l) => `• ${l.text}`)];
  if (hidden > 0) out.push(copy.more(hidden));
  out.push(copy.cta);
  return out.join('\n');
}

/** The line the customer sees when they ask for a cart from an empty list. */
export function emptyListReply(language: FaqLanguage): string {
  return (LIST_COPY[language] ?? LIST_COPY.en).cartEmpty;
}

/** The line the customer sees when the list is already at `LIST_LIMIT`. */
export function listFullReply(language: FaqLanguage): string {
  return (LIST_COPY[language] ?? LIST_COPY.en).full;
}

/** One line for the list, in the customer's own words and quantity. */
export function lineText(line: { name: string; qty: number; unit?: string | null }): string {
  return `${qtyText(line.qty)}${line.unit ? ` ${line.unit}` : ''} ${line.name}`;
}

/**
 * "Added 2 litre doodh, 1 bread" followed by the list as it now stands.
 *
 * The confirmation names exactly what was written — never more, never a
 * paraphrase — and then shows the list so the customer can see the result
 * without asking a second question. Returns null when there is nothing to
 * confirm or the rows cannot be read, which sends the caller back to the model.
 */
export function formatListAdded(
  added: Array<{ name: string; qty: number; unit?: string | null }>,
  rows: unknown,
  language: FaqLanguage,
): string | null {
  if (added.length === 0) return null;
  const copy = LIST_COPY[language] ?? LIST_COPY.en;
  const rest = formatListReply(rows, language);
  if (!rest) return null;
  return `${copy.added(added.map(lineText).join(', '))}\n\n${rest}`;
}
