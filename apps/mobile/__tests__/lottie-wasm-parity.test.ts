/**
 * The WASM we serve must be the WASM the player we shipped expects.
 *
 * `apps/mobile/public/wasm/dotlottie-player.wasm` is a *copy* of the renderer inside
 * `@lottiefiles/dotlottie-web`, checked in so the web build never fetches it from a
 * CDN. The copy is what makes the tab-bar shimmer work on a hostile network — and the
 * copy is also the thing that silently rots: bump the package and the checked-in
 * binary no longer matches its JavaScript glue, `WebAssembly.instantiate` fails with
 *
 *     Import #0 "a": module is not an object or function
 *
 * the player logs one line, renders nothing, and the animation quietly stops existing.
 * The component's whole failure mode is "decorative, so render nothing", which means
 * nobody would ever report it.
 *
 * Found exactly that on 2026-12-18: the committed copy was from an older release while
 * the installed package was 0.83.2. This test is the ratchet that makes the next bump
 * fail loudly in CI instead of silently in a browser.
 *
 * Skipped when the package is not installed (a checkout without `node_modules`), because
 * the point is to compare two files, not to require npm for a unit test.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const SERVED = join(APP, 'public/wasm/dotlottie-player.wasm');
const INSTALLED = join(
  APP,
  '../../node_modules/@lottiefiles/dotlottie-web/dist/dotlottie-player.wasm',
);

const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

test('the served dotLottie WASM is the installed package’s', (t) => {
  if (!existsSync(INSTALLED)) {
    t.skip('@lottiefiles/dotlottie-web is not installed');
    return;
  }
  assert.ok(existsSync(SERVED), 'public/wasm/dotlottie-player.wasm is missing');

  const served = sha(SERVED);
  const installed = sha(INSTALLED);
  assert.equal(
    served,
    installed,
    'public/wasm/dotlottie-player.wasm is stale — copy it back with:\n' +
      '  cp node_modules/@lottiefiles/dotlottie-web/dist/dotlottie-player.wasm ' +
      'apps/mobile/public/wasm/dotlottie-player.wasm\n' +
      '(a mismatched pair makes WebAssembly.instantiate fail, and the player then renders nothing)',
  );
});
