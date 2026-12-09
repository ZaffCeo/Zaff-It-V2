#!/usr/bin/env node
/**
 * sms-doctor — one command that asks the live SMS path what is wrong.
 *
 * WHY THIS EXISTS
 * A missing OTP has one visible symptom ("no SMS") and half a dozen causes, each
 * living in a different place: the Fast2SMS key, its permissions, its wallet, the
 * DLT route, the hook secret's shape, and the function's own signature check.
 * Diagnosing it by reading Supabase's function logs means matching timestamps by
 * hand, and the one line that names the cause is written on a different service
 * than the one that reports the failure.
 *
 * This runs the two probes that were built for exactly that, in order, and prints
 * a single verdict.
 *
 * USAGE
 *   node scripts/sms-doctor.mjs                    # read-only check
 *   node scripts/sms-doctor.mjs --send 9876543210  # also do one real send (1 SMS)
 *
 * SECRETS (environment, never arguments — an argument lands in shell history)
 *   DIAG_TOKEN        gates the read-only probe
 *   SEND_TEST_TOKEN   gates the billable send (only with --send)
 *
 * Neither token is baked in. Both live in Supabase → Edge Functions → Secrets,
 * and the values are the operator's to copy into their shell.
 */

import { pathToFileURL } from 'node:url';

const PROJECT = process.env.SUPABASE_PROJECT_REF ?? 'mglypwlmwzktxnvlomke';
const BASE = `https://${PROJECT}.supabase.co/functions/v1/send-sms-hook`;

/**
 * The probe reports facts; this turns them into the one thing to do next. Kept
 * pure and separate from the I/O so what it concludes can be read — and tested —
 * without reading the fetch code.
 */
export function verdictFor(check) {
  if (check.error === 'DIAG_TOKEN is not configured') {
    return 'The function has no DIAG_TOKEN secret — set it; secrets apply without a redeploy.';
  }
  if (check.keyPresent === false) {
    return 'FAST2SMS_API_KEY is missing from Edge secrets — every send 502s.';
  }
  if (check.dryRun === true) {
    return 'SEND_SMS_DRY_RUN is "true" — the function logs the OTP and never calls Fast2SMS. Unset it.';
  }
  if (check.hookSecretShape && check.hookSecretShape.ok === false) {
    return `SEND_SMS_HOOK_SECRET shape is wrong: ${check.hookSecretShape.hint}`;
  }
  if (check.walletStatus !== undefined && check.walletStatus !== 200) {
    return `Fast2SMS rejected the wallet request (HTTP ${check.walletStatus}) — ${
      check.upstreamMessage ?? 'no reason given'
    }`;
  }
  if (check.funded === false) {
    return 'Key is valid but the Fast2SMS wallet is empty — recharge, then retry the OTP.';
  }
  if (check.templatePresent === false && check.route === 'otp') {
    return 'Route is "otp" but no FAST2SMS_OTP_TEMPLATE is set — DLT will reject the send.';
  }
  /**
   * "Clean" must be earned, not assumed. If the edge runtime could not reach
   * Fast2SMS, `diagnostic()` still answers 200 — with an `error` and no
   * `walletStatus`/`funded`. Reading that as `funded !== false` printed
   * "configuration is clean" for a probe that never got an answer, which is the
   * same class of mistake as inventing a byte count: a confident verdict from
   * missing data. No affirmative wallet evidence → inconclusive.
   */
  if (check.error && check.walletStatus === undefined) {
    return `The probe could not reach Fast2SMS (${check.error}) — inconclusive, not clean. ${
      check.verdict ?? ''
    }`.trim();
  }
  if (
    check.keyPresent &&
    check.walletStatus === 200 &&
    check.funded !== false &&
    check.hookSecretShape?.ok
  ) {
    /**
     * Configuration can be perfect and an OTP can still fail, so this reads the
     * attempt ledger before answering. "Clean" alone would be the same mistake as
     * every other one in this file: a confident verdict from the wrong evidence.
     */
    /** @type {Array<{outcome?:string, attempted_at?:string, upstream_reason?:string}>} */
    const raw = Array.isArray(check.recentAttempts) ? check.recentAttempts : [];
    // A read failure arrives as a row-shaped object; it is not history.
    const attempts = raw.filter((a) => a && !a.error);
    const readFailed = raw.some((a) => a && a.error) || check.ledgerAvailable === false;

    /**
     * UNREADABLE HISTORY IS NOT EMPTY HISTORY.
     *
     * The ledger writes are best-effort (detached, so they can never delay an
     * SMS) and retention is seven days. A request can therefore reach the
     * function and leave no retained row, and a failed read leaves none either.
     * Concluding "Auth never invoked the hook" from that is the exact mistake this
     * file keeps having to fix: a confident verdict from missing evidence.
     */
    if (readFailed) {
      return `The attempt ledger could not be read (${check.ledgerUnavailableReason ?? 'read failed'}) — history is unavailable, not empty, so the cause stays inconclusive. Run with --send to test the delivery path directly.`;
    }
    if (attempts.length === 0) {
      return 'Configuration is valid and no attempt has been RECORDED in the last 7 days. That is not proof the hook was never called — ledger writes are best-effort by design. Run with --send to test the delivery path, and trigger one OTP to leave a row.';
    }
    const last = attempts[0];
    if (last.outcome === 'signature_failed') {
      /**
       * DO NOT NAME THE CAUSE HERE.
       *
       * The function runs with `--no-verify-jwt` and its POST path checks only the
       * webhook signature — so ANY caller that can reach the URL and sends a bad
       * signature writes this exact row. The ledger records the outcome, not the
       * sender, so a scanner or a stray curl looks identical to Auth failing to
       * authenticate. Telling the operator "your secrets differ" on that evidence
       * is how a working secret gets replaced and nothing changes.
       */
      return 'The last attempt failed SIGNATURE VERIFICATION, so Fast2SMS was never called. The row does not record who sent it — if it was Auth (i.e. a real OTP request), then Auth and the function hold different secrets: compare SEND_SMS_HOOK_SECRET with Authentication → Hooks → Send SMS. If you did not just request an OTP, this row is unsolicited traffic and says nothing about your configuration.';
    }
    if (last.outcome === 'rejected') {
      return `The last attempt was rejected by Fast2SMS: ${last.upstream_reason ?? '(no reason recorded)'}`;
    }
    if (last.outcome === 'dry_run') {
      /**
       * The row is HISTORY; the setting is NOW, and `check.dryRun === true`
       * already returned above. So reaching here means dry-run was on when that
       * attempt was made and is off now — telling the operator to unset it would
       * send them to fix something already fixed. The remedy is a fresh attempt,
       * because only a new row describes the current configuration.
       */
      return 'The last recorded attempt was a dry run, but SEND_SMS_DRY_RUN is off now — that row predates the change. Request a fresh OTP; the next row is what matters.';
    }
    if (last.outcome === 'sent') {
      /**
       * An old acceptance does not clear the CURRENT configuration. A secret can be
       * replaced after that row (shape still valid, value no longer matching Auth),
       * and a later attempt whose best-effort write failed leaves this row first.
       * So the claim is scoped to the attempt it describes, and a fresh OTP is the
       * only thing that speaks for the configuration as it stands now.
       */
      return 'The last RECORDED attempt was accepted by Fast2SMS. That describes that attempt, not the current configuration — a secret or route change since then is invisible here. If no SMS arrived for it, check Fast2SMS → Reports / Pending SMS (manual review), then DND/carrier filtering; the reliable route in India is "otp" with a DLT template. If the failure is more recent than this row, request a fresh OTP and read the new row instead.';
    }
    return `Configuration is clean. Last attempt: ${last.outcome ?? 'unknown'} — see the rows printed above.`;
  }
  return 'Could not reach a conclusion from the probe output above.';
}

const mask = (n) => `${n.slice(0, 2)}******${n.slice(-2)}`;

const getJson = async (url, headers) => {
  const res = await fetch(url, { headers });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 200) };
  }
  return { status: res.status, body };
};

/**
 * Everything below is the CLI, inside this guard so a test can import
 * `verdictFor` without firing a network call or exiting on a missing token. The
 * first version only guarded argument parsing, so an import exited 2 before a
 * single assertion ran — the guard has to cover the behaviour, not the arguments.
 */
const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const args = process.argv.slice(2);
  const sendIndex = args.indexOf('--send');
  const sendTo = sendIndex >= 0 ? args[sendIndex + 1] : null;

  if (sendIndex >= 0 && !sendTo) {
    console.error('--send needs a 10-digit number, e.g. --send 9876543210');
    process.exit(2);
  }

  const diagToken = process.env.DIAG_TOKEN?.trim();
  if (!diagToken) {
    console.error('DIAG_TOKEN is not set. Copy it from Supabase → Edge Functions → Secrets.');
    process.exit(2);
  }

  console.log(`\nsms-doctor → ${PROJECT}\n${'─'.repeat(60)}`);

  const check = await getJson(`${BASE}?check=1&token=${encodeURIComponent(diagToken)}`, {});
  console.log(`read-only probe: HTTP ${check.status}`);
  console.log(JSON.stringify(check.body, null, 2));

  if (check.status !== 200) {
    console.error(
      `\nProbe failed. ${check.status === 404 ? 'The token is wrong (404 is deliberate — it hides the route).' : ''}`,
    );
    process.exit(1);
  }

  const rawAttempts = Array.isArray(check.body.recentAttempts) ? check.body.recentAttempts : [];
  const attempts = rawAttempts.filter((a) => a && !a.error);
  if (check.body.ledgerAvailable === false) {
    console.log(
      `\nattempt ledger unavailable: ${check.body.ledgerUnavailableReason ?? 'read failed'}`,
    );
  } else if (attempts.length) {
    console.log(`\nlast ${attempts.length} OTP attempt(s):`);
    for (const a of attempts) {
      const when = a.attempted_at
        ? new Date(a.attempted_at).toISOString().replace('T', ' ').slice(0, 19)
        : '?';
      console.log(
        `  ${when}  ${String(a.outcome ?? '?').padEnd(16)} ${a.phone_masked ?? ''} ${a.route ?? ''} ${a.upstream_reason ?? ''}`.trimEnd(),
      );
    }
  } else if (check.body.ledgerAvailable !== false) {
    console.log('\nno OTP attempt recorded in the last 7 days.');
  }

  console.log(`\n▸ ${verdictFor(check.body)}`);

  if (!sendTo) {
    console.log(
      '\nNo SMS was sent. Add --send <10-digit number> to test the real delivery call.\n',
    );
    process.exit(0);
  }

  const sendToken = process.env.SEND_TEST_TOKEN?.trim();
  if (!sendToken) {
    console.error(
      '\nSEND_TEST_TOKEN is not set — the billable send needs its own credential (a header, never a query string).',
    );
    process.exit(2);
  }

  console.log(`\nsending ONE real SMS to ${mask(sendTo)} …`);
  const sent = await getJson(`${BASE}?sendTest=${encodeURIComponent(sendTo)}`, {
    'x-send-test-token': sendToken,
  });
  console.log(`send test: HTTP ${sent.status}`);
  console.log(JSON.stringify(sent.body, null, 2));

  if (sent.status !== 200) {
    console.error('\nSend test refused. 404 = wrong SEND_TEST_TOKEN, 400 = bad number.');
    process.exit(1);
  }

  if (sent.body.sent) {
    /**
     * `return: true` means Fast2SMS ACCEPTED the request, which is not the same
     * as "the carrier dropped it". An account under manual review answers
     * `return: true` with "After approval, SMS will be sent." — the message is
     * still at Fast2SMS. Naming the carrier here would send the operator off to
     * chase DND settings while the SMS waits in a review queue.
     */
    console.log('\n▸ Fast2SMS ACCEPTED the send. Acceptance is not delivery:');
    console.log('  Check Fast2SMS → Reports / Pending SMS for this number before changing config.');
    console.log('  - If it sits in Pending: the account may be under manual review ("After');
    console.log('    approval, SMS will be sent"). Message Fast2SMS support to clear it.');
    console.log('  - If it shows Delivered but no SMS arrived: DND on that number, or route "q"');
    console.log('    (free-text) filtered by the operator. Enable the "otp" route with a');
    console.log('    DLT-approved template — the only route Indian operators deliver reliably.\n');
  } else {
    console.log(`\n▸ Fast2SMS rejected the send: ${sent.body.reason ?? '(no reason returned)'}`);
    console.log("  That string is Fast2SMS's own rejection text — act on it directly.\n");
  }
}
