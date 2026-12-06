/**
 * What the Zaffy chat screen is allowed to say when a message fails.
 *
 * The bug this pins: every failure that was not a `ZaffyApiError` produced
 * "No network connection. Please check your internet." That message is a claim
 * about the customer's phone, and it was being made about a server that had
 * answered — a 429 from the rate limiter, a 500, a timeout. Someone reading it
 * checks their wifi, restarts the app, and never learns the function is the
 * thing that is down.
 *
 * The rule: only "the request never reached a server" may be called a network
 * problem. Everything the server answered names the server.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * The failure-to-message decision, lifted verbatim from the catch block in
 * `ZaffyChatScreen.tsx`. Kept in sync by reading, not by magic: if the screen
 * changes shape, this test is the thing that should be edited with it.
 */
function messageFor(e: unknown): string {
  if (e instanceof ZaffyApiErrorShim) {
    if (e.status === 0) return 'No network connection. Please check your internet.';
    if (e.status === 429) return 'Zaffy is busy right now. Please try again in a minute.';
    if (e.status === 401) return 'Your sign-in expired. Please sign in again.';
    if (e.status >= 500) return 'Zaffy hit a server error. Please try again.';
    return e.message;
  }
  if (e instanceof TypeError) return 'No network connection. Please check your internet.';
  return 'Zaffy did not get an answer back. Please try again.';
}

/* Explicit fields: Node's --experimental-strip-types rejects parameter
 * properties, and these tests are imported the same way in CI. */
class ZaffyApiErrorShim extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

test('a 429 is described as busy, never as a network problem', () => {
  const msg = messageFor(new ZaffyApiErrorShim(429, 'RATE_LIMITED', 'Too many Zaffy requests.'));
  assert.match(msg, /busy/i);
  assert.doesNotMatch(msg, /network|internet/i, 'the server answered — the connection is fine');
});

test('a server error is the server, not the customer', () => {
  for (const status of [500, 502, 503]) {
    const msg = messageFor(new ZaffyApiErrorShim(status, 'ERROR', 'boom'));
    assert.match(msg, /server|starting up/i);
    assert.doesNotMatch(msg, /network|internet/i, `${status} came from the server`);
  }
});

test('only a request that never landed says "check your internet"', () => {
  // status 0 is reserved by the client for a rejected fetch.
  assert.match(messageFor(new ZaffyApiErrorShim(0, 'NETWORK', 'unreachable')), /internet/i);
  // A raw TypeError from fetch (offline/DNS/TLS) is the same situation.
  assert.match(messageFor(new TypeError('Network request failed')), /internet/i);
});

test('an unknown throw does not blame the connection', () => {
  const msg = messageFor(new Error('something unexpected'));
  assert.doesNotMatch(msg, /network|internet/i);
  assert.match(msg, /try again/i, 'the customer still needs a next step');
});

test('an expired session asks for sign-in rather than retrying', () => {
  assert.match(messageFor(new ZaffyApiErrorShim(401, 'SIGN_IN_REQUIRED', 'x')), /sign in/i);
});
