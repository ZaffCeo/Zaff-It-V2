// sku-image-ingest — the only door into the `sku-images` bucket that a runner
// can open without holding a key.
//
// The problem this solves: the pipeline produces WebP on a GitHub runner, the
// bucket accepts writes only from the service role, and a service-role key must
// not live in a workflow that runs on every dispatch (nor does this repository's
// automation have the rights to install a secret at all). So the runner proves
// who it is instead of carrying a password: it presents the OIDC token that
// GitHub mints for the job, this function verifies that token against GitHub's
// published keys, and only then writes the bytes out of its own environment —
// which already holds SUPABASE_SERVICE_ROLE_KEY as a platform secret.
//
// What it refuses: any caller that is not this repository on `main`, any object
// key that is not `skus/<sku>/<sku>[_<size>]_v<n>.webp`, anything that is not a
// WebP, anything over the bucket's 2 MB limit, and any request whose signature
// does not check out. It writes, it never deletes and never lists.
//
// Deploy: supabase functions deploy sku-image-ingest --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5";

const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "zaff-sku-ingest";
const REPOSITORY = "ZaffCeo/Zaff-It-V2";
const REF = "refs/heads/main";
const BUCKET = "sku-images";
const MAX_OBJECT_BYTES = 2 * 1024 * 1024;
const MAX_OBJECTS_PER_CALL = 60;
const KEY_PATTERN = /^skus\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+(_\d+)?_v\d+\.webp$/;

const JWKS = createRemoteJWKSet(new URL(`${GITHUB_ISSUER}/.well-known/jwks`));

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function looksLikeWebp(bytes: Uint8Array): boolean {
  // RIFF....WEBP
  return (
    bytes.length > 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  );
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return reply({ error: "missing OIDC token" }, 401);

  let claims: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, JWKS, { issuer: GITHUB_ISSUER, audience: AUDIENCE });
    claims = verified.payload as Record<string, unknown>;
  } catch (error) {
    // The message is returned deliberately: a rejected token has to be
    // diagnosable from the workflow's one-line annotation, or the next hour goes
    // into guessing which claim was wrong.
    return reply({ error: "token rejected", detail: String(error) }, 401);
  }

  if (claims.repository !== REPOSITORY) {
    return reply({ error: "wrong repository", got: claims.repository }, 403);
  }
  if (claims.ref !== REF) {
    return reply({ error: "wrong ref", got: claims.ref }, 403);
  }

  let payload: { objects?: Array<{ key?: string; webpBase64?: string }> };
  try {
    payload = await req.json();
  } catch {
    return reply({ error: "body is not JSON" }, 400);
  }

  const objects = Array.isArray(payload.objects) ? payload.objects : [];
  if (objects.length === 0) return reply({ error: "no objects" }, 400);
  if (objects.length > MAX_OBJECTS_PER_CALL) {
    return reply({ error: `at most ${MAX_OBJECTS_PER_CALL} objects per call` }, 413);
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );

  const stored: string[] = [];
  const failed: Array<{ key: string; error: string }> = [];

  for (const object of objects) {
    const key = String(object.key ?? "");
    if (!KEY_PATTERN.test(key)) {
      failed.push({ key, error: "key does not match skus/<sku>/<sku>_v<n>.webp" });
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = base64ToBytes(String(object.webpBase64 ?? ""));
    } catch (error) {
      failed.push({ key, error: `bad base64: ${String(error)}` });
      continue;
    }
    if (bytes.length > MAX_OBJECT_BYTES) {
      failed.push({ key, error: `object is ${bytes.length} bytes, over the 2 MB bucket limit` });
      continue;
    }
    if (!looksLikeWebp(bytes)) {
      failed.push({ key, error: "not a WebP" });
      continue;
    }

    const { error } = await admin.storage.from(BUCKET).upload(key, bytes, {
      contentType: "image/webp",
      cacheControl: "31536000",
      upsert: true,
    });
    if (error) failed.push({ key, error: error.message });
    else stored.push(key);
  }

  return reply({ stored, failed, storedCount: stored.length, failedCount: failed.length },
    failed.length === 0 ? 200 : 207);
});
