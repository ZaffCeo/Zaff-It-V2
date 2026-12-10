import { GoogleGenAI, Type } from 'npm:@google/genai@^3.2.0';
import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^3.24.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_MODEL_ID = 'gemini-2.5-flash';
const FIELD_CONFIDENCE_THRESHOLD = 0.85;
const DOSAGE_CONFIDENCE_THRESHOLD = 0.9;

const ocrRequestSchema = z.object({
  asset_id: z.string().uuid(),
  order_id: z.string().uuid().optional(),
  locale: z.enum(['en-IN', 'hi', 'hinglish']).default('en-IN'),
});

const prescriptionSchema = {
  type: Type.OBJECT,
  properties: {
    document_type: { type: Type.STRING, description: 'prescription or parchi' },
    patient_name: {
      type: Type.OBJECT,
      properties: {
        value: { type: Type.STRING, nullable: true },
        confidence: { type: Type.NUMBER },
        is_handwriting_unclear: { type: Type.BOOLEAN },
      },
      required: ['confidence', 'is_handwriting_unclear'],
    },
    doctor_name: {
      type: Type.OBJECT,
      properties: {
        value: { type: Type.STRING, nullable: true },
        confidence: { type: Type.NUMBER },
        is_handwriting_unclear: { type: Type.BOOLEAN },
      },
      required: ['confidence', 'is_handwriting_unclear'],
    },
    clinic_or_hospital: {
      type: Type.OBJECT,
      properties: {
        value: { type: Type.STRING, nullable: true },
        confidence: { type: Type.NUMBER },
        is_handwriting_unclear: { type: Type.BOOLEAN },
      },
      required: ['confidence', 'is_handwriting_unclear'],
    },
    prescription_date: {
      type: Type.OBJECT,
      properties: {
        value: { type: Type.STRING, nullable: true },
        confidence: { type: Type.NUMBER },
        is_handwriting_unclear: { type: Type.BOOLEAN },
      },
      required: ['confidence', 'is_handwriting_unclear'],
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          item_name: { type: Type.STRING, nullable: true },
          strength: { type: Type.STRING, nullable: true },
          dosage_instruction: { type: Type.STRING, nullable: true },
          frequency: { type: Type.STRING, nullable: true },
          duration: { type: Type.STRING, nullable: true },
          quantity: { type: Type.STRING, nullable: true },
          name_confidence: { type: Type.NUMBER },
          dosage_confidence: { type: Type.NUMBER },
          is_handwriting_unclear: { type: Type.BOOLEAN },
          notes: { type: Type.STRING, nullable: true },
        },
        required: ['name_confidence', 'dosage_confidence', 'is_handwriting_unclear'],
      },
    },
    unclear_handwriting_detected: { type: Type.BOOLEAN },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    'document_type',
    'patient_name',
    'doctor_name',
    'clinic_or_hospital',
    'prescription_date',
    'items',
    'unclear_handwriting_detected',
    'warnings',
  ],
};

interface ExtractedHeaderField {
  value?: string | null;
  confidence: number;
  is_handwriting_unclear: boolean;
}

interface ExtractedItem {
  item_name?: string | null;
  strength?: string | null;
  dosage_instruction?: string | null;
  frequency?: string | null;
  duration?: string | null;
  quantity?: string | null;
  name_confidence: number;
  dosage_confidence: number;
  is_handwriting_unclear: boolean;
  notes?: string | null;
}

interface ExtractedPrescription {
  document_type: string;
  patient_name: ExtractedHeaderField;
  doctor_name: ExtractedHeaderField;
  clinic_or_hospital: ExtractedHeaderField;
  prescription_date: ExtractedHeaderField;
  items: ExtractedItem[];
  unclear_handwriting_detected: boolean;
  warnings: string[];
}

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function jsonError(status: number, code: string, message: string, requestId: string): Response {
  return jsonResponse(status, { error: { code, message, request_id: requestId } });
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function clampConfidence(val: number | undefined): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return 0;
  return Math.max(0, Math.min(1, Number(val.toFixed(4))));
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
  if (req.method !== 'POST') return jsonError(405, 'VALIDATION_ERROR', 'Method not allowed', requestId);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  const modelId = Deno.env.get('GEMINI_MODEL') ?? DEFAULT_MODEL_ID;

  if (!supabaseUrl || !anonKey || !serviceKey || !geminiApiKey) {
    return jsonError(500, 'INTERNAL_ERROR', 'Server configuration missing', requestId);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header', requestId);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) {
    return jsonError(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }

  const parsed = ocrRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid OCR request payload', requestId);
  }

  const { asset_id, order_id, locale } = parsed.data;
  const adminClient = createClient(supabaseUrl, serviceKey);

  // Verify caller role
  const { data: roleRows } = await adminClient
    .from('user_roles')
    .select('role')
    .eq('user_id', authData.user.id)
    .eq('is_active', true);

  const roles = (roleRows ?? []).map((r) => r.role as string);
  if (!roles.some((r) => ['customer', 'merchant', 'admin'].includes(r))) {
    return jsonError(403, 'FORBIDDEN', 'Insufficient role for prescription OCR', requestId);
  }

  // Fetch asset and enforce namespace + ownership/staff access
  const { data: asset, error: assetErr } = await adminClient
    .from('media_assets')
    .select('*')
    .eq('id', asset_id)
    .maybeSingle();

  if (assetErr || !asset) {
    return jsonError(404, 'NOT_FOUND', 'Media asset not found', requestId);
  }

  if (asset.namespace !== 'medical-private' && asset.namespace !== 'parchi-scan') {
    return jsonError(400, 'VALIDATION_ERROR', 'OCR is only supported for medical-private and parchi-scan namespaces', requestId);
  }

  if (asset.owner_id !== authData.user.id && !roles.includes('admin') && !roles.includes('merchant')) {
    return jsonError(403, 'FORBIDDEN', 'Not authorized to process this medical asset', requestId);
  }

  if (['quarantine', 'rejected', 'deleted', 'expired_deleted'].includes(asset.status)) {
    return jsonError(409, 'INVALID_STATE', `Asset in ${asset.status} status must be confirmed before OCR`, requestId);
  }

  // Download file bytes from Supabase Private Storage
  const { data: fileBlob, error: downloadErr } = await adminClient.storage
    .from(asset.bucket)
    .download(asset.object_key);

  if (downloadErr || !fileBlob) {
    return jsonError(500, 'STORAGE_ERROR', 'Failed to download private prescription media for OCR', requestId);
  }

  const bytes = new Uint8Array(await fileBlob.arrayBuffer());
  const base64Data = uint8ArrayToBase64(bytes);

  const systemPrompt = [
    'You are a clinical & retail OCR extraction engine for Zaff Meds (medical-private) and ZAFF-IT Parchi Scan (parchi-scan).',
    'Extract visible fields accurately without guessing or fabricating illegible handwriting.',
    'If any medicine name, strength, dosage instruction, or handwriting is smudged, ambiguous, or hard to read, set is_handwriting_unclear=true and lower the confidence score below 0.70.',
    'Never auto-confirm or invent medical dosage instructions. Output strictly valid JSON matching the schema.',
    `Locale context: ${locale}.`,
  ].join(' ');

  const ai = new GoogleGenAI({ apiKey: geminiApiKey });
  let extracted: ExtractedPrescription;
  try {
    const response = await ai.models.generateContent({
      model: modelId,
      contents: [
        {
          role: 'user',
          parts: [
            { text: systemPrompt },
            {
              inlineData: {
                mimeType: asset.mime_type,
                data: base64Data,
              },
            },
          ],
        },
      ],
      config: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: prescriptionSchema,
      },
    });

    const rawText = response.text ?? '';
    extracted = JSON.parse(rawText) as ExtractedPrescription;
  } catch {
    return jsonError(502, 'OCR_PROVIDER_ERROR', 'Failed to extract structured prescription fields via Gemini', requestId);
  }

  const fieldRecords: Array<{
    asset_id: string;
    order_id: string | null;
    namespace: string;
    field_name: string;
    field_group: string;
    extracted_value: string | null;
    confidence_score: number;
    is_unclear_handwriting: boolean;
    review_status: 'needs_review' | 'pending_pharmacist_review';
    model_id: string;
    raw_json: unknown;
  }> = [];

  const headerFields: Array<[string, ExtractedHeaderField]> = [
    ['patient_name', extracted.patient_name],
    ['doctor_name', extracted.doctor_name],
    ['clinic_or_hospital', extracted.clinic_or_hospital],
    ['prescription_date', extracted.prescription_date],
  ];

  let anyNeedsReview = Boolean(extracted.unclear_handwriting_detected);

  for (const [name, field] of headerFields) {
    const conf = clampConfidence(field?.confidence);
    const unclear = Boolean(field?.is_handwriting_unclear);
    const needsReview = unclear || (field?.value ? conf < FIELD_CONFIDENCE_THRESHOLD : false);
    if (needsReview) anyNeedsReview = true;

    fieldRecords.push({
      asset_id: asset.id,
      order_id: order_id ?? asset.entity_id ?? null,
      namespace: asset.namespace,
      field_name: name,
      field_group: 'header',
      extracted_value: field?.value ?? null,
      confidence_score: conf,
      is_unclear_handwriting: unclear,
      review_status: needsReview ? 'needs_review' : 'pending_pharmacist_review',
      model_id: modelId,
      raw_json: field ?? {},
    });
  }

  const items = Array.isArray(extracted.items) ? extracted.items : [];
  if (items.length === 0) {
    anyNeedsReview = true;
  }

  items.forEach((item, idx) => {
    const nameConf = clampConfidence(item.name_confidence);
    const dosageConf = clampConfidence(item.dosage_confidence);
    const unclear = Boolean(item.is_handwriting_unclear);
    const isMedical = asset.namespace === 'medical-private';

    const nameNeedsReview = unclear || nameConf < FIELD_CONFIDENCE_THRESHOLD || !item.item_name;
    const dosageNeedsReview =
      unclear ||
      dosageConf < DOSAGE_CONFIDENCE_THRESHOLD ||
      (isMedical && !item.dosage_instruction && !item.frequency);

    if (nameNeedsReview || dosageNeedsReview) {
      anyNeedsReview = true;
    }

    fieldRecords.push({
      asset_id: asset.id,
      order_id: order_id ?? asset.entity_id ?? null,
      namespace: asset.namespace,
      field_name: `item_${idx + 1}_name`,
      field_group: 'line_item',
      extracted_value: [item.item_name, item.strength].filter(Boolean).join(' ') || null,
      confidence_score: nameConf,
      is_unclear_handwriting: unclear,
      review_status: nameNeedsReview ? 'needs_review' : 'pending_pharmacist_review',
      model_id: modelId,
      raw_json: item,
    });

    fieldRecords.push({
      asset_id: asset.id,
      order_id: order_id ?? asset.entity_id ?? null,
      namespace: asset.namespace,
      field_name: `item_${idx + 1}_dosage`,
      field_group: 'dosage_instruction',
      extracted_value: [item.dosage_instruction, item.frequency, item.duration, item.quantity].filter(Boolean).join(' | ') || null,
      confidence_score: dosageConf,
      is_unclear_handwriting: unclear,
      review_status: dosageNeedsReview ? 'needs_review' : 'pending_pharmacist_review',
      model_id: modelId,
      raw_json: item,
    });
  });

  // Replace previous OCR fields for this asset if re-run, then insert fresh per-field rows
  await adminClient.from('prescription_ocr_fields').delete().eq('asset_id', asset.id);
  const { error: insertErr } = await adminClient.from('prescription_ocr_fields').insert(fieldRecords);
  if (insertErr) {
    return jsonError(500, 'DATABASE_ERROR', 'Failed to persist prescription OCR fields', requestId);
  }

  // Never auto-confirm medical instructions: always require human/pharmacist review or mark needs_review
  const overallReviewStatus = anyNeedsReview ? 'needs_review' : 'pending_pharmacist_review';
  await adminClient
    .from('media_assets')
    .update({ status: anyNeedsReview ? 'needs_review' : 'ready' })
    .eq('id', asset.id);

  return jsonResponse(200, {
    asset_id: asset.id,
    namespace: asset.namespace,
    model: modelId,
    auto_confirmed: false,
    overall_status: overallReviewStatus,
    unclear_handwriting_detected: Boolean(extracted.unclear_handwriting_detected),
    fields_stored: fieldRecords.length,
    extracted,
  });
});
