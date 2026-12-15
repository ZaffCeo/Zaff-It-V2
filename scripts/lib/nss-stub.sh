#!/usr/bin/env bash
#
# nss-stub.sh — make a Lambda Chromium runnable on a slim image, without apt.
#
# ## The problem
#
# `@sparticuz/chromium` ships a full Chromium inside its npm tarball (nothing is
# downloaded at run time), which is the only way to get a browser in an
# environment where just npm and pypi are reachable. It is built for Amazon
# Linux, whose base image has NSS; a Debian-slim container does not, so the
# binary dies at load with:
#
#     error while loading shared libraries: libnspr4.so
#
# ## The trick
#
# Chromium's *only* unresolved symbols after the system libraries are NSS ones:
# 37 of them, all certificate-store functions. A headless page over `http://`
# never calls any of them — NSS is for TLS trust, and this pipeline photographs
# a local static export. So we compile a shared object that defines each symbol
# as a no-op and give it the three sonames the loader asks for.
#
# This is a **screenshot tool**, not a browser. It must never be used to fetch an
# HTTPS page: the certificate checks are the stubs.
#
# ## Usage
#
#     bash scripts/lib/nss-stub.sh            # writes /tmp/nssstub
#     LD_LIBRARY_PATH=/tmp/nssstub node scripts/preview-shot.mjs --url …
#
set -euo pipefail

CHROME="${1:-$(ls -d /tmp/tools/node_modules/@sparticuz/chromium/bin 2>/dev/null || true)}"
OUT="${2:-/tmp/nssstub}"

if [ -z "$CHROME" ] || [ ! -d "$CHROME" ]; then
  echo "nss-stub: no @sparticuz/chromium under /tmp/tools — install it first (see scripts/preview-shot.mjs)" >&2
  exit 1
fi

# 1. Decompress the browser once (idempotent: executablePath caches it).
if [ ! -x /tmp/chromium ]; then
  node -e "
    const c = require('/tmp/tools/node_modules/@sparticuz/chromium');
    c.executablePath().then((p) => process.stdout.write(p + '\n'));
  "
fi

BIN=/tmp/chromium
[ -x "$BIN" ] || { echo "nss-stub: $BIN missing" >&2; exit 1; }

# 2. Collect the symbols the loader cannot find, with their version nodes.
ldd -r "$BIN" 2>&1 | grep 'undefined symbol' | sed 's/.*undefined symbol: //' > /tmp/nss-und.txt || true

python3 - "$BIN" <<'PY'
import collections
import re
import subprocess
import sys

binary = sys.argv[1]
raw = subprocess.run(['ldd', '-r', binary], capture_output=True, text=True).stdout
syms = []
for line in raw.splitlines():
    match = re.search(r'undefined symbol: ([A-Za-z0-9_]+), version ([A-Za-z0-9_.]+)', line)
    if match:
        syms.append((match.group(1), match.group(2)))

# Chromium also resolves a handful of NSPR symbols lazily at run time (PR_Now and
# friends). They are stubbed unconditionally so the loop converges in one pass;
# anything genuinely unused is harmless.
LAZY = ['PR_Now', 'PR_Init', 'PR_GetError', 'PR_GetErrorText', 'PR_GetErrorTextLength',
        'PR_GetOSError', 'PR_SetError', 'PR_Calloc', 'PR_Malloc', 'PR_Free', 'PR_Milliseconds',
        'PR_GetCurrentThread', 'PR_Lock', 'PR_Unlock', 'PR_NewLock', 'PR_DestroyLock']

with open('/tmp/nss-stub.c', 'w') as handle:
    handle.write('/* no-op NSS/NSPR stand-ins: enough to load a headless browser for screenshots */\n')
    for name, _ in syms:
        handle.write(f'void {name}(void) {{}}\n')
    for name in LAZY:
        handle.write(f'long {name}(void) {{ return 0; }}\n')

by_version = collections.defaultdict(list)
for name, version in syms:
    by_version[version].append(name)
by_version['STUB_1.0'] = LAZY

with open('/tmp/nss-stub.map', 'w') as handle:
    for version, names in by_version.items():
        handle.write(f'{version} {{ global: ' + '; '.join(names) + '; local: *; };\n')
print(f'nss-stub: {len(syms)} NSS symbols + {len(LAZY)} NSPR, {len(by_version)} version nodes')
PY

# 3. One library per soname the loader asks for (they can all be the same code:
#    the loader resolves signatures globally and the first copy wins).
mkdir -p "$OUT"
for soname in libnss3.so libnspr4.so libnssutil3.so libsmime3.so libssl3.so; do
  gcc -shared -fPIC -Wl,-soname,"$soname" -Wl,--version-script=/tmp/nss-stub.map \
    -o "$OUT/$soname" /tmp/nss-stub.c
done

echo "nss-stub: wrote $(ls "$OUT" | wc -l) libraries to $OUT"
echo "nss-stub: run with LD_LIBRARY_PATH=$OUT node scripts/preview-shot.mjs --url …"
