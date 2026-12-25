// pack-specs — the back of a pack, photographed once, read once, printed for every
// shop and every customer afterwards.
//
// The problem this closes: the product page draws Shelf Life / Origin / Storage /
// Allergy note / Nutrition, and the catalogue holds those for 16 SKUs because a human
// transcribed 16 packs. No human will transcribe 900. A photo of the back of the pack
// is the only artefact that scales — it is what the seller already has in their hand —
// and a vision model can transcribe it.
//
// The danger is the same as the value: a model asked "what is the shelf life" will
// answer even when the photo is a smudge. So the model's reply goes through
// `_shared/packSpecs.ts`, which is allowed to *drop* a field and never to invent one:
// no category defaults, no "typical for dairy", a 14-digit rule for the FSSAI number,
// a duration required in the shelf-life line. Whatever survives is written once with
// its source (`PACK_PHOTO`) and the day it was read.
//
// Auth and money: caller must be signed in *and* hold the `merchant` or `admin` role,
// and the per-user rate limit is checked in the database before any paid call — the
// same two guards `parchi-ocr` uses, for the same reasons.
//
// Input:  { product_id: string, image_base64: string, mime?: 'image/jpeg' | 'image/png' | 'image/webp' }
// Output: { ok, saved: string[], refused: [{field, reason}], specs }
//
// Nothing here can price, stock, refund or route. It writes facts about a product and
// nothing else.

import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

import { PACK_SPECS_PROMPT, parsePackSpecs } from '../_shared/packSpecs.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const jsonError = (status: number, code: string, message: string, requestId: string) =>
  new Response(JSON.stringify({ ok: false, error: code, message, request_id: requestId }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });

const GEMINI_MODEL = 'gemini-2.0-flash';

Deno.serve(async (req: Request) => {
  const requestId = crypto.randomUUID().slice(0, 8);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonError(405, 'METHOD_NOT_ALLOWED', 'POST only', requestId);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) {
    return jsonError(401, 'UNAUTHORIZED', 'Please sign in again.', requestId);
  }
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const { data: roleRows } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', authData.user.id);
  const allowed = (roleRows ?? []).some((r: { role: string }) =>
    ['merchant', 'admin'].includes(r.role),
  );
  if (!allowed) {
    return jsonError(403, 'FORBIDDEN', 'Only a seller can send pack details.', requestId);
  }

  let body: { product_id?: string; image_base64?: string; mime?: string };
  try {
    body = await req.json();
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  const productId = (body.product_id ?? '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(productId)) {
    return jsonError(400, 'VALIDATION_ERROR', 'product_id is required', requestId);
  }

  /*
   * Row 39: holding the merchant role is not enough — the caller must sell
   * THIS product. Products are shared catalogue rows, so without this check
   * any merchant could overwrite another shop's allergen/nutrition text via
   * the service-role update below. Checked before the rate limiter and the
   * paid vision call. Admins may enrich any product.
   */
  const isAdminCaller = (roleRows ?? []).some((r: { role: string }) => r.role === 'admin');
  if (!isAdminCaller) {
    const { data: myMerchants } = await admin
      .from('merchants')
      .select('id')
      .eq('owner_user_id', authData.user.id);
    const myMerchantIds = ((myMerchants ?? []) as { id: string }[]).map((m) => m.id);
    let ownsProduct = false;
    if (myMerchantIds.length > 0) {
      const { data: myStores } = await admin
        .from('stores')
        .select('id')
        .in('merchant_id', myMerchantIds);
      const myStoreIds = ((myStores ?? []) as { id: string }[]).map((s) => s.id);
      if (myStoreIds.length > 0) {
        const { data: shelf } = await admin
          .from('store_products')
          .select('id')
          .eq('product_id', productId)
          .in('store_id', myStoreIds)
          .limit(1);
        ownsProduct = (shelf ?? []).length > 0;
      }
    }
    if (!ownsProduct) {
      return jsonError(
        403,
        'NOT_YOUR_PRODUCT',
        'You can only send pack details for a product your shop sells.',
        requestId,
      );
    }
  }

  const { data: limited, error: rlErr } = await admin.rpc('check_rate_limit', {
    p_key: `pack-specs:${authData.user.id}`,
    p_max: 6,
    p_window_sec: 60,
  });
  if (rlErr) {
    return jsonError(503, 'RATE_LIMIT_UNAVAILABLE', 'Please try again in a moment.', requestId);
  }
  if (limited !== true) {
    return jsonError(
      429,
      'RATE_LIMITED',
      'Too many photos at once — try again in a minute.',
      requestId,
    );
  }

  const b64 = (body.image_base64 ?? '').replace(/^data:[^;]+;base64,/, '');
  const mime = ['image/jpeg', 'image/png', 'image/webp'].includes(body.mime ?? '')
    ? (body.mime as string)
    : 'image/jpeg';
  if (b64.length < 100 || b64.length > 5_600_000) {
    return jsonError(400, 'IMAGE_SIZE', 'The photo must be between a moment and 4 MB.', requestId);
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiKey) {
    return jsonError(503, 'UNAVAILABLE', 'Photo reading is not switched on yet.', requestId);
  }

  let reply: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: PACK_SPECS_PROMPT }, { inline_data: { mime_type: mime, data: b64 } }],
            },
          ],
          generationConfig: {
            /* Zero temperature: this is transcription, and the same photo should
             * produce the same rows tomorrow. */
            temperature: 0,
            maxOutputTokens: 2048,
            responseMimeType: 'application/json',
          },
        }),
      },
    );
    if (!resp.ok) {
      return jsonError(502, 'UPSTREAM', `Could not read the photo (${resp.status}).`, requestId);
    }
    reply = await resp.json();
  } catch {
    return jsonError(502, 'UPSTREAM', 'Could not reach the reader. Please try again.', requestId);
  }

  const text = reply.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  const parsed = parsePackSpecs(text);
  if (!parsed.ok) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'NOT_READABLE',
        message:
          'We could not read that photo — please retake it with the back of the pack flat and lit.',
        refused: parsed.refused,
        request_id: requestId,
      }),
      { status: 422, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
    );
  }

  /*
   * Only the columns we hold, and only when the pack actually said something. A
   * `null` in `parsed.specs` means "not read", and writing it would erase a fact a
   * human typed in earlier — so nulls are skipped, not written.
   */
  const patch: Record<string, unknown> = {
    enrichment_source: 'PACK_PHOTO',
    enriched_at: new Date().toISOString(),
  };
  const saved: string[] = [];
  const fieldMap: Record<keyof typeof parsed.specs, string> = {
    country_of_origin: 'origin',
    shelf_life_text: 'shelf_life_text',
    storage_text: 'storage_note',
    packaging_type: 'pack_type',
    fssai_license: 'fssai_license',
    allergens: 'allergens',
    is_veg: 'is_veg',
    nutrition: 'nutrition',
  };
  for (const [key, column] of Object.entries(fieldMap)) {
    const value = parsed.specs[key as keyof typeof parsed.specs];
    if (value === null || value === undefined) continue;
    patch[column] = value;
    saved.push(column);
  }

  const { error: writeErr } = await admin.from('products').update(patch).eq('id', productId);
  if (writeErr) {
    return jsonError(500, 'WRITE_FAILED', 'Could not save the pack details.', requestId);
  }

  return new Response(
    JSON.stringify({
      ok: true,
      saved,
      refused: parsed.refused,
      specs: parsed.specs,
      request_id: requestId,
    }),
    { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
});
