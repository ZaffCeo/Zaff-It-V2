#!/usr/bin/env python3
"""
Static server for the exported web build — correctly.

`npx serve -s` was doing two harmful things on this bundle, and both present as
"the app is broken" in a browser rather than as a server error:

  1. **A missing file returns `index.html` with a 200.** `-s` means "single page
     app", so every unknown path gets the shell. A browser asking for
     `index-abc.js` and receiving HTML runs it as JavaScript and dies with an
     unhelpful parse error — or, worse, the shell renders and then a lazy chunk
     fails, which is the "Something went wrong" card with no obvious cause.

  2. **No cache headers.** This build's JS filename does not change between
     builds (Expo names it by content hash for chunks but the entry bundle keeps
     a stable name here), so a browser that cached it keeps running old code after
     a redeploy. That is the stale-bundle failure mode, seen from the user side as
     "I fixed it and it still crashes".

This server is small enough to audit: it serves real files for real paths, sends
`index.html` only when the path is a *route* (no file extension), tells the
browser never to cache the HTML or the entry bundle, and returns an honest 404
for anything else.

Usage:  python3 scripts/serve-dist.py [--port 8090] [--dir apps/mobile/dist]
"""

from __future__ import annotations

import argparse
import mimetypes
import os
import posixpath
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/ttf", ".ttf")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("application/json", ".json")


class Handler(BaseHTTPRequestHandler):
    root: str = "."

    # One connection per request is fine for a preview server, and it keeps the
    # logging honest: every line below is a request a human can point at.
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:  # noqa: A003 - stdlib signature
        sys.stderr.write("  %s\n" % (fmt % args))

    def _send(self, status: int, body: bytes, ctype: str, cache: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        # The preview runs in an iframe on another origin; CORS on the shell and
        # its assets costs nothing and avoids a class of confusing failures.
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _safe_path(self, url_path: str) -> str | None:
        """Map a URL path onto a file inside root, or None if it escapes."""
        clean = posixpath.normpath(unquote(urlparse(url_path).path))
        if clean.startswith("..") or "\x00" in clean:
            return None
        rel = clean.lstrip("/")
        return os.path.join(self.root, rel) if rel else self.root

    def do_HEAD(self) -> None:  # noqa: N802 - stdlib naming
        self.do_GET()

    def do_GET(self) -> None:  # noqa: N802 - stdlib naming
        target = self._safe_path(self.path)
        if target is None:
            self._send(400, b"bad path", "text/plain; charset=utf-8", "no-store")
            return

        if os.path.isdir(target):
            target = os.path.join(target, "index.html")

        if os.path.isfile(target):
            with open(target, "rb") as fh:
                body = fh.read()
            ctype = mimetypes.guess_type(target)[0] or "application/octet-stream"
            name = os.path.basename(target)
            # HTML and the entry bundle must never be cached: they are the two
            # pointers that decide which build the browser runs.
            immutable = "/_expo/static/" in target or "/assets/" in target
            cache = (
                "public, max-age=31536000, immutable"
                if immutable and not name.startswith("index-")
                else "no-store"
            )
            self._send(200, body, ctype, cache)
            return

        # A path with an extension is a file request. If it is missing, say so —
        # never hand back the HTML shell, which is what turns a missing chunk into
        # an inexplicable JavaScript error.
        if posixpath.splitext(urlparse(self.path).path)[1]:
            self._send(404, b"not found", "text/plain; charset=utf-8", "no-store")
            return

        shell = os.path.join(self.root, "index.html")
        if os.path.isfile(shell):
            with open(shell, "rb") as fh:
                self._send(200, fh.read(), "text/html; charset=utf-8", "no-store")
        else:
            self._send(404, b"index.html missing", "text/plain; charset=utf-8", "no-store")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8090)
    parser.add_argument("--dir", default=os.path.join("apps", "mobile", "dist"))
    args = parser.parse_args()

    root = os.path.abspath(args.dir)
    if not os.path.isfile(os.path.join(root, "index.html")):
        sys.stderr.write(f"✖ {root}/index.html does not exist. Run `npm run build`.\n")
        return 1

    Handler.root = root
    server = ThreadingHTTPServer(("0.0.0.0", args.port), Handler)
    sys.stderr.write(f"Serving {root} on http://0.0.0.0:{args.port}\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
