# Doosra zone banana (Borawar, ya koi bhi)

Ek naya shehar = ek naya `service_zones` row. Migration likhne ki zaroorat nahi —
`admin_upsert_zone()` (161, case-fix 162) hai, aur wahi ek darwaza hai.

## Founder se jo numbers chahiye

Ye **product decisions** hain, code inhe guess nahi karta:

| Field                           | Kya                         | Note                                    |
| ------------------------------- | --------------------------- | --------------------------------------- |
| `code`                          | `BWR-TOWN` jaisa identifier | unique, case-insensitive match hota hai |
| `name` / `city`                 | "Borawar Town", "Borawar"   | admin/map me dikhta hai                 |
| `center_lat`, `center_lng`      | Borawar ka centre           | radius isi se naapa jaata hai           |
| `radius_meters`                 | 500 – 50000                 | delivery ka daayra                      |
| `base_delivery_fee_paise`       | naye zone par **zaroori**   | paise me (₹25 = 2500)                   |
| `free_delivery_threshold_paise` | naye zone par **zaroori**   | paise me                                |

## Call

```sql
select public.admin_upsert_zone(
  p_code                       => 'BWR-TOWN',
  p_name                       => 'Borawar Town',
  p_city                       => 'Borawar',
  p_center_lat                 => 26.xxxx,
  p_center_lng                 => 75.xxxx,
  p_radius_meters              => 4000,
  p_base_delivery_fee_paise    => 2500,
  p_free_delivery_threshold_paise => 24900
);
-- { "id": …, "code": "BWR-TOWN", "created": true }
```

Dobara wahi call = update (`created: false`). `null` fee bhejne par **purana number
waisa hi rehta hai** — update se price reset nahi hoti. Naye zone par fee `null` ho
to call fail hoti hai; default me chup-chaap 2000/19900 nahi bharti.

## Jo ye call NAHI karti

- **Stores / riders move nahi karte.** `stores.service_zone_id` aur rider duty jahan
  the wahin rehte hain — unhe reassign karna alag data kaam hai.
- **Polygon** optional hai (`p_geojson_polygon`); aaj sab zones centre+radius par chalte hain.
- **Console UI** nahi hai: admin screen se seedha RPC call ho sakti hai, par form abhi
  nahi bana.

## Prod ka aaj ka sach (26 Nov 2026)

Do zone hain — `MKN-CENTRAL` (Makrana Central, 5 km, ₹20/₹199) aur `MKN-BORAWAR-IND`
(Makrana–Borawar Road & Marble Mandi, 6 km, ₹25/₹249, city **Makrana**). Borawar
**town** ka apna zone abhi nahi hai; road ka Makrana-side hissa Makrana me hi hai.

## Verify (call ke baad)

```sql
select code, name, city, radius_meters, base_delivery_fee_paise, is_active
  from public.service_zones order by code;
```
