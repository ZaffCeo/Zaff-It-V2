/**
 * Structured logs for the Edge Functions.
 *
 * `supabase functions logs` is the only place production says what happened, and
 * until now it said it in whatever shape each function felt like — some
 * `console.error('razorpay order retry failed', JSON.stringify({...}))`, some a
 * bare `console.log(err)`. Chasing the four orphaned `created` razorpay payments
 * showed what that costs: a line could not be grouped by request, so the
 * payment row, the order row and the failure could not be put in one story.
 *
 * One JSON object per line, always carrying `ts`, `level`, `fn`, `msg`,
 * `request_id` and `ms`. `request_id` is the same id the customer's error body
 * carries (`jsonError(..., requestId)`), which is what makes "order 812 failed
 * at 14:02" answerable from the log viewer alone.
 *
 * Two rules are enforced here rather than remembered:
 *
 *   1. A value under a sensitive key never reaches the log. An edge function's
 *      log line is readable by every project member, and a phone number or an
 *      address is personal data — a `console.error(JSON.stringify(body))` in a
 *      payment path is one careless commit away from leaking both.
 *   2. Logging never throws. A `toString` that explodes on a circular object
 *      must not turn a successful checkout into a 500.
 *
 * This module is deliberately free of Deno APIs so `node --test` can pin it
 * (`apps/mobile/__tests__/edge-log.test.ts`) — the same rule the rest of
 * `_shared` follows.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogFields = Record<string, unknown>;

export interface Logger {
  /** The id echoed in the response body, so a customer's error is findable. */
  readonly requestId: string;
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  /** Same logger with fields merged into every line (e.g. `orderId`). */
  child(fields: LogFields): Logger;
}

export interface LoggerOptions {
  fn: string;
  requestId?: string;
  /** Raw auth id. Only a short hash of it is ever written. */
  userId?: string | null;
  fields?: LogFields;
  level?: LogLevel;
  /** Test seam. Defaults to one `console.log` per line. */
  sink?: (line: string) => void;
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const MAX_STRING = 300;
const MAX_DEPTH = 3;
const MAX_ARRAY = 20;

const REDACTED = '[redacted]';

/** Keys whose value is personal data or a credential, whatever it looks like. */
const SENSITIVE_KEY =
  /^(address|address_line\d?|line\d|lat|lng|lon|latitude|longitude|phone|mobile|email|otp|token|secret|password|passcode|authorization|apikey|api_key|cookie|cvv|card|card_number|upi|vpa|ifsc|account_number|pan|aadhaar)$/i;

/** ...and the same idea for compound names (`razorpay_key_secret`, `authToken`). */
const SENSITIVE_PART = /(token|secret|passw|authorization|api[-_]?key|cookie)/i;

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;
/** Indian mobile numbers, with or without +91, not glued to other digits. */
const PHONE = /(?<!\d)(?:\+?91[-\s]?)?[6-9]\d{9}(?!\d)/g;

function env(name: string): string | undefined {
  const g = globalThis as {
    Deno?: { env: { get(k: string): string | undefined } };
    process?: { env: Record<string, string | undefined> };
  };
  try {
    return g.Deno?.env?.get(name) ?? g.process?.env?.[name];
  } catch {
    return undefined;
  }
}

/** `req_ab12cd34ef56` — short enough to read out on a phone call. */
export function newRequestId(prefix = 'req'): string {
  const uuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.();
  const tail = uuid
    ? uuid.replace(/-/g, '').slice(0, 12)
    : Math.random().toString(16).slice(2).padEnd(12, '0').slice(0, 12);
  return `${prefix}_${tail}`;
}

/**
 * djb2 over the auth id, 8 hex chars. Not a security boundary — the point is
 * that the same customer's lines group together without the log holding an id
 * that can be replayed into an API call.
 */
export function hashId(id: string): string {
  let h = 5381;
  for (let i = 0; i < id.length; i += 1) h = ((h << 5) + h + id.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16).padStart(8, '0');
}

function scrubString(value: string): string {
  const clean = value.replace(EMAIL, REDACTED).replace(PHONE, REDACTED);
  return clean.length > MAX_STRING ? `${clean.slice(0, MAX_STRING)}…` : clean;
}

function errorShape(err: unknown): LogFields {
  if (!(err instanceof Error)) return { err: scrubString(String(err)) };
  const out: LogFields = { err: scrubString(`${err.name}: ${err.message}`) };
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string') out.err_code = code;
  if (err.stack) out.stack = scrubString(err.stack.split('\n').slice(0, 4).join(' | '));
  return out;
}

function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function') return '[fn]';
  if (value instanceof Date) return value.toISOString();
  /* An Error in a field becomes one readable string; the stack is added only by
   * `withRequestLog`, where it is the line's whole point. */
  if (value instanceof Error) return errorShape(value).err;
  if (depth >= MAX_DEPTH) return '[deep]';
  if (Array.isArray(value)) {
    const head = value.slice(0, MAX_ARRAY).map((v) => redact(v, depth + 1));
    return value.length > MAX_ARRAY ? [...head, `[+${value.length - MAX_ARRAY}]`] : head;
  }
  if (typeof value === 'object') {
    const out: LogFields = {};
    const seen = new Set<unknown>();
    for (const [key, inner] of Object.entries(value as LogFields)) {
      if (seen.has(inner)) {
        out[key] = '[circular]';
        continue;
      }
      if (inner instanceof Error) {
        out[key] = errorShape(inner).err;
        continue;
      }
      if (inner && typeof inner === 'object') seen.add(inner);
      out[key] =
        SENSITIVE_KEY.test(key) || SENSITIVE_PART.test(key) ? REDACTED : redact(inner, depth + 1);
    }
    return out;
  }
  return '[unknown]';
}

function resolveLevel(explicit?: LogLevel): LogLevel {
  if (explicit) return explicit;
  const raw = (env('LOG_LEVEL') ?? '').toLowerCase();
  return raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error' ? raw : 'info';
}

export function createLogger(options: LoggerOptions): Logger {
  const level = resolveLevel(options.level);
  const threshold = LEVEL_ORDER[level];
  const sink = options.sink ?? ((line: string) => console.log(line));
  const startedAt = Date.now();
  const base: LogFields = {
    fn: options.fn,
    request_id: options.requestId ?? newRequestId(),
    ...(options.userId ? { user: hashId(options.userId) } : {}),
    ...options.fields,
  };

  const emit = (entryLevel: LogLevel, msg: string, fields?: LogFields) => {
    if (LEVEL_ORDER[entryLevel] < threshold) return;
    try {
      const record: LogFields = {
        ts: new Date().toISOString(),
        level: entryLevel,
        ...base,
        msg,
        ms: Date.now() - startedAt,
        ...((fields ? redact(fields) : {}) as LogFields),
      };
      sink(JSON.stringify(record));
    } catch {
      /* A log line is never worth failing a request over. */
    }
  };

  return {
    requestId: String(base.request_id),
    debug: (msg, fields) => emit('debug', msg, fields),
    info: (msg, fields) => emit('info', msg, fields),
    warn: (msg, fields) => emit('warn', msg, fields),
    error: (msg, fields) => emit('error', msg, fields),
    child: (fields) =>
      createLogger({ ...options, level, fields: { ...options.fields, ...fields } }),
  };
}

/**
 * Wraps a `Deno.serve` handler so every request produces exactly one completion
 * line (`msg: "request"`, with `status` and `ms`) and an unhandled throw is
 * logged before it becomes the platform's 500.
 *
 * The handler receives the logger, which carries the request id — the same one
 * `jsonError` puts in the response body.
 */
export function withRequestLog(
  fn: string,
  handler: (req: Request, log: Logger) => Promise<Response> | Response,
  options: Pick<LoggerOptions, 'level' | 'sink'> = {},
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    const header = req.headers.get('x-request-id')?.trim() ?? '';
    const requestId = /^[\w-]{6,64}$/.test(header) ? header : newRequestId();
    const log = createLogger({ fn, requestId, ...options });
    let route = '';
    try {
      const url = new URL(req.url);
      route = url.pathname;
    } catch {
      route = '';
    }
    try {
      const res = await handler(req, log);
      log.info('request', { status: res.status, method: req.method, route });
      return res;
    } catch (err) {
      log.error('unhandled', { method: req.method, route, ...errorShape(err) });
      throw err;
    }
  };
}
