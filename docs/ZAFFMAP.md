# ZAFFMAP — apna map, Makrana–Borawar ke liye

Aapne poocha: **"100% apna map ban sakta hai kya Makrana Borawar ke liye, aur neeche
branding jahan Google ka logo aata hai wahan ZAFFMAP aaye?"**

Do alag sawaal hain, aur dono ke jawab alag hain. Seedha jawab:

| Sawaal                                                             | Jawab                                                                                                                                                                       |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google ka logo hata kar ZAFFMAP aa sakta hai?                      | **Haan — ho gaya.** Neeche ki strip ab `◈ ZAFFMAP · © OpenStreetMap  MAKRANA · BORAWAR` dikhati hai.                                                                        |
| Google/third-party pe depend na karke apne tiles chala sakte hain? | **Haan** — ek environment variable, koi code change nahi. Pipeline neeche hai.                                                                                              |
| 100% data bhi apna ho sakta hai (kisi ki license na ho)?           | **Nahi, muft me nahi.** Road geometry OpenStreetMap ki hai (ODbL). Tiles apne host karne se credit nahi hatta — sirf commercial data license ya apna survey hata sakta hai. |

Aur ek baat saaf: **`© OpenStreetMap` hatana licence violation hai, branding
improvement nahi.** Isliye wo credit strip par rehta hai — ZAFFMAP ke saath, uske
peeche. Test bhi hai jo ise girata hai agar koi "cleanup" me uda de
(`apps/mobile/__tests__/zaff-map.test.ts` → _"the OpenStreetMap credit survives
every branding change"_).

Live preview: [`zaffmap-preview.html`](zaffmap-preview.html) — asli component se
generate hui page: bada rider map, **side me chhota service-area card** (Makrana +
Borawar labels ke saath), aur dono sheher ka bada map. Dobara banane ke liye:
`node scripts/gen-zaffmap-preview.mjs`.

---

## 1. Jo aaj ZAFFMAP hai

`apps/mobile/src/features/map/` — teen files, aur yahi poora map hai:

| File               | Kaam                                                              |
| ------------------ | ----------------------------------------------------------------- |
| `zaffMapConfig.ts` | tile server, credit, Makrana–Borawar bbox, zoom band, CSP origins |
| `zaffMapHtml.ts`   | page builder — pins, dashed route, rider dot, **bottom strip**    |
| `ZaffMap.tsx`      | WebView wrapper + hardening (no files, no geolocation, CSP)       |

- **Rider app** ka map (`LiveRouteMap`) isi ka wrapper hai, aur ab rider ka apna
  GPS dot bhi dikhta hai (`useRiderPosition` — ek fix per mount, watcher nahi).
- **Bottom strip** wahi jagah hai jahan Google apna logo/ToS link daalta hai:
  brand `◈ ZAFFMAP`, phir `· © OpenStreetMap`, phir daayen `MAKRANA · BORAWAR`.
- **Compact mode** (`<ZaffMap towns compact height={116} />`): zoom buttons off,
  strip 18 px, type chhota, poora service area frame me — 148 px ke card me bhi
  brand aur credit dono rehte hain. Rider apply screen par "hum yahan deliver karte
  hain" card isi ka use karta hai.
- **Bounds**: `26.955–27.095 N`, `74.615–74.80 E`, zoom 11–18,
  `maxBoundsViscosity: 1.0` — rider map se bahar drag nahi kar sakta, isliye
  "map toota hua hai" wali shikayat nahi aati.
- **Koi key nahi, koi bill nahi, koi Play Services nahi.** Leaflet pinned CDN se,
  tiles configured host se.

### Kaise dekhein ki branding sach me lag gayi

```bash
node --test apps/mobile/__tests__/zaff-map.test.ts   # 18 checks
# ya browser me: docs/zaffmap-preview.html
```

---

## 2. "100% apna" ke teen level

### Level 1 — rendering aur branding (aaj ours)

Map ka HTML, pins, route line, strip, dark theme, zoom limits — sab hamara. Google
ka koi SDK nahi. Isliye "Google ka logo hatao" wala part **complete** hai.

### Level 2 — tiles apne (ek env var)

Aaj default `https://tile.openstreetmap.org/{z}/{x}/{y}.png` hai — volunteer
server, pilot ke liye theek, scale ke liye nahi (unka usage policy low-volume ke
liye hai). Apne tiles ke liye:

```bash
EXPO_PUBLIC_ZAFFMAP_TILE_URL="https://zaffmap.zaff-it.com/{z}/{x}/{y}.png"
EXPO_PUBLIC_ZAFFMAP_CREDIT="© OpenStreetMap"      # OSM data ho to yahi rahega
```

Page khud CSP bhi badal deta hai (`img-src`/`connect-src` naye host par), aur test
check karta hai ki purana host kahin na bache — warna map chup-chaap blank aata hai.

### Level 3 — data apna (paisa ya survey)

OSM ODbL: tiles "Produced Work" hain, isliye **attribution chahiye, share-alike
nahi**. Yaani apne tiles host karna legal hai; credit ke bina nahi. Data ko 100%
apna kehne ke do hi raste hain:

1. **Commercial license** — MapTiler / Mapbox / TomTom. Mahina ka paisa, unki
   branding/credit, aur "apna map" phir bhi aadha sach.
2. **Apna survey** — Makrana/Borawar ki galiyan, dukaan numbers, landmarks
   khud map karna (Team OSM-style ya paid survey). Sahi hai agar aap gali-level
   house numbers bech rahe hain; pilot ke liye overkill.

---

## 3. Apne tiles banane ka pipeline (Level 2, concrete)

Makrana–Borawar box ≈ **18 km × 15.5 km**. Tile counts (256 px raster):

| Zoom  | Tiles   | Size @ ~18 KB |
| ----- | ------- | ------------- |
| 11–14 | ~90     | ~2 MB         |
| 15    | ~250    | ~5 MB         |
| 16    | ~1 000  | ~18 MB        |
| 17    | ~4 000  | ~72 MB        |
| 18    | ~16 000 | ~290 MB       |

**Recommendation:** `z11–z16` ≈ **25 MB** — poora box, gali-level tak, aur itna
chhota ki APK ke andar bhi aa jaye (offline) ya R2 se serve ho.

```bash
# 1. data (ODbL extract, Rajasthan)
#    geofabrik.de/asia/india/rajasthan  → rajshthan-latest.osm.pbf (~60 MB)

# 2. tiles (do me se ek)
#    a) raster, Leaflet-compatible — tilemaker
tilemaker --input rajasthan.osm.pbf --output zaffmap.mbtiles \
          --config config-makrana.json --process process.lua
#    b) vector — planetiler → PMTiles (MapLibre chahiye, native module = naya APK)

# 3. sirf box ke tiles (mbtiles se)
node scripts/zaffmap-extract.mjs --bbox 26.955,74.615,27.095,74.80 --maxzoom 16

# 4. host (R2 + Cloudflare cache; egress free)
#    r2://zaffmap/tiles/{z}/{x}/{y}.png
#    EXPO_PUBLIC_ZAFFMAP_TILE_URL="https://zaffmap.zaff-it.com/{z}/{x}/{y}.png"
```

**Ab kya taiyaar hai:** `scripts/zaffmap-extract.mjs` — bbox + zoom range se
`{z}/{x}/{y}.png` tree nikalta hai MBTiles se (TMS row ka XYZ flip isi me hai),
`--plan` se count/size batata hai, `--upload` se tiles ko **R2 ke S3 API par
SigV4-signed PUT** karta hai (`scripts/lib/r2-s3.mjs`: wrangler/SDK ki zaroorat
nahi, 4 parallel, sirf transport error aur 5xx par retry), aur phir usi bucket ko
**verify** karta hai (`scripts/lib/tiles-verify.mjs`). Uski maths, signature aur
verifier `apps/mobile/__tests__/zaffmap-tiles.test.ts` +
`__tests__/zaffmap-verify.test.ts` me pinned hain (11 checks: canonical request,
key escaping, sampling, PNG magic, 403, galat content-type, 200-with-XML).

```bash
# upload + auto-verify (keys chahiye)
R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… \
R2_ENDPOINT=https://<account>.r2.cloudflarestorage.com \
node scripts/zaffmap-extract.mjs --bbox 26.955,74.615,27.095,74.80 \
  --maxzoom 16 --mbtiles zaffmap.mbtiles --out out/tiles --upload \
  --tile-url "https://zaffmap.zaff-it.com/{z}/{x}/{y}.png"

# sirf verify — koi key nahi, koi upload nahi (bucket public URL se check)
node scripts/zaffmap-extract.mjs --bbox … --verify \
  --tile-url "https://zaffmap.zaff-it.com/{z}/{x}/{y}.png"
```

Verify har zoom se 3 tiles (pehla, beech, aakhri — jahan transposed axis aur
boundary off-by-one pakde jaate hain) uthata hai, aur fail hota hai jab: HTTP ≠
200, body PNG nahi hai (browser 200 ke saath XML error bhi deta hai), content-type
image/* nahi hai, ya file 100 B se chhoti hai. `cache-control` missing ho to
sirf warning (bill ka issue, map ka nahi). Koi bhi failure → exit 1.

**Bina keys ke:** `--upload` exit 1 deta hai aur likhta hai ki kya ready hai aur
kahan token banega — "uploaded" jhooth kabhi nahi. Verify ke liye keys ki zaroorat
hi nahi (public URL kaafi hai).

**Ab bhi nahi hai:** R2 bucket (keys `docs/LAUNCH_KEYS.md` §C item 7), tilemaker ka
`config-makrana.json`/`process.lua`, aur tiles ko APK me bundling karna. Yani code
poora hai, par **asli tiles abhi upload nahi hue** — keys milne par upar wala
command chalana hoga.

### Offline (Level 2+)

Tiles APK me daalne se map bina internet chalta hai — Makrana me ye asli fayda hai
(hilly/weak signal lanes). Cost: +25 MB APK, aur tile URL `file://` ya bundled
asset scheme par jaata hai. Tab credit strip hi attribution rehti hai, isliye wo
strip kabhi remove nahi honi chahiye.

### Routing / turn-by-turn

Aaj route **seedhi dashed line** hai (dono ends pata hain, road nahi). Asli
road-following ke liye ya (a) OSRM self-host (Rajasthan extract se, ~1 GB RAM,
400 MB disk), ya (b) kisi provider ka directions API. Rider ke liye "Navigate"
button abhi phone ke Google Maps par handoff karta hai — ye jaan-boojh kar hai:
30 km/h par ek haath se chalane wala turn-by-turn asli navigator se le, WebView se
nahi.

### Geocoding

`geocode-makrana` edge function already hai (address → lat/lng). Uske bharose hi
pins lagte hain; house-number level accuracy ke liye survey chahiye.

---

## 4. Kya badla (is round me)

| Change                                                                        | File                                                                         |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Naya ZAFFMAP module (config + page + component)                               | `apps/mobile/src/features/map/{zaffMapConfig.ts,zaffMapHtml.ts,ZaffMap.tsx}` |
| Purana `features/rider/mapHtml.ts` hata, `LiveRouteMap` ab ZAFFMAP ka wrapper | `apps/mobile/src/features/rider/components/LiveRouteMap.tsx`                 |
| Bottom strip: ZAFFMAP + credit + region; Leaflet ka attribution control band  | `zaffMapHtml.ts`                                                             |
| Makrana–Borawar bounds + zoom 11–18                                           | `zaffMapConfig.ts`                                                           |
| Rider ka apna dot (GPS se)                                                    | `useRiderPosition.ts`, `RiderTasksScreen.tsx`                                |
| 18 tests (brand, credit, bounds, tile switch, CSP, escaping, `0,0`)           | `apps/mobile/__tests__/zaff-map.test.ts`                                     |
| Compact card + town labels (`towns`, `compact`)                               | `zaffMapHtml.ts`, `ZaffMap.tsx`                                              |
| Live preview generator                                                        | `scripts/gen-zaffmap-preview.mjs` → `docs/zaffmap-preview.html`              |

---

## 5. Jo abhi bhi missing hai (honest list)

1. **`rider_locations` me kuch bhi write nahi hota.** Rider ka dot app me dikhta
   hai, server ko pata nahi chalta. Customer tracking aur admin Radar dono us
   table se padhte hain — ek RPC (`rider_report_location`) + migration chahiye.
2. **Apne tiles nahi hain** — sirf switch ready hai. Pipeline §3 me hai; R2 keys
   ke bina start nahi hota.
3. **Road-following route nahi** — seedhi line.
4. **Offline bundle nahi.**
5. Leaflet abhi CDN se aata hai; 100% self-contained ke liye use bhi bundle karna
   hoga (chhota kaam, ~140 KB).
