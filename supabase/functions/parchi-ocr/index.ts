// parchi-ocr — Handwritten parchi / receipt → shopping-list items (Hindi, English, Hinglish).
// Engine: Gemini 3.5 Flash-Lite vision by default (free tier, 500 requests/day,
// GEMINI_API_KEY edge secret, already provisioned for zaffy-ai-assistant), with
// Gemini 3.8 Flash as a fallback. `gemini-2.0-flash` left the free tier in June
// 2026, so the old default was a paid or failing call. Override with
// GEMINI_OCR_MODEL / GEMINI_OCR_FALLBACK_MODEL if Google retires an ID.
//
// Fallback: Cloudflare Workers AI vision (free neurons pool, same account/token
// the assistant already uses: CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_AI_TOKEN).
// When Gemini's daily quota is gone (429), a retired model ID (404), or the key
// is missing, the scan still completes on Cloudflare instead of stopping.
// Override the Cloudflare model list with CLOUDFLARE_OCR_MODELS (comma-separated).
//
// Auth: caller Supabase JWT (verified via auth.getUser — service role never leaves server).
// Input: { image_base64: string, mime: 'image/jpeg' | 'image/png' }  (<= ~4MB base64)
// Output: { ok, items: [{ name, qty }], provider }
//
// NOTE: sandbox cannot reach supabase.co/generativelanguage (egress policy) — runtime
// smoke-test happens from the app (user browser → edge). Code follows cart-preview
// auth pattern exactly.

import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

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

const PROMPT = `You are the OCR engine for Zaff-It, a Makrana (Rajasthan) grocery app.
Extract the shopping list from this image: it may be a handwritten "parchi", a printed
receipt, or a WhatsApp chat screenshot. Language can be Hindi (देवनागरी), English,
Hinglish (Hindi words in Latin script), or a mix.

Rules:
- Return ONLY JSON: {"items":[{"name":"<item as written or best transliteration>","qty":<number>}]}
- qty: visible quantity, else 1. Clamp 1-50.
- Max 40 items. Skip shop headers, totals, phone numbers, greetings.
- Keep the original script for names (दूध stays दूध); add a short English/Hinglish hint
  in brackets only when the word alone would be ambiguous.
- If nothing readable: {"items":[]}`;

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
    return jsonError(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }

  let body: { image_base64?: string; mime?: string };
  try {
    body = await req.json();
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  // SECURITY_W18: per-user rate limit — Gemini OCR calls cost money; a
  // logged-in user is capped at 10 scans/minute (check_rate_limit, DB
  // authoritative).
  const adminEarly = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  // SECURITY_W18r4: fail-CLOSED — request proceeds ONLY on an explicit true;
  // RPC error => 503 (no admission record, no paid Gemini call).
  const { data: ocrAllowed, error: ocrRlErr } = await adminEarly.rpc('check_rate_limit', {
    p_key: `parchi:${authData.user.id}`,
    p_max: 10,
    p_window_sec: 60,
  });
  if (ocrRlErr) {
    return jsonError(503, 'RATE_LIMIT_UNAVAILABLE', 'Rate limiter unreachable — thodi der baad try karein', requestId);
  }
  if (ocrAllowed !== true) {
    return jsonError(429, 'RATE_LIMITED', 'Bahut zyada scans — 1 minute baad try karein', requestId);
  }
  const b64 = (body.image_base64 ?? '').replace(/^data:[^;]+;base64,/, '');
  const mime = body.mime === 'image/png' ? 'image/png' : 'image/jpeg';
  if (b64.length < 100 || b64.length > 5_600_000) {
    return jsonError(400, 'IMAGE_TOO_LARGE', 'Image must be between ~100B and 4MB base64', requestId);
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const cfAccount = Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
  const cfToken = Deno.env.get('CLOUDFLARE_AI_TOKEN');
  const hasCloudflare = Boolean(cfAccount && cfToken);
  if (!geminiKey && !hasCloudflare) {
    return jsonError(503, 'OCR_UNAVAILABLE', 'OCR engine not configured', requestId);
  }

  let text = '';
  let usedModel = '';
  let lastUpstreamError = '';

  /* 1. Gemini (primary): free Flash-Lite, then Flash. */
  if (geminiKey) {
    const geminiModels = [
      Deno.env.get('GEMINI_OCR_MODEL') ?? 'gemini-3.5-flash-lite',
      Deno.env.get('GEMINI_OCR_FALLBACK_MODEL') ?? 'gemini-3.8-flash',
    ].filter((m, i, arr) => m && arr.indexOf(m) === i);

    for (const model of geminiModels) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-goog-api-key': geminiKey },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: PROMPT },
                    { inline_data: { mime_type: mime, data: b64 } },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.1,
                maxOutputTokens: 2048,
                responseMimeType: 'application/json',
              },
            }),
          },
        );
        if (resp.ok) {
          const json = (await resp.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const got = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
          if (got) {
            text = got;
            usedModel = model;
            break;
          }
          lastUpstreamError = `Gemini ${model} empty response`;
          break;
        }
        const t = await resp.text();
        lastUpstreamError = `Gemini ${model} ${resp.status}: ${t.slice(0, 200)}`;
        /* 404 = retired model ID; 429 = quota. Try the next free model. A bad
         * key (400/403) will fail on every Gemini model, so move to Cloudflare
         * instead of giving up. */
        if (resp.status === 404 || resp.status === 429 || resp.status >= 500) continue;
        break;
      } catch (e) {
        lastUpstreamError = String(e).slice(0, 300);
        continue;
      }
    }
  }

  /* 2. Cloudflare Workers AI vision fallback: Gemini quota gone or key dead. */
  if (!text && hasCloudflare) {
    const cfModels = (
      Deno.env.get('CLOUDFLARE_OCR_MODELS') ??
      '@cf/qwen/qwen3.8-27b,@cf/meta/llama-3.2-11b-vision-instruct'
    )
      .split(',')
      .map((m) => m.trim())
      .filter((m, i, arr) => m && arr.indexOf(m) === i);

    for (const model of cfModels) {
      try {
        const resp = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/v1/chat/completions`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cfToken}`,
            },
            body: JSON.stringify({
              model,
              temperature: 0.1,
              max_tokens: 2048,
              messages: [
                {
                  role: 'user',
                  content: [
                    { type: 'text', text: PROMPT },
                    { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } },
                  ],
                },
              ],
            }),
          },
        );
        if (resp.ok) {
          const json = (await resp.json()) as {
            choices?: Array<{ message?: { content?: unknown } }>;
          };
          const raw = json.choices?.[0]?.message?.content;
          const got =
            typeof raw === 'string'
              ? raw
              : Array.isArray(raw)
                ? raw
                    .map((part) => (part && typeof part === 'object' ? String((part as { text?: unknown }).text ?? '') : ''))
                    .join('')
                : '';
          if (got) {
            text = got;
            usedModel = `cloudflare:${model}`;
            break;
          }
          lastUpstreamError = `Cloudflare ${model} empty response`;
          break;
        }
        const t = await resp.text();
        lastUpstreamError = `Cloudflare ${model} ${resp.status}: ${t.slice(0, 200)}`;
        if (resp.status === 404 || resp.status === 429 || resp.status >= 500) continue;
        break;
      } catch (e) {
        lastUpstreamError = String(e).slice(0, 300);
        continue;
      }
    }
  }

  if (!text) {
    return jsonError(502, 'OCR_UPSTREAM', lastUpstreamError || 'all OCR models failed', requestId);
  }

  let items: Array<{ name: string; qty: number }> = [];
  try {
    /* Models sometimes wrap JSON in a code fence — strip it before parsing. */
    let raw = text.trim();
    const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) raw = fence[1].trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start !== -1 && end > start) raw = raw.slice(start, end + 1);
    const parsed = JSON.parse(raw) as { items?: Array<{ name?: unknown; qty?: unknown }> };
    items = (parsed.items ?? [])
      .map((it) => ({
        name: String(it.name ?? '').trim().slice(0, 80),
        qty: Math.max(1, Math.min(50, Math.round(Number(it.qty) || 1))),
      }))
      .filter((it) => it.name.length > 0)
      .slice(0, 40);
  } catch {
    return jsonError(502, 'OCR_PARSE', 'Could not parse OCR response', requestId);
  }

  return new Response(
    JSON.stringify({ ok: true, items, provider: usedModel, request_id: requestId }),
    { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
});
