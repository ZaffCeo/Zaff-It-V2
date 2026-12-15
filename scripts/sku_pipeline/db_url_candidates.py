"""Connection candidates for the Supabase database, in the order worth trying.

Why this exists: on projects created after mid-2025, Supabase's direct host
(``db.<ref>.supabase.co``) resolves only to IPv6, and GitHub's hosted runners
have no IPv6 route. ``psql`` therefore dies with

    connection to server at "db.<ref>.supabase.co" (2406:...::1), port 5432
    failed: Network is unreachable

before any query runs — which looks exactly like a bad password or a bad query
from the outside, and cost a dispatch to find. The connection pooler has an IPv4
address, so it is tried next.

Session mode (port 5432) is used rather than transaction mode (6543) because the
pipeline applies DDL and multi-statement SQL, which transaction mode refuses.

Usage:
    python3 db_url_candidates.py            # one candidate URL per line
    python3 db_url_candidates.py --show-host   # hosts only, safe to log

Nothing here prints a password: ``--show-host`` prints scheme+user+host+port only.
"""

from __future__ import annotations

import os
import re
import sys
import urllib.parse as urlparse

DIRECT_HOST = re.compile(r"^db\.([a-z0-9]{16,32})\.supabase\.co$")
DEFAULT_REGION = "ap-south-1"


def candidates(url: str, region: str = DEFAULT_REGION) -> list[str]:
    """Return the URLs to try, original first, then the IPv4 poolers.

    A URL that is not a Supabase direct URL (already a pooler, a self-hosted
    Postgres, empty) is returned unchanged — guessing at hosts we do not know
    would only produce slower failures.
    """
    if not url:
        return []

    parts = urlparse.urlsplit(url)
    host = parts.hostname or ""
    match = DIRECT_HOST.match(host)
    if not match:
        return [url]

    ref = match.group(1)
    user = urlparse.unquote(parts.username or "postgres")
    if "." not in user:  # the pooler wants postgres.<project-ref>
        user = f"{user}.{ref}"

    out = [url]
    for prefix in ("aws-0", "aws-1"):
        netloc = f"{user}:{parts.password}@{prefix}-{region}.pooler.supabase.com:5432"
        out.append(urlparse.urlunsplit(parts._replace(netloc=netloc)))
    return out


def describe(url: str) -> str:
    """A log-safe one-liner: never the password, never the query string."""
    parts = urlparse.urlsplit(url)
    user = urlparse.unquote(parts.username or "")
    return f"{parts.scheme}://{user}@{(parts.hostname or '?')}:{parts.port or '?'}"


def main(argv: list[str]) -> int:
    url = os.environ.get("SUPABASE_DB_URL", "")
    region = os.environ.get("SUPABASE_REGION", DEFAULT_REGION)
    found = candidates(url, region)
    if not found:
        print("SUPABASE_DB_URL is not set", file=sys.stderr)
        return 1
    for item in found:
        print(describe(item) if "--show-host" in argv else item)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
