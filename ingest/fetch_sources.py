#!/usr/bin/env python3
"""Fetch raw source files into $RUN_DIR for the DC events runner.

Outputs (one file per source, or per-org for Mobilize):
    raw_freedc.json
    raw_busboys.html
    raw_popville.html
    raw_grassroots.html
    raw_mobilize_{ORG_ID}.json   (6 files)
    raw_rhizome.json
    raw_festival_center.ics
    raw_the_51st.xml             (Ghost RSS for the Civics Roundup tag)
    raw_grassroots_details.json  (per-event Free DC signals, see below)

Also generates:
    existing_rows.json           (fetched from /api/ingest/dedup-state)
    raw_trumba.json              (empty list — Trumba cross-check retired
                                  in favor of local DB dedup via
                                  existing_rows.json)

Reads:
    RUN_DIR                      workspace directory to write into
    INGEST_API_BASE              e.g. https://mip-calendar.vercel.app
    INGEST_BEARER_TOKEN          bearer token for /api/ingest/*

Non-goals: parsing. That's runner.py's job.
"""

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

import requests

RUN_DIR = Path(os.environ["RUN_DIR"])
INGEST_API_BASE = os.environ.get("INGEST_API_BASE", "").rstrip("/")
INGEST_BEARER_TOKEN = os.environ.get("INGEST_BEARER_TOKEN", "")

RUN_DIR.mkdir(parents=True, exist_ok=True)

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)


def _fetch(url: str, dest: Path, kind: str = "text", extra_headers: dict[str, str] | None = None) -> None:
    """Fetch a URL and write to dest. Never raises — logs and swallows.

    Missing/failed fetches result in an empty-but-valid file so runner.py's
    per-source parser sees it as "0 events from this source" (which the
    escalation rule tolerates unless ALL sources return 0).
    """
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    for k, v in (extra_headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            content = resp.read()
    except urllib.error.HTTPError as e:
        print(f"  [{dest.name}] HTTP {e.code} — writing empty {kind}", file=sys.stderr)
        dest.write_text("{}" if kind == "json" else "", encoding="utf-8")
        return
    except Exception as e:
        print(f"  [{dest.name}] fetch failed: {e} — writing empty {kind}", file=sys.stderr)
        dest.write_text("{}" if kind == "json" else "", encoding="utf-8")
        return

    if kind == "json":
        # Validate JSON, write bytes verbatim so downstream parsers see it as-is.
        try:
            json.loads(content.decode("utf-8"))
        except Exception as e:
            print(f"  [{dest.name}] invalid JSON: {e} — writing empty", file=sys.stderr)
            dest.write_text("{}", encoding="utf-8")
            return
    dest.write_bytes(content)
    print(f"  [{dest.name}] {len(content)} bytes ok")


def fetch_freedc() -> None:
    _fetch(
        "https://freedcproject.org/event-list?format=json",
        RUN_DIR / "raw_freedc.json",
        kind="json",
    )


def fetch_busboys() -> None:
    _fetch(
        "https://www.busboysandpoets.com/events-list/",
        RUN_DIR / "raw_busboys.html",
        kind="html",
    )


def fetch_popville() -> None:
    _fetch(
        "https://www.popville.com/events/",
        RUN_DIR / "raw_popville.html",
        kind="html",
    )


def fetch_grassroots() -> None:
    _fetch(
        "https://grassrootsdc.org/events-list",
        RUN_DIR / "raw_grassroots.html",
        kind="html",
    )
    fetch_grassroots_details()


# Grassroots DC re-lists many Free DC events, often retitled, so title
# matching against the Free DC feed misses them. The list page rarely
# names the organizer, but each event's detail page links back to
# freedcproject.org (or says "Free DC") when it's a Free DC event.
_GRASSROOTS_DETAIL_CAP = 80
# Case-sensitive on purpose: the org is "Free DC"; lowercase "a safe and
# free DC" (seen on Community Safety Fair 2026) is just a phrase.
_FREE_DC_TEXT_RE = r"\b(?:Free|FREE)\s?DC\b"


def fetch_grassroots_details() -> None:
    """Fetch each upcoming Grassroots DC event page and record whether it's
    a Free DC event. Writes raw_grassroots_details.json:

        {"https://grassrootsdc.org/events-list/...": {
            "free_dc": true, "evidence": "link: https://freedcproject.org/..."}}

    cross_source_dedup.py drops Grassroots rows flagged free_dc. Best effort:
    a failed page fetch just means no flag for that event.
    """
    import re
    from concurrent.futures import ThreadPoolExecutor

    from bs4 import BeautifulSoup

    dest = RUN_DIR / "raw_grassroots_details.json"
    try:
        list_html = (RUN_DIR / "raw_grassroots.html").read_text(encoding="utf-8", errors="replace")
    except Exception as e:
        print(f"  [grassroots-details] could not read list page: {e}", file=sys.stderr)
        dest.write_text("{}", encoding="utf-8")
        return

    soup = BeautifulSoup(list_html, "html.parser")
    urls: list[str] = []
    for a in soup.select(".eventlist-event .eventlist-title-link, .eventlist-event .eventlist-title a"):
        href = a.get("href", "")
        # Same URL construction as runner.py parse_grassroots(), so keys match event_url.
        url = "https://grassrootsdc.org" + href if href.startswith("/") else href
        if url and url not in urls:
            urls.append(url)
    urls = urls[:_GRASSROOTS_DETAIL_CAP]

    def check(url: str) -> tuple[str, dict]:
        try:
            r = requests.get(url, headers={"User-Agent": UA}, timeout=20)
            r.raise_for_status()
        except Exception as e:
            return url, {"free_dc": False, "error": str(e)[:200]}
        d = BeautifulSoup(r.text, "html.parser")
        body = d.select_one(".eventitem-column-content") or d.select_one("article") or d
        for a in body.select("a[href]"):
            h = a["href"].lower()
            if "freedcproject.org" in h or "freedc.org" in h:
                return url, {"free_dc": True, "evidence": f"link: {a['href'][:200]}"}
        m = re.search(_FREE_DC_TEXT_RE, body.get_text(" "))
        if m:
            return url, {"free_dc": True, "evidence": "text mentions Free DC"}
        return url, {"free_dc": False}

    results: dict[str, dict] = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        for url, info in pool.map(check, urls):
            results[url] = info

    dest.write_text(json.dumps(results, indent=1), encoding="utf-8")
    flagged = sum(1 for v in results.values() if v.get("free_dc"))
    errors = sum(1 for v in results.values() if v.get("error"))
    print(f"  [grassroots-details] {len(results)} pages, {flagged} Free DC, {errors} errors")


def fetch_mobilize() -> None:
    # Mobilize org allowlist. Keep in sync with the `orgs` dict in
    # ingest/vendor/runner.py::parse_mobilize().
    #
    # For large national orgs, first-page-only fetch would miss DC events
    # buried deep in the ordering. Adding zipcode=20005 (~50mi radius from DC)
    # scopes the API to DC-area events server-side. Small/DC-native orgs
    # don't get this filter because their location metadata is sparse and
    # zipcode filtering drops most of their events (e.g. DC WFP virtual
    # events return 0 under zipcode filter).
    NATIONAL_ORGS = {93, 7229, 1377}  # Indivisible, John Lewis Actions, Color Of Change
    orgs = [1723, 32348, 2339, 1377, 34282, 93, 7229]
    for oid in orgs:
        query = "?timeslot_start=gte_now&per_page=50"
        if oid in NATIONAL_ORGS:
            query += "&zipcode=20005"
        _fetch(
            f"https://api.mobilize.us/v1/organizations/{oid}/events{query}",
            RUN_DIR / f"raw_mobilize_{oid}.json",
            kind="json",
        )


def fetch_rhizome() -> None:
    _fetch(
        "https://www.rhizomedc.org/new-events?format=json",
        RUN_DIR / "raw_rhizome.json",
        kind="json",
    )


def fetch_festival_center() -> None:
    _fetch(
        "https://festivalcenter.org/events/list/?ical=1",
        RUN_DIR / "raw_festival_center.ics",
        kind="ics",
    )


def fetch_the_51st() -> None:
    """The 51st's weekly Civics Roundup. The Ghost tag feed carries the
    full post HTML in <content:encoded>, so one request covers every
    recent roundup; ingest/parse_the_51st.py does the rest."""
    _fetch(
        "https://51st.news/tag/civics-roundup/rss/",
        RUN_DIR / "raw_the_51st.xml",
        kind="xml",
    )


# Number of most-recent slugs (from top of the Action Network group page,
# which lists upcoming/newest first) to fetch detail pages for. 60 is enough
# headroom for any realistic upcoming-event backlog while staying cheap.
_METRO_DC_DSA_MAX_SLUGS = 60


def fetch_metro_dc_dsa() -> None:
    """Fetch Metro DC DSA (Action Network) events.

    Action Network group pages list events client-side via JS (all 700+
    events push()'d into a JS array), but the raw HTML embeds those
    push() calls, so we can extract slugs directly. The group page lists
    upcoming events first, so we fetch detail pages for only the top N
    slugs.

    Each event page has a ?nowrapper=true variant that returns server-
    rendered HTML with the date/time/location parseable via regex.
    """
    import re
    from concurrent.futures import ThreadPoolExecutor, as_completed

    group_dest = RUN_DIR / "raw_metro_dc_dsa_group.html"
    _fetch(
        "https://actionnetwork.org/groups/metro-dc-dsa",
        group_dest,
        kind="html",
    )

    group_html = ""
    try:
        group_html = group_dest.read_text(encoding="utf-8", errors="replace")
    except Exception as e:
        print(f"  [metro-dc-dsa] could not read group page: {e}", file=sys.stderr)
        return

    # Extract event slugs from the embedded JS push() calls.
    slug_matches = re.findall(
        r'group_public_action_list_array\.push\(\{\s*li_wrapper:\s*\'<a\s+href="'
        r'https://actionnetwork\.org/events/([^"/?]+)"',
        group_html,
    )
    seen: set[str] = set()
    slugs: list[str] = []
    for s in slug_matches:
        if s not in seen:
            seen.add(s)
            slugs.append(s)

    slugs = slugs[:_METRO_DC_DSA_MAX_SLUGS]
    from source_state import load, save, today
    from parse_metro_dc_dsa import _parse_one
    from datetime import datetime, timedelta
    expired = load("expired")
    cutoff = (today() - timedelta(days=14)).isoformat()
    expired = {s: d for s, d in expired.items() if d > cutoff and s in slugs}
    slugs = [s for s in slugs if s not in expired]
    counts = {"links": len(slug_matches), "expired": len(expired), "failed": 0}
    print(f"  [metro-dc-dsa] found {len(slug_matches)} slugs; fetching top {len(slugs)}")

    def _fetch_one(slug: str):
        url = f"https://actionnetwork.org/events/{slug}?nowrapper=true"
        dest = RUN_DIR / f"raw_metro_dc_dsa_{slug}.html"
        _fetch(url, dest, kind="html")
        return slug, _parse_one(dest.read_text(errors="replace"), url)

    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(_fetch_one, s) for s in slugs]
        for future in as_completed(futures):
            slug, event = future.result()
            if not event:
                counts["failed"] += 1
            elif datetime.strptime(event["date"], "%m/%d/%Y").date() < today():
                expired[slug] = today().isoformat()
    save("expired", expired)
    (RUN_DIR / "dsa_stats.json").write_text(json.dumps(counts))


def fetch_existing_rows() -> None:
    """Pull the dedup state from the calendar API and lay it out in the
    exact shape runner.py expects: a JSON list of [source, title, date, time]
    tuples. Fail closed on a production outage: occurrence keys differ
    from legacy IDs, so URL-only protection isn't sufficient.
    """
    if not INGEST_API_BASE or not INGEST_BEARER_TOKEN:
        print("[dedup] INGEST_API_BASE / INGEST_BEARER_TOKEN not set — using empty existing_rows", file=sys.stderr)
        (RUN_DIR / "existing_rows.json").write_text("[]", encoding="utf-8")
        return

    url = f"{INGEST_API_BASE}/api/ingest/dedup-state"
    try:
        resp = requests.get(
            url,
            headers={
                "User-Agent": UA,
                "Authorization": f"Bearer {INGEST_BEARER_TOKEN}",
            },
            timeout=30,
        )
        resp.raise_for_status()
        body = resp.json()
    except Exception as e:
        raise RuntimeError("Cannot safely submit without dedup state") from e

    rows = body.get("rows", [])
    if not rows:
        raise RuntimeError("Unexpected empty dedup state")
    (RUN_DIR / "excluded.json").write_text(json.dumps(body.get("excluded", [])))
    # Force UTF-8 + ensure_ascii=False so unicode characters (e.g. \u2009
    # narrow-space in event titles) round-trip cleanly for runner.py.
    (RUN_DIR / "existing_rows.json").write_text(
        json.dumps(rows, ensure_ascii=False), encoding="utf-8"
    )
    print(f"[dedup] {len(rows)} existing rows loaded")


def write_trumba_from_db() -> None:
    """Populate runner.py's `raw_trumba.json` with rows from THIS calendar's
    database so its fuzzy-match dedup path fires against what we've already
    published or queued — not against a retired Trumba feed.

    Naming note: `raw_trumba.json` is a legacy filename inside runner.py from
    when Trumba was the source of truth. Trumba is being deprecated; this
    calendar's DB is now authoritative. We keep the filename because we
    vowed not to modify runner.py, but conceptually this is
    "raw_current_calendar.json".

    The runner's fuzzy matcher (SequenceMatcher, 0.72 threshold, strips the
    "Free DC " prefix) catches cross-publisher duplicates like a Grassroots
    DC listing of the same event a Free DC listing already has in our DB.

    We reuse existing_rows.json (already fetched from /api/ingest/dedup-state)
    and translate each row to `{title, startDateTime}` — the exact fields
    load_trumba() accepts.
    """
    ex_path = RUN_DIR / "existing_rows.json"
    if not ex_path.exists():
        (RUN_DIR / "raw_trumba.json").write_text("[]", encoding="utf-8")
        return
    try:
        rows = json.loads(ex_path.read_text(encoding="utf-8"))
    except Exception:
        (RUN_DIR / "raw_trumba.json").write_text("[]", encoding="utf-8")
        return

    items = []
    seen: set[tuple[str, str]] = set()
    for r in rows:
        if len(r) < 3:
            continue
        title = (r[1] or "").strip()
        date = (r[2] or "").strip()
        if not title or not date:
            continue
        # Deduplicate on (title, date) so we don't waste comparison cycles.
        key = (title.lower(), date)
        if key in seen:
            continue
        seen.add(key)
        # runner.py's load_trumba parses startDateTime[:10] as YYYY-MM-DD.
        try:
            m, d, y = date.split("/")
            iso = f"{int(y):04d}-{int(m):02d}-{int(d):02d}"
        except Exception:
            continue
        items.append({"title": title, "startDateTime": iso})

    (RUN_DIR / "raw_trumba.json").write_text(
        json.dumps(items, ensure_ascii=False), encoding="utf-8"
    )
    print(f"[trumba-compat] {len(items)} rows for fuzzy dedup")


def main() -> None:
    print(f"[fetch] RUN_DIR = {RUN_DIR}")
    print("[fetch] Sources:")
    fetch_freedc()
    fetch_busboys()
    fetch_popville()
    fetch_grassroots()
    fetch_mobilize()
    fetch_rhizome()
    fetch_festival_center()
    fetch_metro_dc_dsa()
    fetch_the_51st()
    print("[fetch] Dedup + Trumba compat:")
    fetch_existing_rows()
    write_trumba_from_db()
    print("[fetch] done.")


if __name__ == "__main__":
    main()
