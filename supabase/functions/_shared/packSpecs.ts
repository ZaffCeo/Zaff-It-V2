/**
 * What a back-of-pack photograph is allowed to become.
 *
 * ## The rule this file exists to enforce
 *
 * A model reading a photograph will happily invent. Ask it for "shelf life" and a
 * blurred pack comes back as "Best before 6 months from packaging" — plausible,
 * specific, and not on the pack. On a food product page that is not a cosmetic
 * error: it is a statement about what someone is about to eat.
 *
 * So the model's job here is narrow — transcribe what is legible — and this file's
 * job is to throw away everything else:
 *
 *   - a field the model did not clearly read must be `null`, never a default. There
 *     are deliberately **no category defaults** in this module (the playbook this
 *     came from suggested filling "dairy → 48 hours" when the photo was blank; that
 *     is a guess wearing a table's clothes, and it lands on 900 SKUs at once);
 *   - an FSSAI number is 14 digits or it is not a licence. A model that writes
 *     "FSSAI certified" into that column has produced something a customer will
 *     read as a licence — so anything not matching `^\d{14}$` is dropped;
 *   - a shelf life with no number in it ("good for a while", "see pack") is dropped:
 *     the row would render as a fact and inform nobody;
 *   - placeholders a model uses when it means "nothing" (`N/A`, `unknown`, `-`,
 *     `not visible`, `none`) are dropped, not printed;
 *   - nutrition is stored *as printed* — basis plus rows — because packs differ
 *     (per 100 g, per 30 g serving, per piece) and converting between them invents
 *     arithmetic the pack never did.
 *
 * Everything dropped is reported back in `refused`, so the seller screen can say
 * "the photo was too blurred for shelf life" instead of silently showing nothing.
 * Nothing here can invent a value; the worst it can do is drop one.
 */

/** The columns a back-of-pack photo may fill. Nothing else is written. */
export type PackSpecs = {
  country_of_origin: string | null;
  shelf_life_text: string | null;
  storage_text: string | null;
  packaging_type: string | null;
  fssai_license: string | null;
  allergens: string | null;
  is_veg: boolean | null;
  nutrition: NutritionTable | null;
};

export type NutritionRow = { label: string; value: string };

/** The printed table, as printed: a basis line and its rows. */
export type NutritionTable = { basis: string; rows: NutritionRow[] };

export type ParsedPackSpecs = {
  ok: boolean;
  specs: PackSpecs;
  /** Field → why it was dropped. Empty means every field read was usable. */
  refused: Array<{ field: string; reason: string }>;
};

/** A model that says any of these means "I could not read it". */
const PLACEHOLDERS = [
  'n/a',
  'na',
  'none',
  'unknown',
  'not visible',
  'not readable',
  'not stated',
  'see pack',
  'illegible',
  '-',
  '--',
  '—',
  'null',
];

const MAX_TEXT = 120;
const MAX_NUTRITION_ROWS = 12;

function cleanText(
  value: unknown,
  field: string,
  refused: ParsedPackSpecs['refused'],
): string | null {
  if (typeof value !== 'string') {
    if (value !== null && value !== undefined) {
      refused.push({ field, reason: 'not text' });
    }
    return null;
  }
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text) return null;
  if (PLACEHOLDERS.includes(text.toLowerCase())) {
    refused.push({ field, reason: 'placeholder, not a reading' });
    return null;
  }
  if (text.length > MAX_TEXT) {
    refused.push({ field, reason: `longer than ${MAX_TEXT} characters` });
    return null;
  }
  return text;
}

/**
 * An Indian food licence is 14 digits, printed on the pack as `FSSAI Lic. No.` under
 * the veg/non-veg mark. Anything else — a name, a sentence, a 6-digit number — is a
 * model guessing at a regulatory claim, so it does not reach the database.
 */
export function normaliseFssai(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/[^0-9]/g, '');
  return /^\d{14}$/.test(digits) ? digits : null;
}

/** A shelf life has to say how long. "Long" is not a shelf life. */
function hasNumber(text: string): boolean {
  return /[0-9]/.test(text);
}

function parseNutrition(
  value: unknown,
  refused: ParsedPackSpecs['refused'],
): NutritionTable | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    refused.push({ field: 'nutrition', reason: 'not an object' });
    return null;
  }
  const raw = value as Record<string, unknown>;
  const basis = cleanText(raw.basis, 'nutrition.basis', refused);
  const rowsIn = Array.isArray(raw.rows) ? raw.rows : [];
  if (rowsIn.length === 0) {
    refused.push({ field: 'nutrition', reason: 'no rows' });
    return null;
  }
  const rows: NutritionRow[] = [];
  for (const candidate of rowsIn.slice(0, MAX_NUTRITION_ROWS + 1)) {
    if (typeof candidate !== 'object' || candidate === null) continue;
    const item = candidate as Record<string, unknown>;
    const label = typeof item.label === 'string' ? item.label.trim().replace(/\s+/g, ' ') : '';
    const text = typeof item.value === 'string' ? item.value.trim().replace(/\s+/g, ' ') : '';
    if (!label || !text) continue;
    if (label.length > 40 || text.length > 40) continue;
    /* A negative amount of fat is not a reading; it is an error being formatted. */
    if (/^-\d/.test(text)) continue;
    rows.push({ label, value: text });
  }
  if (rows.length === 0) {
    refused.push({ field: 'nutrition', reason: 'no usable rows' });
    return null;
  }
  if (rows.length > MAX_NUTRITION_ROWS) {
    /* A real back-of-pack table is a dozen rows. Forty means the model started
     * reading something else (an ingredients list, a recipe) — keep the head. */
    refused.push({ field: 'nutrition', reason: `kept first ${MAX_NUTRITION_ROWS} rows` });
    rows.length = MAX_NUTRITION_ROWS;
  }
  return { basis: basis ?? 'as printed', rows };
}

/**
 * Turn whatever the model returned into rows a product page may print.
 *
 * Accepts the parsed object or the raw JSON string. Never throws: a response that is
 * not JSON is `ok: false` with every field null, which the caller reports as "the
 * photo could not be read" rather than as a server error.
 */
export function parsePackSpecs(raw: unknown): ParsedPackSpecs {
  const refused: ParsedPackSpecs['refused'] = [];
  let input: Record<string, unknown> = {};

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      input =
        typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {
        ok: false,
        specs: emptySpecs(),
        refused: [{ field: '*', reason: 'the reply was not readable' }],
      };
    }
  } else if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    input = raw as Record<string, unknown>;
  } else {
    return {
      ok: false,
      specs: emptySpecs(),
      refused: [{ field: '*', reason: 'the reply was not an object' }],
    };
  }

  const shelfLifeText = cleanText(input.shelfLifeText, 'shelfLifeText', refused);
  const shelfLife =
    shelfLifeText && hasNumber(shelfLifeText)
      ? shelfLifeText
      : (() => {
          if (shelfLifeText) {
            refused.push({ field: 'shelfLifeText', reason: 'no duration in it' });
          }
          return null;
        })();

  const fssaiRaw = typeof input.fssaiLicense === 'string' ? input.fssaiLicense.trim() : null;
  const fssai = normaliseFssai(fssaiRaw);
  if (fssaiRaw && !fssai) {
    refused.push({ field: 'fssaiLicense', reason: 'not a 14-digit licence number' });
  }

  const isVeg = typeof input.isVeg === 'boolean' ? input.isVeg : null;
  if (input.isVeg !== undefined && input.isVeg !== null && typeof input.isVeg !== 'boolean') {
    refused.push({ field: 'isVeg', reason: 'not true/false' });
  }

  const specs: PackSpecs = {
    country_of_origin: cleanText(input.countryOfOrigin, 'countryOfOrigin', refused),
    shelf_life_text: shelfLife,
    storage_text: cleanText(input.storageText, 'storageText', refused),
    packaging_type: cleanText(input.packagingType, 'packagingType', refused),
    fssai_license: fssai,
    allergens: cleanText(input.allergens, 'allergens', refused),
    is_veg: isVeg,
    nutrition: parseNutrition(input.nutritionPer100g ?? input.nutrition, refused),
  };

  const read = Object.values(specs).some((value) => value !== null);
  return { ok: read, specs, refused };
}

export function emptySpecs(): PackSpecs {
  return {
    country_of_origin: null,
    shelf_life_text: null,
    storage_text: null,
    packaging_type: null,
    fssai_license: null,
    allergens: null,
    is_veg: null,
    nutrition: null,
  };
}

/**
 * The prompt. Kept here, next to the validator, so the instruction and the rule that
 * enforces it are read together — the model is told exactly what the validator will
 * accept.
 */
export const PACK_SPECS_PROMPT = `You are reading the back of an Indian retail product pack for Zaff-It, a grocery app in Makrana, Rajasthan.

Transcribe only what is clearly legible in the photograph. This is a legal and safety matter:
- If a field is blurred, cut off, or not present, return null for it. Never substitute a value
  you assume from the product type.
- Do not convert units, do not average, do not compute per-100g from a per-serving table.
- Copy the nutrition table exactly as printed, including its basis line (for example
  "per 100 g" or "per 30 g serving"). Keep each row's wording as printed.
- fssaiLicense must be the 14-digit number printed as FSSAI Lic. No. If you cannot read 14
  digits, return null. Never write a name or a phrase there.
- shelfLifeText must include the duration as printed ("Best before 6 months from packaging").
  If the pack states no duration, return null.
- Return ONLY JSON with these keys: countryOfOrigin, shelfLifeText, storageText, packagingType,
  fssaiLicense, allergens, isVeg, nutritionPer100g { basis, rows: [{ label, value }] }.
- allergens: the allergens named on the pack, comma-separated, or null.`;
