/**
 * Which loose / unbranded SKU a product name refers to — the pure half.
 *
 * ## Why this exists
 *
 * The founder photographed the town's actual loose trade: 40 SKUs, poha to
 * sendha namak, studio-lit on `#F8F6F1` — the same pedestal colour the app draws
 * product cards on. Those pictures are the reason a canister of jeera and a
 * bamboo basket of makhana no longer fall back to an emoji. Migration
 * `100_loose_pantry_intake.sql` seeds the same catalogue into the two stores, so
 * the picture and the row were shot on the same afternoon and cannot disagree.
 *
 * ## Why it is a separate file from `looseArt.ts`
 *
 * Same split as `packArtIndex.ts` / `packArt.ts` and `freshArtIndex.ts` /
 * `freshArt.ts`: `require('../../../assets/loose/…')` is a Metro transform and
 * does not exist under plain Node, and the interesting half is the **matching
 * rule**, which is exactly the kind of thing that breaks silently — a loose rule
 * puts a bowl of besan on a packet of boondi, a strict one leaves nine rows with
 * no picture and nobody notices. So the word table lives here with no imports at
 * all, and the `node:test` suite pins it.
 *
 * ## The rule
 *
 * Every entry is a *phrase*, never a bare generic word, because this catalogue
 * shares its vocabulary with the produce shelf: `dhaniya` alone is
 * "Zaff Fresh Coriander (Dhaniya)", while `dhaniya + pudina` is the loose combo
 * pouch. Phrase-first is also why `Guar Phali` on the produce shelf does not
 * borrow the loose `Gawar Phali` photo, and why `India Gate Basmati Rozana`
 * keeps its own branded shot (`packArt` is consulted before this table).
 *
 * `SHELF_TWINS` is the negative rule, and it is the one that matters most: a
 * masala, a powder, an oil or a juice that merely *names* an ingredient is a
 * different product and must not wear the ingredient's photograph.
 */

/** Identity of the loose SKU, used to look up the bundled file. */
export interface LooseMatch {
  labelKey: string;
}

interface LooseEntry extends LooseMatch {
  /** Phrases that identify the SKU. Any one hit is a match. */
  words: readonly string[];
}

/**
 * Products that name an ingredient without being it.
 *
 * None of the 37 seeded names contains any of these words, so a name that does
 * is a different product in a different aisle — `Kali Mirch Powder` is a masala,
 * not the whole spice, and `Sabudana Khichdi Mix` is a ready mix, not pearls.
 */
const SHELF_TWINS: readonly string[] = [
  'masala',
  'powder',
  'juice',
  'shampoo',
  'candy',
  'ready mix',
  'instant mix',
];

/**
 * The 37 photographed SKUs, most specific first.
 *
 * Order is part of the rule: `moong dal dhuli` is listed before `chana dal`
 * because a name may legitimately contain both sorts of words, and the first hit
 * wins. Keys match `catalogueArt`/`looseArt.ts` one-for-one.
 */
const SKUS: readonly LooseEntry[] = [
  // ── produce, sold from the godown ─────────────────────────────────────────
  { labelKey: 'looseChilliLemon', words: ['chilli & lemon', 'chilli and lemon', 'mirch + nimbu'] },
  {
    labelKey: 'looseGingerGarlic',
    words: ['ginger & garlic', 'ginger and garlic', 'adrak + lehsun'],
  },
  {
    labelKey: 'looseCorianderMint',
    words: ['coriander & mint', 'coriander and mint', 'dhaniya + pudina', 'dhaniya & pudina'],
  },
  // `cluster beans` is the produce shelf's phrase for "Zaff Fresh Guar Phali"
  // (migration 099); the loose pouch is labelled `gawar phali`, so only that
  // spelling may reach this picture.
  { labelKey: 'looseClusterBeans', words: ['gawar phali'] },
  { labelKey: 'looseTinda', words: ['tinda', 'round gourd'] },

  // ── atta, rice and dal ────────────────────────────────────────────────────
  // Deliberately not `wheat atta`: a branded chakki atta must keep its own pack
  // shot, and `gehu atta` is how the loose sack is labelled.
  { labelKey: 'looseWheatAtta', words: ['chakki fresh wheat', 'gehu atta'] },
  { labelKey: 'looseBajraAtta', words: ['bajra atta', 'bajra flour'] },
  { labelKey: 'looseBesan', words: ['chana besan', 'gram flour'] },
  { labelKey: 'loosePoha', words: ['poha', 'flattened rice'] },
  { labelKey: 'looseMoongDhuli', words: ['moong dal dhuli', 'split yellow moong'] },
  { labelKey: 'looseMoongChilka', words: ['moong dal chilka', 'split green moong'] },
  { labelKey: 'looseMoth', words: ['sabut moth', 'moth bean'] },
  { labelKey: 'looseChanaDal', words: ['chana dal', 'split bengal gram'] },
  // `basmati` alone is India Gate's, so the loose rice is keyed on the two
  // phrases that only the loose listing carries.
  {
    labelKey: 'looseBasmati',
    words: ['aged long-grain', 'aged long grain', 'basmati rice (loose)'],
  },
  { labelKey: 'looseParmal', words: ['parmal', 'kolam'] },
  { labelKey: 'looseSugar', words: ['crystal sugar', 'cheeni'] },
  { labelKey: 'looseGud', words: ['desi gud', 'jaggery'] },
  { labelKey: 'loosePeanuts', words: ['peanuts', 'mungfali'] },
  { labelKey: 'looseTil', words: ['safed til', 'white sesame'] },
  { labelKey: 'looseSabudana', words: ['sabudana', 'tapioca'] },

  // ── whole spices ──────────────────────────────────────────────────────────
  { labelKey: 'looseJeera', words: ['jeera', 'cumin'] },
  { labelKey: 'looseSaunf', words: ['saunf', 'fennel'] },
  { labelKey: 'looseMathania', words: ['mathania', 'mathaniya'] },
  { labelKey: 'looseKasuriMethi', words: ['kasuri methi', 'nagauri'] },
  { labelKey: 'looseRai', words: ['sarso rai', 'mustard seeds', 'black rai'] },
  {
    labelKey: 'loosePepperClove',
    words: ['kali mirch & laung', 'kali mirch and laung', 'pepper & cloves'],
  },

  // ── namkeen, dry fruit and pooja ──────────────────────────────────────────
  { labelKey: 'looseMakhana', words: ['makhana', 'fox nut'] },
  { labelKey: 'looseKishmishBadam', words: ['kishmish', 'raisins & almonds'] },
  { labelKey: 'looseKaju', words: ['kaju tukda', 'broken cashew', 'cashew'] },
  { labelKey: 'looseMangodi', words: ['mangodi'] },
  { labelKey: 'loosePapad', words: ['papad'] },
  { labelKey: 'looseBhujia', words: ['bhujia', 'bikaneri'] },
  { labelKey: 'looseBoondi', words: ['boondi'] },
  { labelKey: 'loosePaneer', words: ['paneer'] },
  { labelKey: 'looseGhee', words: ['desi ghee', 'pure ghee'] },
  { labelKey: 'looseKapoor', words: ['kapoor', 'camphor'] },
  { labelKey: 'looseSendhaNamak', words: ['sendha namak', 'rock salt', 'sendha'] },
];

/**
 * The loose SKU a product name refers to, or `null`.
 *
 * Pure: same name in, same key out, no cache and no state — a card that
 * recycles cannot show one picture and then another.
 */
export function looseMatch(name: string): LooseMatch | null {
  const normalised = name.toLowerCase().replace(/\s+/g, ' ').trim();
  if (normalised.length === 0) return null;
  if (SHELF_TWINS.some((twin) => normalised.includes(twin))) return null;

  for (const entry of SKUS) {
    if (entry.words.some((word) => normalised.includes(word))) {
      return { labelKey: entry.labelKey };
    }
  }
  return null;
}

/** Every photographed SKU key, for parity tests against the seed. */
export const LOOSE_ART_KEYS: readonly string[] = SKUS.map((sku) => sku.labelKey);
