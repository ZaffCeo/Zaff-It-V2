"""Second-tier legal image sources for the master catalogue.

The barcode lookup in `legal_image_lookup.py` only reaches rows that have a
barcode. The master catalogue also holds rows without one: the 167 curated SKUs
from `183_master_catalogue_expansion.sql`, loose staples, fresh produce. This
module adds the two open, key-free sources that cover them:

  1. **Open Facts name search** — Search-a-licious (Open Food Facts) and the
     `/api/v2/search` endpoint of Open Beauty Facts and Open Products Facts.
     Used only for branded packaged goods, and only when brand, product-name
     token and pack size all agree with the feed. An unknown pack is a miss,
     never a pass: the wrong bottle under a right name is the defect the pack
     gate exists to stop.

  2. **Wikimedia Commons** — per-file open licences (CC0, public domain, CC BY,
     CC BY-SA). Used only for fresh produce and generic/local goods. GFDL-only,
     non-free and NC/ND files are refused. The artist and licence travel into
     the attribution log, because they are the licence condition.

Neither source is a scraper: both are the public APIs of the project, called at
project pacing with an identified User-Agent. Retailer, marketplace and
search-engine images remain forbidden (docs/zpima/DATA_SOURCE_POLICY.md).
"""

from __future__ import annotations

import html
import re
import time
import urllib.parse
from typing import Any

import legal_image_lookup as _lil
from legal_image_lookup import LegalLookupResult, pack_sizes_match

USER_AGENT = "ZAFF-IT-CatalogBot/1.0 (https://github.com/ZaffCeo/Zaff-It-V2)"

OPEN_FACTS_SEARCH_LICENCE = "ODbL / CC BY-SA 3.0 (attribution required)"

COMMONS_API = "https://commons.wikimedia.org/w/api.php"
COMMONS_MAX_PAGES = 10

#: Brands that carry no identity. A stock photo may stand in for these (loose
#: staples, generic produce); a name search against Open Facts may not, because
#: there is no brand to prove the row is the right product.
GENERIC_BRANDS = {
    "",
    "generic",
    "local",
    "local farm",
    "local mill",
    "local vendor",
    "loose",
    "platform",
    "unbranded",
    "zaff fresh",
    "zaff-it",
}

_NAME_STOPWORDS = {
    "the",
    "and",
    "with",
    "for",
    "pack",
    "pcs",
    "pc",
    "kg",
    "kgs",
    "gm",
    "gms",
    "ml",
    "ltr",
    "litre",
    "liter",
    "new",
    "pure",
}

#: Indian-English spelling and Hindi/English name variants for the same product.
#: Without this, "Sambhar" never equals "Sambar" and "Bhujia" never equals
#: "Bhujiya", so a correct row reads as a name mismatch. Brand and pack gates run
#: separately and are not relaxed by this table.
_CANONICAL_TOKENS = {
    "chilli": "chili",
    "chillies": "chili",
    "chilly": "chili",
    "sambhar": "sambar",
    "bhujiya": "bhujia",
    "bujia": "bhujia",
    "namkin": "namkeen",
    "haldi": "turmeric",
    "jeera": "cumin",
    "dhaniya": "coriander",
    "dhania": "coriander",
    "mirch": "chili",
    "mirchi": "chili",
    "laung": "clove",
    "cloves": "clove",
    "elaichi": "cardamom",
    "elachi": "cardamom",
    "dahi": "curd",
    "yogurt": "curd",
    "yoghurt": "curd",
    "panir": "paneer",
    "besan": "gramflour",
    "sooji": "semolina",
    "rava": "semolina",
    "atta": "wheatflour",
    "wheat": "wheatflour",
    "maida": "refinedflour",
    "hing": "asafoetida",
    "biscuits": "biscuit",
    "cookies": "biscuit",
    "cookie": "biscuit",
    "chips": "chips",
    "chip": "chips",
    "noodle": "noodles",
    "chocolates": "chocolate",
    "soaps": "soap",
    "shampoos": "shampoo",
    "refills": "refill",
    "masalas": "masala",
    "oils": "oil",
    "daal": "dal",
    "lentils": "dal",
    "lentil": "dal",
    "creme": "cream",
    "crme": "cream",
}

_PACK_WORDS = (
    r"kg|kgs|g|gm|gms|grm|grms|gram|grams|ml|mls|cl|l|ltr|ltrs|litre|litres|liter|liters|"
    r"pcs|pc|nos|pack|packs|piece|pieces|unit|units"
)

#: Words that describe the category, not the variety. "Turmeric Powder" and
#: "Turmeric" are the same product; "Toor Dal" and "Chana Dal" are not.
_CATEGORY_WORDS = {
    "dal",
    "rice",
    "oil",
    "soap",
    "shampoo",
    "biscuit",
    "powder",
    "chips",
    "noodles",
    "chocolate",
    "sugar",
    "salt",
    "milk",
    "curd",
    "paneer",
    "bread",
    "wheatflour",
    "refinedflour",
    "gramflour",
    "semolina",
    "flour",
    "water",
    "tea",
    "coffee",
    "ghee",
    "butter",
    "cheese",
    "slices",
    "sauce",
    "ketchup",
    "toothpaste",
    "toothbrush",
    "brush",
    "razor",
    "cartridge",
    "pad",
    "bag",
    "refill",
    "coil",
    "liquid",
    "bar",
    "gel",
    "lotion",
    "cream",
    "namkeen",
    "masala",
    "oats",
    "corn",
    "flake",
    "body",
    "wash",
    "dishwash",
    "cleaner",
    "detergent",
}

#: Quality words that may be added or dropped without changing the product.
_SAFE_MODIFIERS = {
    "premium",
    "fresh",
    "pure",
    "new",
    "best",
    "select",
    "super",
    "ultra",
    "strong",
    "total",
    "regular",
    "plain",
    "natural",
    "organic",
    "unpolished",
    "refined",
    "blended",
    "instant",
    "ready",
    "whole",
    "extra",
    "plus",
    "pro",
    "advanced",
    "complete",
    "daily",
    "everyday",
    "gentle",
    "soft",
    "healthy",
    "minute",
    "tasty",
    "delicious",
    "special",
    "full",
    "dairy",
    "pasteurised",
    "pasteurized",
    "salted",
    "sweet",
    "salty",
    "sampann",
    "classic",
    "can",
    "bottle",
    "pouch",
    "packet",
    "pack",
    "box",
    "jar",
    "tetra",
}
_PACK_TOKEN_RE = re.compile(
    r"^(?:\d+(?:[.,]\d+)?(?:kg|kgs|g|gm|gms|grm|grms|ml|mls|cl|l|ltr|ltrs|pc|pcs|nos|rs)|"
    r"\d+(?:[.,]\d+)?)$"
)
_PACK_RE = re.compile(
    rf"(?:\b\d+\s*[x\u00d7]\s*)?\b\d+(?:[.,]\d+)?\s*(?:{_PACK_WORDS})\b",
    re.IGNORECASE,
)
_BRACKET_RE = re.compile(r"\([^)]*\)")

_FRESH_FILLER_WORDS = {
    "zaff",
    "fresh",
    "farm",
    "local",
    "loose",
    "good",
    "premium",
    "select",
    "bunch",
    "bundle",
    "dozen",
    "whole",
}


def _key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (value or "").lower())


def normalise_words(value: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", (value or "").lower())).strip()


def is_generic_brand(brand: str | None) -> bool:
    return normalise_words(brand or "") in GENERIC_BRANDS


def brand_matches(expected_brand: str | None, candidate_brands: Any) -> bool:
    """True when the candidate carries the brand we asked for.

    `candidate_brands` may be a comma string (`"Amul, Amul Taaza"`) or the list
    Search-a-licious returns (`["xx:amul"]`). The `xx:` country prefix is not
    part of the name.
    """
    expected = _key(expected_brand or "")
    if len(expected) < 2:
        return False
    if isinstance(candidate_brands, list):
        raw_items = [str(item) for item in candidate_brands]
    else:
        raw_items = str(candidate_brands or "").split(",")
    for item in raw_items:
        cleaned = re.sub(r"^[a-z]{2}:", "", item.strip(), flags=re.IGNORECASE)
        candidate = _key(cleaned)
        if len(candidate) < 2:
            continue
        if expected == candidate or expected in candidate or candidate in expected:
            return True
    return False


def brand_in_product_name(brand: str | None, product_name: str) -> bool:
    """Brand words all appear as words in the product name ("Amul Gold 500ml").

    Apostrophes are dropped before comparing so "Lays" matches "Lay's" and
    "Haldiram" matches "Haldiram's"; the comparison is on whole name words, not
    on the raw string, so "Lays" does not match inside an unrelated word.
    """
    brand_words = [_key(w) for w in normalise_words(brand or "").split() if len(w) > 1]
    if not brand_words:
        return False
    name_words = [_key(w) for w in re.findall(r"[A-Za-z0-9']+", product_name or "")]
    name_words = [w for w in name_words if w]
    for word in brand_words:
        if not any(word == name or word in name or name in word for name in name_words):
            return False
    return True


def _canonical_token(token: str) -> str:
    token = _CANONICAL_TOKENS.get(token, token)
    if len(token) > 3 and token.endswith("s") and not token.endswith("ss"):
        stem = token[:-1]
        return _CANONICAL_TOKENS.get(stem, stem)
    return token


def _meaningful_tokens(text: str) -> set[str]:
    tokens = set()
    # Drop apostrophes before splitting so "Lay's" is one token "lays" (the brand)
    # and not "lay" + "s".
    cleaned = re.sub(r"['\u2019]", "", (text or "").lower())
    for token in re.findall(r"[a-z0-9]+", cleaned):
        if len(token) < 3 or _PACK_TOKEN_RE.match(token) or token in _NAME_STOPWORDS:
            continue
        tokens.add(_canonical_token(token))
    return tokens


def names_overlap(title: str, candidate_name: str, brand: str | None = None) -> bool:
    """Do the two names describe the same product, not only the same category?

    Sharing one word is too weak: "Tata Sampann Toor Dal" and "Tata Sampann Chana
    Dal" share brand, "Sampann" and "dal" but are different pulses. So every
    distinctive word of the title (not a quality modifier, not a category noun)
    must appear in the candidate, and the candidate must not add a different
    distinctive word (a variant the title does not name). Category nouns and
    quality words may be added or dropped. A title made only of the brand plus a
    category or the pack ("Coca-Cola 750 ml", "Amul Butter") has no distinctive
    word; the brand and pack gates decide it.
    """
    brand_tokens = _meaningful_tokens(brand or "")

    def without_brand(tokens: set[str]) -> set[str]:
        return {
            t
            for t in tokens
            if not any(t == b or b in t or t in b for b in brand_tokens if len(b) >= 3)
        }

    title_tokens = without_brand(_meaningful_tokens(title))
    candidate_tokens = without_brand(_meaningful_tokens(candidate_name))
    if not title_tokens:
        return bool(candidate_tokens) or bool(normalise_words(candidate_name))
    required = title_tokens - _SAFE_MODIFIERS - _CATEGORY_WORDS
    if not candidate_tokens:
        return not required
    if not required:
        if not (title_tokens & candidate_tokens):
            return False
        return not (candidate_tokens - title_tokens - _SAFE_MODIFIERS - _CATEGORY_WORDS)
    if not required <= candidate_tokens:
        return False
    extra = candidate_tokens - title_tokens - _SAFE_MODIFIERS - _CATEGORY_WORDS
    if extra:
        return False
    # A different product form (butter for milk) is a different product once the
    # title already names a form. "Cashew" -> "Cashew Cookies" is fine.
    extra_category = (candidate_tokens - title_tokens) & _CATEGORY_WORDS
    if extra_category and (title_tokens & _CATEGORY_WORDS):
        return False
    return True


def upgrade_open_facts_image_url(url: str) -> str:
    """Ask the Open Facts CDN for the full photo instead of the 400 px thumb.

    The API field `image_front_url` is the 400 px derivative. The same file is
    served at `.full.jpg`; downloading the larger one gives the WebP pipeline a
    real source to shrink rather than a thumbnail to upscale.
    """
    if not url.startswith("https://"):
        return url
    return re.sub(r"\.\d+\.(?:jpe?g|png|webp)$", ".full.jpg", url, flags=re.IGNORECASE)


def _brand_slug(brand: str) -> str:
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", (brand or "").lower())).strip("-")


def _strip_pack(text: str) -> str:
    return re.sub(r"\s+", " ", _PACK_RE.sub(" ", text or "")).strip(" -–—")


def _name_tokens(title: str, brand: str) -> list[str]:
    brand_tokens = _meaningful_tokens(brand)
    return [
        token
        for token in re.findall(r"[A-Za-z0-9]+", title or "")
        if token.lower() not in brand_tokens
    ]


def build_name_queries(title: str, brand: str) -> list[str]:
    """Search-a-licious is a strict AND over terms: shorten until it answers.

    "Amul Gold Full Cream Milk" returns 0 hits; "Amul Gold" returns the pack.
    The local brand + name + pack gates still decide whether a hit is accepted,
    so a shorter query cannot let a wrong product through. Queries at the tail of
    the name are tried too, because the Indian noun is usually last ("Tata
    Sampann **Toor Dal**", "Mother Dairy **Curd**").
    """
    clean_title = _strip_pack((title or "").strip())
    if not clean_title:
        return []
    words = _name_tokens(clean_title, brand)
    queries: list[str] = []

    def add(query: str) -> None:
        query = re.sub(r"\s+", " ", query).strip()
        if query and query.lower() not in {q.lower() for q in queries}:
            queries.append(query)

    prefix = brand.strip()
    if clean_title.lower().startswith((brand or "").lower()) or not prefix:
        add(clean_title)
    else:
        add(f"{prefix} {clean_title}")

    def with_brand(parts: list[str]) -> str:
        return " ".join([prefix, *parts]).strip()

    if words:
        add(with_brand(words[-3:]))
        add(with_brand(words[:3]))
        add(with_brand(words[-2:]))
        add(with_brand(words[:2]))
        add(with_brand(words[-1:]))
    add(prefix)
    return queries[:8]


#: A Commons search for an Indian grocery name often returns a cooked dish or a
#: postage stamp before the raw ingredient ("Rava Dosa", "Beetroot. Stamp of
#: Macedonia"). Those are not the product; reject the title outright.
_COMMONS_BAD_TITLE_RE = re.compile(
    r"\b(?:dosa|dosai|idli|upma|halwa|sheera|cheela|chilla|appe|kebab|kabab|kofta|"
    r"raita|rayata|rasam|tadka|pakoda|pakora|bhajia|vada|curry|chutney|soup|porridge|"
    r"cake|salad|sandwich|pizza|burger|biryani|pulao|pongal|cooked|fried|boiled|"
    r"roasted|dhaba|recipe|dish|meal|tiffin|thali|masala|gravy|snack|breakfast|"
    r"lunch|dinner|restaurant|hotel|wikilovesfood|illustration|drawing|diagram|"
    r"stamp|gazette|monitorul|banknote|coin|childlabour|logo|map|chart|"
    r"poster|packaging|label|advertisement)\b",
    re.IGNORECASE,
)

#: Words that say "this is the raw ingredient", used only to rank candidates
#: from the same query; they never accept a bad-licence or bad-title file.
_COMMONS_RAW_WORD_RE = re.compile(
    r"\b(?:seeds?|lentils?|grains?|pulses?|raw|dry|dal|daal|rice|pods?|"
    r"supermarket|supermarkt|markt|market|bowl|vegetables?|fruits?|peeled|whole|"
    r"white|isolated|background)\b",
    re.IGNORECASE,
)
_COMMONS_PLANT_WORD_RE = re.compile(r"\b(?:flowers?|plants?|fields?|gardens?|trees?)\b", re.IGNORECASE)

#: English names commons actually uses for the same Indian grocery item. Only
#: used for the generic/local (not branded) rows this source serves.
_COMMONS_ALIASES: list[tuple[re.Pattern[str], list[str]]] = [
    (re.compile(r"\b(?:sooji|rava|semolina)\b", re.I), ["semolina"]),
    (re.compile(r"\b(?:green chilli|green chili|hari mirch)\b", re.I), ["green chillies", "chili pepper green"]),
    (re.compile(r"\b(?:sona masoori|sona masuri|sona masoori rice)\b", re.I), ["sona masuri rice"]),
    (re.compile(r"\b(?:masoor dal|masoor)\b", re.I), ["red lentils"]),
    (re.compile(r"\b(?:arhar|toor dal|toor|tur dal)\b", re.I), ["toor dal"]),
    (re.compile(r"\b(?:cucumber kheera|kheera|cucumber)\b", re.I), ["cucumber"]),
    (re.compile(r"\b(?:tomato|tamatar)\b", re.I), ["tomato", "tomatoes"]),
    (re.compile(r"\b(?:papaya|papita)\b", re.I), ["papaya fruit", "papaya"]),
    (re.compile(r"\b(?:guava|amrud|amrood)\b", re.I), ["guava fruit", "guava"]),
    (re.compile(r"\b(?:bitter gourd|karela|bitter melon)\b", re.I), ["bitter gourd", "bitter melon", "momordica charantia"]),
    (re.compile(r"\b(?:capsicum|shimla mirch|bell pepper)\b", re.I), ["capsicum", "green bell pepper", "bell pepper"]),
    (re.compile(r"\b(?:pumpkin|kaddu)\b", re.I), ["pumpkin"]),
    (re.compile(r"\b(?:chikoo|sapota|sapodilla)\b", re.I), ["sapodilla", "chikoo fruit"]),
    (re.compile(r"\b(?:custard apple|sitaphal|sugar apple)\b", re.I), ["custard apple", "sugar apple", "annona squamosa"]),
    (re.compile(r"\b(?:pear|nashpati)\b", re.I), ["pear fruit", "pears"]),
    (re.compile(r"\b(?:amla|indian gooseberry)\b", re.I), ["indian gooseberry", "amla fruit", "phyllanthus emblica"]),
    (re.compile(r"\b(?:poha|flattened rice|aval)\b", re.I), ["flattened rice", "beaten rice", "poha"]),
    (re.compile(r"\b(?:chakki fresh atta|chakki atta|wheat flour)\b", re.I), ["wheat flour", "atta flour"]),
    (re.compile(r"\b(?:kolam rice|kolam)\b", re.I), ["kolam rice", "raw rice"]),
    (re.compile(r"\b(?:moong dal dhuli|moong dal chilka|moong dal|mung dal)\b", re.I), ["moong dal", "mung dal", "green gram"]),
    (re.compile(r"\b(?:urad dal dhuli|urad dal|urad)\b", re.I), ["urad dal", "black gram"]),
    (re.compile(r"\b(?:chana dal|chana)\b", re.I), ["chana dal", "bengal gram"]),
    (re.compile(r"\b(?:cloves?|laung)\b", re.I), ["cloves spice", "clove spice", "cloves"]),
    (re.compile(r"\b(?:green cardamom|cardamom|choti elaichi|elaichi)\b", re.I), ["green cardamom", "cardamom pods"]),
    (re.compile(r"\b(?:potato|aloo)\b", re.I), ["potato", "potatoes"]),
    (re.compile(r"\b(?:coriander|dhaniya|dhania)\b", re.I), ["coriander leaves", "coriander"]),
    (re.compile(r"\b(?:ginger|adrak)\b", re.I), ["ginger root", "ginger"]),
    (re.compile(r"\b(?:garlic|lehsun|lahsun)\b", re.I), ["garlic"]),
    (re.compile(r"\b(?:banana|kela)\b", re.I), ["banana", "bananas"]),
    (re.compile(r"\b(?:apple|shimla apple)\b", re.I), ["apple fruit", "apples"]),
    (re.compile(r"\b(?:lemon|nimbu)\b", re.I), ["lemon", "lemons"]),
    (re.compile(r"\b(?:cauliflower|gobhi|gobi)\b", re.I), ["cauliflower"]),
    (re.compile(r"\b(?:brinjal|baingan|eggplant|aubergine)\b", re.I), ["brinjal", "eggplant", "aubergine"]),
    (re.compile(r"\b(?:garbage bags?|trash bags?)\b", re.I), ["garbage bag", "trash bags", "waste bag"]),
]


def commons_title_allowed(title: str) -> bool:
    return not _COMMONS_BAD_TITLE_RE.search(title or "")


def build_commons_queries(title: str, brand: str) -> list[str]:
    """Commons phrase search is literal: try raw, 'white background', then aliases."""
    text = _BRACKET_RE.sub(" ", title or "")
    brand_words = set(normalise_words(brand).split())
    tokens = []
    for token in re.findall(r"[A-Za-z][A-Za-z0-9]*", text):
        lower = token.lower()
        if lower in brand_words or lower in _FRESH_FILLER_WORDS:
            continue
        tokens.append(token)
    clean = " ".join(tokens) or _strip_pack(text)
    if not clean:
        return []
    queries: list[str] = []

    def add(value: str) -> None:
        value = re.sub(r"\s+", " ", value).strip()
        if value and value.lower() not in {q.lower() for q in queries}:
            queries.append(value)

    add(clean)
    # White-background photos are the preferred ranking, but the phrase often
    # returns 0 pages on Commons, so the plain name goes first.
    add(f"{clean} white background")
    # Aliases after the Indian name: if the raw name returns only cooked dishes (all
    # rejected by title), the English name usually has the raw ingredient.
    for pattern, aliases in _COMMONS_ALIASES:
        if pattern.search(clean):
            for alias in aliases:
                add(alias)
                add(f"{alias} white background")
    return queries


def _facts_row_result(
    row: dict[str, Any],
    *,
    sku_id: str,
    title: str,
    brand: str,
    expected_net_weight: str,
    source_name: str,
) -> tuple[LegalLookupResult | None, str]:
    """Return `(accepted_result, rejection_reason)`. Exactly one is set."""
    product_name = str(row.get("product_name") or "").strip()
    if not product_name:
        return None, "missing name"
    candidate_brands = row.get("brands")
    has_brands = candidate_brands not in (None, "", [])
    if has_brands:
        if not brand_matches(brand, candidate_brands):
            return None, "brand mismatch"
    elif not brand_in_product_name(brand, product_name):
        return None, "brand mismatch"
    if not names_overlap(title, product_name, brand):
        return None, "name mismatch"

    source_qty = str(row.get("quantity") or "").strip()
    # Some OFF rows leave `quantity` empty or useless ("1 unit") while the
    # product name carries the pack ("Maggi Noodles Masala 70Grm"). That is still
    # the pack claim on the same row, so any parseable claim may match.
    pack_claim = source_qty
    if not any(
        pack_sizes_match(expected_net_weight, claim) is True
        for claim in (source_qty, product_name)
    ):
        return None, f"pack mismatch (feed {expected_net_weight or '?'} vs source {source_qty or product_name or '?'})"

    raw_image = str(row.get("image_front_url") or row.get("image_front_small_url") or "").strip()
    if not raw_image.startswith("https://"):
        return None, "no front image"

    code = str(row.get("code") or "").strip()
    barcode_note = f", barcode {code}" if code else ""
    return (
        LegalLookupResult(
            sku_id=sku_id,
            found=True,
            image_url=upgrade_open_facts_image_url(raw_image),
            source=source_name,
            license_info=OPEN_FACTS_SEARCH_LICENCE,
            attribution=f"Image via {source_name}{barcode_note}",
            pack_size=source_qty,
            pack_match=True,
            barcode=code,
        ),
        "",
    )


def _search_food_facts(query: str, timeout_sec: float, user_agent: str) -> list[dict[str, Any]]:
    params = urllib.parse.urlencode(
        {
            "q": query,
            "page_size": "50",
            "fields": "code,product_name,brands,quantity,image_front_url,image_front_small_url",
        }
    )
    payload = _lil._fetch_json_with_retry(
        f"https://search.openfoodfacts.org/search?{params}",
        headers={"User-Agent": user_agent, "Accept": "application/json"},
        timeout_sec=timeout_sec,
    )
    hits = payload.get("hits")
    return [row for row in hits if isinstance(row, dict)] if isinstance(hits, list) else []


def _search_branded_open_facts(
    base_url: str,
    brand: str,
    timeout_sec: float,
    user_agent: str,
) -> list[dict[str, Any]]:
    slug = _brand_slug(brand)
    if not slug:
        return []
    params = urllib.parse.urlencode(
        {
            "brands_tags": slug,
            "page_size": "100",
            "fields": "code,product_name,brands,quantity,image_front_url,image_front_small_url",
        }
    )
    payload = _lil._fetch_json_with_retry(
        f"{base_url}/api/v2/search?{params}",
        headers={"User-Agent": user_agent, "Accept": "application/json"},
        timeout_sec=timeout_sec,
    )
    products = payload.get("products")
    return [row for row in products if isinstance(row, dict)] if isinstance(products, list) else []


def _product_detail(
    base_url: str, code: str, timeout_sec: float, user_agent: str
) -> dict[str, Any]:
    """Read the full row for one barcode: search hits often omit quantity/brand."""
    params = urllib.parse.urlencode(
        {"fields": "product_name,brands,quantity,image_front_url,image_front_small_url"}
    )
    payload = _lil._fetch_json_with_retry(
        f"{base_url}/api/v2/product/{urllib.parse.quote(code)}.json?{params}",
        headers={"User-Agent": user_agent, "Accept": "application/json"},
        timeout_sec=timeout_sec,
    )
    product = payload.get("product")
    return product if isinstance(product, dict) else {}


def lookup_open_facts_by_name(
    sku_id: str,
    title: str,
    brand: str,
    expected_net_weight: str = "",
    timeout_sec: float = 10.0,
    user_agent: str = USER_AGENT,
    query_delay_sec: float = 0.2,
    detail_delay_sec: float = 0.0,
) -> LegalLookupResult:
    """Name + brand + pack search across Open Food / Beauty / Products Facts.

    Every query variant is tried and its rows are pooled. The earlier version
    stopped after the first query that returned anything, so "Maggi 2-Minute
    Masala Noodles" gave up on a page of 85 g packs without ever trying "Maggi
    Masala" that holds the 70 g pack. Gates still run on every pooled row.
    """
    if is_generic_brand(brand):
        return LegalLookupResult(
            sku_id=sku_id, found=False, error="Generic or unbranded item: Open Facts name search is not safe"
        )
    clean_title = (title or "").strip()
    if not clean_title:
        return LegalLookupResult(sku_id=sku_id, found=False, error="Empty title for name search")

    queries = build_name_queries(clean_title, brand)
    # (source name, base url, uses free-text query, fetch rows)
    sources: list[tuple[str, str, bool, Any]] = [
        (
            "Open Food Facts (name search)",
            "https://world.openfoodfacts.org",
            True,
            lambda query: _search_food_facts(query, timeout_sec, user_agent),
        ),
        (
            "Open Beauty Facts (name search)",
            "https://world.openbeautyfacts.org",
            False,
            lambda _query: _search_branded_open_facts(
                "https://world.openbeautyfacts.org", brand, timeout_sec, user_agent
            ),
        ),
        (
            "Open Products Facts (name search)",
            "https://world.openproductsfacts.org",
            False,
            lambda _query: _search_branded_open_facts(
                "https://world.openproductsfacts.org", brand, timeout_sec, user_agent
            ),
        ),
    ]

    last_error = "No matching product image found by name in Open Facts databases"
    candidates: list[tuple[str, str, dict[str, Any]]] = []
    seen: set[tuple[str, str]] = set()
    for source_name, base_url, uses_query, fetch_rows in sources:
        for query in queries if uses_query else queries[:1]:
            try:
                rows = fetch_rows(query)
            except Exception as exc:  # noqa: BLE001 - one source failing must not stop the chain
                last_error = f"{source_name} error: {exc}"
                continue
            for row in rows:
                code = str(row.get("code") or "").strip()
                key = (source_name, code or str(id(row)))
                if key in seen:
                    continue
                seen.add(key)
                candidates.append((source_name, base_url, row))
            if uses_query and query_delay_sec > 0:
                time.sleep(query_delay_sec)

    pack_rejections = 0
    detail_lookups = 0
    detail_cache: dict[tuple[str, str], dict[str, Any]] = {}
    for source_name, base_url, row in candidates:
        result, reason = _facts_row_result(
            row,
            sku_id=sku_id,
            title=clean_title,
            brand=brand,
            expected_net_weight=expected_net_weight,
            source_name=source_name,
        )
        if result is not None:
            return result
        if reason == "name mismatch":
            continue
        code = str(row.get("code") or "").strip()
        # Brand/quantity can be missing from a search hit. One detail read by
        # barcode fills them, and the same gates run again.
        needs_detail = bool(code) and (
            reason in {"brand mismatch", "no front image"}
            or (reason.startswith("pack mismatch") and not row.get("quantity"))
        )
        if needs_detail and detail_lookups < 6:
            detail_lookups += 1
            cache_key = (base_url, code)
            if cache_key not in detail_cache:
                try:
                    detail_cache[cache_key] = _product_detail(base_url, code, timeout_sec, user_agent)
                except Exception as exc:  # noqa: BLE001
                    last_error = f"{source_name} detail error: {exc}"
                    detail_cache[cache_key] = {}
                if detail_delay_sec > 0:
                    time.sleep(detail_delay_sec)
            detail = detail_cache[cache_key]
            if detail:
                merged = {**row, **{k: v for k, v in detail.items() if v}}
                merged["code"] = code
                result, reason = _facts_row_result(
                    merged,
                    sku_id=sku_id,
                    title=clean_title,
                    brand=brand,
                    expected_net_weight=expected_net_weight,
                    source_name=source_name,
                )
                if result is not None:
                    return result
        if reason.startswith("pack mismatch"):
            pack_rejections += 1

    if pack_rejections:
        last_error = (
            f"No pack-verified match by name ({pack_rejections} candidate(s) rejected: {last_error})"
        )
    return LegalLookupResult(sku_id=sku_id, found=False, error=last_error)


def commons_license_allowed(short_name: str | None) -> bool:
    """Only licences that permit commercial reuse, with attribution."""
    text = (short_name or "").strip().lower()
    if not text:
        return False
    if any(bad in text for bad in ("gfdl", "fair use", "non-free", "nonfree", "all rights reserved")):
        return False
    if re.search(r"(?:^|[-\s])(nc|nd)(?:$|[-\s\d])", text):
        return False
    if text.startswith("cc0") or "public domain" in text:
        return True
    if re.match(r"^(cc[ -]?by([ -]?sa)?\b|pd\b|publicdomain)", text):
        return True
    return False


def _strip_html(value: str) -> str:
    text = re.sub(r"<[^>]+>", " ", value or "")
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def _commons_pages_for(query: str, timeout_sec: float, user_agent: str) -> list[dict[str, Any]]:
    # `filetype:bitmap` is not used: measured against the live API it turns a
    # plain query like "tomato" from 10 pages into 0.
    params = urllib.parse.urlencode(
        {
            "action": "query",
            "format": "json",
            "generator": "search",
            "gsrnamespace": "6",
            "gsrlimit": str(COMMONS_MAX_PAGES),
            "gsrsearch": query,
            "prop": "imageinfo",
            "iiprop": "url|mime|extmetadata",
            "iiurlwidth": "1000",
        }
    )
    payload = _lil._fetch_json_with_retry(
        f"{COMMONS_API}?{params}",
        headers={"User-Agent": user_agent, "Accept": "application/json"},
        timeout_sec=timeout_sec,
    )
    query_obj = payload.get("query")
    pages = query_obj.get("pages") if isinstance(query_obj, dict) else None
    if not isinstance(pages, dict):
        return []
    return [page for page in pages.values() if isinstance(page, dict)]


def lookup_wikimedia_commons_image(
    sku_id: str,
    query: str,
    timeout_sec: float = 10.0,
    user_agent: str = USER_AGENT,
) -> LegalLookupResult:
    """Find a freely licensed photograph on Wikimedia Commons.

    Only for produce and generic/local goods: a stock photo of *an* onion is
    honest under "Onion", and it is the same defect as a borrowed pack shot when
    put under a branded packet. Callers enforce that split.
    """
    clean_query = (query or "").strip()
    if not clean_query:
        return LegalLookupResult(sku_id=sku_id, found=False, error="Empty query for Commons lookup")

    last_error = "No Wikimedia Commons results for query"
    fallbacks = [clean_query, re.sub(r"\s+white\s+background$", "", clean_query, flags=re.I)]
    for attempt in list(dict.fromkeys(q for q in fallbacks if q)):
        try:
            pages = _commons_pages_for(attempt, timeout_sec, user_agent)
        except Exception as exc:  # noqa: BLE001 - surface as a miss with the reason
            return LegalLookupResult(
                sku_id=sku_id, found=False, error=f"Wikimedia Commons error: {exc}"
            )
        if not pages:
            continue

        query_tokens = {
            token.lower()
            for token in re.findall(r"[A-Za-z]{3,}", attempt)
            if token.lower() not in {"white", "background", "isolated", "the", "and", "with"}
        }

        def relevant(page: dict[str, Any]) -> bool:
            title = str(page.get("title") or "").lower()
            return any(token in title for token in query_tokens)

        def rank(page: dict[str, Any]) -> tuple[int, int, int]:
            title = str(page.get("title") or "")
            whites = 0 if any(w in title.lower() for w in ("white", "isolated", "background")) else 1
            plant = 1 if _COMMONS_PLANT_WORD_RE.search(title) else 0
            return whites, plant, int(page.get("index") or 0)

        for page in sorted(pages, key=rank):
            page_title = str(page.get("title") or "")
            if not commons_title_allowed(page_title) or not relevant(page):
                continue
            infos = page.get("imageinfo")
            if not isinstance(infos, list) or not infos or not isinstance(infos[0], dict):
                continue
            info = infos[0]
            mime = str(info.get("mime") or "").lower()
            if mime not in {"image/jpeg", "image/png", "image/webp"}:
                continue
            image_url = str(info.get("thumburl") or info.get("url") or "").strip()
            if not image_url.startswith("https://"):
                continue
            metadata = info.get("extmetadata") if isinstance(info.get("extmetadata"), dict) else {}
            license_name = _strip_html(
                str((metadata.get("LicenseShortName") or {}).get("value") or "")
            )
            if not commons_license_allowed(license_name):
                continue
            artist = _strip_html(str((metadata.get("Artist") or {}).get("value") or ""))
            page_url = str(info.get("descriptionurl") or "").strip()
            attribution = (
                f"{artist or 'Wikimedia Commons contributor'} / Wikimedia Commons ({license_name})"
            )
            if page_url:
                attribution += f" — {page_url}"
            return LegalLookupResult(
                sku_id=sku_id,
                found=True,
                image_url=image_url,
                source="Wikimedia Commons",
                license_info=f"{license_name} (attribution required)",
                attribution=attribution,
                pack_size="",
                pack_match=None,
            )
        last_error = "Wikimedia Commons results had no allowed licence or image format"

    return LegalLookupResult(sku_id=sku_id, found=False, error=last_error)


#: Commons files checked by eye on 2026-12-19: each one shows the raw grocery
#: item, not a cooked dish, stamp or collage. Search alone kept returning "Rava
#: Dosa", "Masoor Dal in Dhaba Style" and a prisma photo for these names, so the
#: curated file is tried first; the licence is still read live from Commons and
#: refused if it is not CC0 / PD / CC BY / CC BY-SA.
_COMMONS_VERIFIED_FILES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:green chilli|green chili|hari mirch)\b", re.I), "File:Green chilli.jpg"),
    (re.compile(r"\b(?:beetroot|chukandar)\b", re.I), "File:Beets-Bundle.jpg"),
    (re.compile(r"\b(?:sooji|rava|semolina)\b", re.I), "File:Semolina 300260.jpg"),
    (re.compile(r"\b(?:sona masoori|sona masuri)\b", re.I), "File:Sona-masuri.jpg"),
    (re.compile(r"\bmasoor dal\b", re.I), "File:Split Red Lentil.jpg"),
    (re.compile(r"\b(?:arhar|toor dal|toor|tur dal)\b", re.I), "File:Split pigeon peas.jpg"),
    (re.compile(r"\b(?:cucumber kheera|kheera|cucumber)\b", re.I), "File:Cucumber in jaffna.JPG"),
    (re.compile(r"\btomato hybrid\b", re.I), "File:Tomato fruit.jpg"),
    (re.compile(r"\b(?:tomato tamatar|tomato|tamatar)\b", re.I), "File:Tomatoes.jpg"),
    (re.compile(r"\b(?:papaya|papita)\b", re.I), "File:Carica papaya Fruit.jpg"),
    (re.compile(r"\b(?:guava|amrud|amrood)\b", re.I), "File:Guava.jpg"),
    (re.compile(r"\b(?:bitter gourd|karela|bitter melon)\b", re.I), "File:Bitter gourd 2.jpg"),
    (re.compile(r"\b(?:capsicum|shimla mirch|bell pepper)\b", re.I), "File:Green Bell Pepper.jpg"),
    (re.compile(r"\b(?:pumpkin|kaddu)\b", re.I), "File:Pumpkin.jpg"),
    (re.compile(r"\b(?:chikoo|sapota|sapodilla)\b", re.I), "File:Sapodilla fruit image.jpg"),
    (re.compile(r"\b(?:custard apple|sitaphal|sugar apple)\b", re.I), "File:Custard apple fruit.jpg"),
    (re.compile(r"\b(?:pear|nashpati)\b", re.I), "File:Four pears.jpg"),
    (re.compile(r"\b(?:amla|indian gooseberry)\b", re.I), "File:Amla 3.jpg"),
    (re.compile(r"\b(?:poha|flattened rice|aval)\b", re.I), "File:Flattened rice.jpg"),
    (re.compile(r"\b(?:chakki fresh atta|chakki atta|wheat flour)\b", re.I), "File:Atta flour.jpg"),
    (re.compile(r"\b(?:kolam rice|kolam)\b", re.I), "File:Rice grains for seeds.jpg"),
    (re.compile(r"\bmoong dal chilka\b", re.I), "File:Moong Dal.jpg"),
    (re.compile(r"\b(?:moong dal dhuli|moong dal|mung dal)\b", re.I), "File:Moong dal.jpg"),
    (re.compile(r"\b(?:urad dal dhuli|urad dal|urad)\b", re.I), "File:Peeled urad beans.jpg"),
    (re.compile(r"\b(?:chana dal|chana)\b", re.I), "File:Chana dal.jpg"),
    (re.compile(r"\b(?:cloves?|laung)\b", re.I), "File:Cloves.JPG"),
    (re.compile(r"\b(?:green cardamom|cardamom|choti elaichi|elaichi)\b", re.I), "File:Green Cardamom Pods.jpg"),
    (re.compile(r"\b(?:potato|aloo)\b", re.I), "File:Potatoes.jpg"),
    (re.compile(r"\b(?:coriander|dhaniya|dhania)\b", re.I), "File:Coriander leaves.jpg"),
    (re.compile(r"\b(?:ginger|adrak)\b", re.I), "File:Ginger rhizome.jpg"),
    (re.compile(r"\b(?:garlic|lehsun|lahsun)\b", re.I), "File:Garlic.jpg"),
    (re.compile(r"\b(?:banana|kela)\b", re.I), "File:Bunch of bananas on sale.jpg"),
    (re.compile(r"\b(?:apple|shimla apple)\b", re.I), "File:Apples.jpg"),
    (re.compile(r"\b(?:lemon|nimbu)\b", re.I), "File:Lemon.jpg"),
    (re.compile(r"\b(?:cauliflower|gobhi|gobi)\b", re.I), "File:Cauliflower.jpg"),
    (re.compile(r"\b(?:brinjal|baingan|eggplant|aubergine)\b", re.I), "File:Brinjal eggplant 1.jpg"),
    (re.compile(r"\b(?:garbage bags?|trash bags?)\b", re.I), "File:Black garbage bag.jpg"),
]


def lookup_commons_verified_file(
    sku_id: str,
    title: str,
    timeout_sec: float = 10.0,
    user_agent: str = USER_AGENT,
) -> LegalLookupResult | None:
    """Fetch the curated Commons file for `title`, or None when not matched/usable."""
    file_title = next(
        (file for pattern, file in _COMMONS_VERIFIED_FILES if pattern.search(title or "")), None
    )
    if not file_title:
        return None
    params = urllib.parse.urlencode(
        {
            "action": "query",
            "format": "json",
            "titles": file_title,
            "prop": "imageinfo",
            "iiprop": "url|mime|extmetadata",
            "iiurlwidth": "1000",
        }
    )
    try:
        payload = _lil._fetch_json_with_retry(
            f"{COMMONS_API}?{params}",
            headers={"User-Agent": user_agent, "Accept": "application/json"},
            timeout_sec=timeout_sec,
        )
    except Exception:  # noqa: BLE001 - a failed curated read falls back to search
        return None
    pages = (payload.get("query") or {}).get("pages") if isinstance(payload.get("query"), dict) else None
    if not isinstance(pages, dict):
        return None
    for page in pages.values():
        if not isinstance(page, dict) or "missing" in page:
            continue
        infos = page.get("imageinfo")
        if not isinstance(infos, list) or not infos or not isinstance(infos[0], dict):
            continue
        info = infos[0]
        if str(info.get("mime") or "").lower() not in {"image/jpeg", "image/png", "image/webp"}:
            continue
        image_url = str(info.get("thumburl") or info.get("url") or "").strip()
        if not image_url.startswith("https://"):
            continue
        metadata = info.get("extmetadata") if isinstance(info.get("extmetadata"), dict) else {}
        license_name = _strip_html(str((metadata.get("LicenseShortName") or {}).get("value") or ""))
        if not commons_license_allowed(license_name):
            return None
        artist = _strip_html(str((metadata.get("Artist") or {}).get("value") or ""))
        page_url = str(info.get("descriptionurl") or "").strip()
        attribution = f"{artist or 'Wikimedia Commons contributor'} / Wikimedia Commons ({license_name})"
        if page_url:
            attribution += f" — {page_url}"
        return LegalLookupResult(
            sku_id=sku_id,
            found=True,
            image_url=image_url,
            source="Wikimedia Commons",
            license_info=f"{license_name} (attribution required)",
            attribution=attribution,
            pack_size="",
            pack_match=None,
        )
    return None


def lookup_commons_for_item(
    sku_id: str,
    title: str,
    brand: str | None,
    timeout_sec: float = 10.0,
    user_agent: str = USER_AGENT,
) -> LegalLookupResult:
    """Try the curated file first, then every Commons query variant."""
    verified = lookup_commons_verified_file(sku_id, title, timeout_sec, user_agent)
    if verified is not None:
        return verified
    queries = build_commons_queries(title, brand or "")
    last = LegalLookupResult(sku_id=sku_id, found=False, error="No Commons query could be built")
    for index, query in enumerate(queries):
        if index > 0:
            # Commons throttles a burst from one IP with 429; pace the variants.
            time.sleep(0.6)
        result = lookup_wikimedia_commons_image(
            sku_id=sku_id, query=query, timeout_sec=timeout_sec, user_agent=user_agent
        )
        if result.found:
            return result
        last = result
    return last
