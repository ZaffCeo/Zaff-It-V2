/**
 * S3-compatible PUT/HEAD for Cloudflare R2, signed with SigV4 — no wrangler, no
 * SDK, no dependency.
 *
 * ## Why not just shell out to `wrangler`
 *
 * The tile exporter writes ~1,400 objects for one town. `wrangler r2 object put`
 * is one process per object (minutes, and a JSON parse per call), and the
 * documented bulk path has changed shape twice. R2 speaks the S3 API, so a
 * signed `fetch` per object is *less* code than driving the CLI and it is the
 * same code the verifier uses for its HEADs — which means "uploaded" and
 * "verified" cannot disagree about the endpoint, the bucket or the key layout.
 *
 * ## What is deliberately not here
 *
 * No retries-with-backoff-on-everything, no multipart, no ACLs. A tile is 5–30 KB
 * and public: a PUT that fails is retried three times and then reported. Silent
 * retry loops are how an upload reports success it did not have.
 */
import { createHash, createHmac } from 'node:crypto';

const ALGORITHM = 'AWS4-HMAC-SHA256';
const SERVICE = 's3';

const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/**
 * Encode a key path the way S3 wants it: each segment escaped, slashes kept.
 *
 * A tile key is `11/1449/864.png`, so escaping the whole string would sign
 * `%2F` and R2 would answer 403 with no useful message. This is the single
 * most common way a hand-rolled SigV4 fails.
 */
export function encodeS3Path(key) {
  return key
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join('/');
}

/**
 * The SigV4 signing key: date → region → service → "aws4_request".
 *
 * Exported because a wrong key is invisible — the request is well-formed and the
 * server just says 403 — so a test asserts the intermediate values.
 */
export function signingKey(secretAccessKey, datestamp, region = 'auto') {
  const kDate = hmac(`AWS4${secretAccessKey}`, datestamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, SERVICE);
  return hmac(kService, 'aws4_request');
}

/**
 * Build the headers for one signed request.
 *
 * `amzDate` is injectable so the canonical-request test is deterministic: a
 * signature over `new Date()` cannot be asserted, and "it returns a string" is
 * not a test.
 */
export function signedHeaders({
  method,
  bucket,
  key = '',
  endpoint,
  accessKeyId,
  secretAccessKey,
  body = '',
  contentType,
  region = 'auto',
  amzDate = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, ''),
  payloadHash,
}) {
  const url = new URL(endpoint);
  const host = url.host;
  const datestamp = amzDate.slice(0, 8);
  const canonicalUri = `/${encodeS3Path(`${bucket}/${key}`.replace(/\/$/, ''))}`;
  const hash = payloadHash ?? sha256Hex(body);
  const headers = {
    host,
    'x-amz-content-sha256': hash,
    'x-amz-date': amzDate,
  };
  if (contentType) headers['content-type'] = contentType;

  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${String(headers[n]).trim()}\n`).join('');
  const signedHeaderNames = names.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaderNames,
    hash,
  ].join('\n');

  const scope = `${datestamp}/${region}/${SERVICE}/aws4_request`;
  const stringToSign = [ALGORITHM, amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signature = createHmac('sha256', signingKey(secretAccessKey, datestamp, region))
    .update(stringToSign)
    .digest('hex');

  return {
    url: `${endpoint.replace(/\/$/, '')}${canonicalUri}`,
    headers: {
      ...headers,
      authorization:
        `${ALGORITHM} Credential=${accessKeyId}/${scope}, ` +
        `SignedHeaders=${signedHeaderNames}, Signature=${signature}`,
      ...(contentType ? { 'content-type': contentType } : {}),
    },
    canonicalRequest,
    signature,
  };
}

/**
 * One signed request against R2.
 *
 * `fetchImpl` is a parameter because the verifier is tested with a fake: the
 * test must prove what the code does with a 403, a missing `content-type`, and a
 * truncated body — three failures that a live bucket will not produce on demand.
 */
export async function r2Request({
  method = 'PUT',
  bucket,
  key,
  endpoint,
  accessKeyId,
  secretAccessKey,
  body = '',
  contentType,
  region = 'auto',
  fetchImpl = fetch,
  timeoutMs = 20_000,
}) {
  const signed = signedHeaders({
    method,
    bucket,
    key,
    endpoint,
    accessKeyId,
    secretAccessKey,
    body,
    contentType,
    region,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(signed.url, {
      method,
      headers: signed.headers,
      body: method === 'PUT' || method === 'POST' ? body : undefined,
      signal: controller.signal,
    });
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      text: response.ok ? '' : await response.text().catch(() => ''),
      url: signed.url,
    };
  } catch (error) {
    return { ok: false, status: 0, headers: null, text: error.message, url: signed.url };
  } finally {
    clearTimeout(timer);
  }
}

/** Upload one tile, retrying only on transport errors and 5xx. */
export async function putTile({ file, key, bytes, ...rest }) {
  let last = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    last = await r2Request({
      method: 'PUT',
      key,
      body: bytes,
      contentType: 'image/png',
      ...rest,
    });
    if (last.ok) return { ok: true, attempts: attempt, key, file };
    const retriable = last.status === 0 || last.status >= 500;
    if (!retriable) break;
  }
  return { ok: false, attempts: 3, key, file, status: last?.status, error: last?.text };
}
