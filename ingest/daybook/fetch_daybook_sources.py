#!/usr/bin/env python3
"""Fetch Daybook / Weekly Planner sources and POST each to /api/daybook/sources.

This is the workhorse of the new Daybook pipeline. It runs on a GitHub Actions
schedule, so each run is a fresh Python process with a clean network stack —
no leaked sockets, no in-process caches, no background-thread failures. That
alone eliminates the largest class of failures from the Perplexity version.

Design:
    - Each fetcher is isolated. A failure in one does not abort the run.
    - Every fetcher POSTs its outcome to /api/daybook/sources (ok=true/false).
    - Hard-source enforcement happens server-side in /api/daybook/compose,
      not here, so this script's job is simply "try each source, report".
    - MIP Calendar is fetched via urllib (not requests) to defeat any HTTP
      caching layer that might return stale ICS. This mirrors the existing
      Perplexity-era decision documented in the DC Daybook wiki page.

Reads (env):
    RUN_ID                 UUID of the daybook_runs row (returned by /run)
    INGEST_API_BASE        e.g. https://mip-calendar.vercel.app
    DAYBOOK_BEARER_TOKEN   shared secret for /api/daybook/*
    EDITION                'daybook' or 'weekly'
    PUBLICATION_DATE       ISO date, e.g. 2026-09-22
    CONGRESS_API_KEY       optional; if unset, Congress fetcher is skipped ok=false

Non-goals: composition, rendering, sending. Those are TS server routes.
"""

from __future__ import annotations

import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, time as dtime, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

import requests
from bs4 import BeautifulSoup
from icalendar import Calendar as ICalendar

ET = ZoneInfo("America/New_York")

RUN_ID = os.environ["RUN_ID"]
API_BASE = os.environ["INGEST_API_BASE"].rstrip("/")
TOKEN = os.environ["DAYBOOK_BEARER_TOKEN"]
EDITION = os.environ.get("EDITION", "daybook")
PUBLICATION_DATE = os.environ["PUBLICATION_DATE"]

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)
TIMEOUT = 30


@dataclass
class FetchResult:
    ok: bool
    http_status: int | None = None
    payload: Any = None
    error: str | None = None

    @property
    def bytes_len(self) -> int:
        if self.payload is None:
            return 0
        try:
            return len(json.dumps(self.payload))
        except Exception:
            return 0


def _report(source_key: str, res: FetchResult) -> None:
    body = {
        "run_id": RUN_ID,
        "source_key": source_key,
        "ok": res.ok,
        "http_status": res.http_status,
        "bytes": res.bytes_len,
        "payload": res.payload,
        "error": res.error,
    }
    r = requests.post(
        f"{API_BASE}/api/daybook/sources",
        headers={"Authorization": f"Bearer {TOKEN}"},
        json=body,
        timeout=TIMEOUT,
    )
    if not r.ok:
        print(f"[report] {source_key}: HTTP {r.status_code}: {r.text[:200]}", file=sys.stderr)
    else:
        print(f"[report] {source_key}: ok={res.ok} bytes={res.bytes_len}")


def _with_retry(fn: Callable[[], FetchResult], name: str, tries: int = 3) -> FetchResult:
    last: FetchResult | None = None
    for attempt in range(1, tries + 1):
        try:
            last = fn()
            if last.ok:
                return last
            print(f"[{name}] attempt {attempt} failed: {last.error}", file=sys.stderr)
        except Exception as e:
            last = FetchResult(ok=False, error=f"exception:{e}")
            print(f"[{name}] attempt {attempt} exception: {e}", file=sys.stderr)
        time.sleep(min(2**attempt, 10))
    return last or FetchResult(ok=False, error="no_attempts")


# ---------------------------------------------------------------- fetchers


def fetch_mip_calendar() -> FetchResult:
    """MIP Calendar ICS with the movement overlay.

    Uses urllib directly to defeat any HTTP caching layer that could serve
    a stale ICS. This is a deliberate carry-over from the earlier Daybook.
    """
    # Use the canonical app domain, not the auto-Vercel alias, which has
    # been unreliable from GHA runners.
    url = "https://app.movementinfrastructureproject.org/calendar.ics?overlay=movement"
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        text = resp.read().decode("utf-8", errors="replace")
        items = _parse_ics(text, publication_date=PUBLICATION_DATE, edition=EDITION)
        return FetchResult(ok=True, http_status=resp.status, payload={"items": items, "raw_bytes": len(text)})


# The daily edition lists Movement Calendar events for today and tomorrow,
# so readers get a day's notice. Every other source stays on a single day.
MIP_CALENDAR_DAILY_SPAN_DAYS = 2


def _window_et(publication_date: str, edition: str, *, daily_span: int = 1) -> tuple[datetime, datetime]:
    """Return the inclusive ET window matching the publication.

    daybook -> single day (00:00-24:00 America/New_York on publication_date),
               or `daily_span` days starting that day
    weekly  -> that day plus the following 6 days (Sun -> Sat inclusive)

    Returns aware UTC datetimes so comparisons with parsed ICS values are
    straightforward and DST-safe.
    """
    pub = date.fromisoformat(publication_date)
    span = 7 if edition == "weekly" else daily_span
    start_et = datetime.combine(pub, dtime.min, tzinfo=ET)
    end_et = datetime.combine(pub + timedelta(days=span), dtime.min, tzinfo=ET)
    return start_et.astimezone(timezone.utc), end_et.astimezone(timezone.utc)


def _to_aware_utc(value: Any) -> datetime | None:
    """Normalize an icalendar DTSTART/DTEND value to a UTC-aware datetime.

    Accepts:
      - datetime with tzinfo (returned in UTC)
      - naive datetime (assumed to already be UTC per the source's `Z` suffix)
      - date (treated as midnight ET, e.g. all-day events shown in ET)
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
    if isinstance(value, date):
        return datetime.combine(value, dtime.min, tzinfo=ET).astimezone(timezone.utc)
    return None


def _parse_ics(text: str, *, publication_date: str, edition: str) -> list[dict]:
    """Extract Movement Calendar VEVENTs that start inside this pub's window.

    The current MIP Calendar export contains no RRULE entries, so we don't
    need dateutil recurrence expansion. If RRULE support is added upstream,
    swap the loop for `recurring_ical_events` before enabling. For now we
    fail loudly if we ever see one, so we can't ship a silent regression.

    Output shape matches CalendarItem in src/lib/daybook/types.ts:
        { title, start, end?, location?, url?, organizer? }
    Times are emitted in ISO 8601 America/New_York so the composer and
    renderer can use them directly.

    The daily edition's window is today and tomorrow; the renderer puts
    each day under its own heading.
    """
    win_start, win_end = _window_et(publication_date, edition, daily_span=MIP_CALENDAR_DAILY_SPAN_DAYS)
    cal = ICalendar.from_ical(text)

    items: list[dict] = []
    for component in cal.walk("VEVENT"):
        if component.get("RRULE"):
            raise NotImplementedError(
                "RRULE encountered in ICS but recurrence expansion is not wired. "
                "Add `recurring_ical_events` or dateutil.rrule before continuing."
            )
        dtstart = _to_aware_utc(component.get("DTSTART").dt if component.get("DTSTART") else None)
        if dtstart is None or not (win_start <= dtstart < win_end):
            continue
        dtend = _to_aware_utc(component.get("DTEND").dt if component.get("DTEND") else None)

        # Some events reach the calendar with HTML entities left in their
        # text ("Gigi&#39;s Coffee"). Decode them here so the email shows
        # "Gigi's Coffee" instead of the raw entity.
        title = html.unescape(str(component.get("SUMMARY") or "")).strip()
        if not title:
            continue

        item: dict[str, Any] = {
            "title": title,
            "start": dtstart.astimezone(ET).isoformat(),
        }
        if dtend is not None:
            item["end"] = dtend.astimezone(ET).isoformat()

        loc = component.get("LOCATION")
        if loc:
            loc_str = html.unescape(str(loc)).strip()
            if loc_str:
                item["location"] = loc_str

        url = component.get("URL")
        if url:
            url_str = str(url).strip()
            if url_str.startswith(("http://", "https://")):
                item["url"] = url_str

        organizer = component.get("ORGANIZER")
        if organizer:
            org_str = html.unescape(str(organizer)).replace("MAILTO:", "").replace("mailto:", "").strip()
            if org_str:
                item["organizer"] = org_str

        items.append(item)

    # Chronological order so the composer doesn't have to sort.
    items.sort(key=lambda it: it["start"])
    return items


# Factba.se/Rollcall publishes the WH schedule as a public Google Calendar.
# ICS and JSON feeds are linked from https://rollcall.com/factbase/trump/calendar/
# and require no auth. The ICS is far more reliable than parsing the WH pool
# HTML page (which rate-limits GitHub Actions IPs) and gives us structured
# times, descriptions, and locations with proper timezone handling.
FACTBASE_ICS_URL = (
    "https://calendar.google.com/calendar/ical/"
    "cantymedia.com_62fqfmv1eejqs9hntbr6hof5kc%40group.calendar.google.com/"
    "public/basic.ics"
)


def _parse_wh_ics(text: str, *, publication_date: str, edition: str) -> list[dict]:
    """Extract WhiteHouseItem[] from a Factba.se-style ICS feed.

    Output shape matches WhiteHouseItem in src/lib/daybook/types.ts:
        { time, description, pool_status? }

    `time` is a free-form ET string ("10:15 AM ET") because the pool text is
    inconsistent in the source and the composer treats it as a display string,
    not a machine field. `pool_status` is teased from the LOCATION field if it
    matches a known pool phrase; otherwise omitted.
    """
    win_start, win_end = _window_et(publication_date, edition)
    cal = ICalendar.from_ical(text)

    pool_phrases = (
        "Out-of-Town Travel Pool",
        "In-Town Pool",
        "Open Press",
        "Closed Press",
        "Pre-Credentialed Media",
        "Restricted Press",
        "Travel Pool",
    )

    items: list[dict] = []
    for component in cal.walk("VEVENT"):
        # Factba.se's Google Calendar does not use RRULE for daily events.
        # If that ever changes upstream, we fail loudly rather than silently
        # drop expansions.
        if component.get("RRULE"):
            raise NotImplementedError(
                "RRULE in Factba.se ICS; add recurrence expansion before enabling."
            )
        dtstart = _to_aware_utc(component.get("DTSTART").dt if component.get("DTSTART") else None)
        if dtstart is None or not (win_start <= dtstart < win_end):
            continue
        description = str(component.get("SUMMARY") or "").strip()
        if not description:
            continue

        # Time as ET display string. Factba.se publishes some entries as
        # "time TBD" markers by (a) prefixing SUMMARY with "TBD:" and (b)
        # anchoring DTSTART at midnight ET (or as an all-day VALUE=DATE
        # entry that our _to_aware_utc normalizes to midnight ET). Show
        # those as "(time TBD)" instead of a misleading clock display, and
        # strip the redundant "TBD:" prefix from the description.
        et_dt = dtstart.astimezone(ET)
        is_tbd = description.startswith("TBD:") and et_dt.hour == 0 and et_dt.minute == 0
        time_str = "(time TBD)" if is_tbd else et_dt.strftime("%-I:%M %p ET")
        if is_tbd:
            description = description[len("TBD:"):].strip()

        item: dict[str, Any] = {
            # We stash the sortable ISO time on the internal record; it is
            # stripped before return. This keeps chronological order even
            # when display strings compare wrong (e.g. "12:00 AM" < "10:40 AM"
            # lexically).
            "_sort_key": et_dt.isoformat(),
            "time": time_str,
            # ISO start lets the weekly edition label which day an item is on.
            "start": et_dt.isoformat(),
            "description": description,
        }

        # Pool status: Factba.se stashes it as the first line of DESCRIPTION.
        # LOCATION is the venue ("United Nations", "Oval Office", etc.), not
        # the pool status. Extract only when it exactly matches a known pool
        # phrase so we don't misread free-form description text.
        desc = component.get("DESCRIPTION")
        if desc:
            first_line = str(desc).splitlines()[0].strip() if str(desc).strip() else ""
            if first_line in pool_phrases:
                item["pool_status"] = first_line

        items.append(item)

    # Chronological order, then drop the sort key.
    items.sort(key=lambda it: it["_sort_key"])
    for it in items:
        it.pop("_sort_key", None)
    return items


def fetch_forth_wh_pool() -> FetchResult:
    """White House schedule from the Factba.se/Rollcall public Google Calendar.

    Historically this fetcher scraped forth.news, which rate-limits GitHub
    Actions IPs. The Rollcall/Factba.se calendar is the same data source Forth
    republishes, so we go direct. Function name kept for source-key stability;
    the wiki page notes the switch.
    """
    req = urllib.request.Request(
        FACTBASE_ICS_URL,
        headers={"User-Agent": UA, "Cache-Control": "no-cache"},
    )
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        text = resp.read().decode("utf-8", errors="replace")
        items = _parse_wh_ics(text, publication_date=PUBLICATION_DATE, edition=EDITION)
        return FetchResult(
            ok=True,
            http_status=resp.status,
            payload={"items": items, "raw_bytes": len(text)},
        )


CONGRESS_DETAIL_CAP = 40


def fetch_congress() -> FetchResult:
    """Committee hearings for the target day from api.congress.gov.

    Queries the committee-meeting endpoint filtered by date range. Emits
    CommitteeHearing[] matching src/lib/daybook/types.ts:
        { chamber, committee, title, start, room?, url? }

    api.congress.gov returns dates in local time (ET for DC). We keep them
    in ET for display and rely on the composer/renderer for formatting.
    Endpoint returns paginated results; for a single-day query the count is
    typically <20, so we take the first page (limit=100) and stop.
    """
    key = os.environ.get("CONGRESS_API_KEY", "")
    if not key:
        return FetchResult(ok=False, error="missing_CONGRESS_API_KEY")

    # For daybook, one day; for weekly, seven days. Both use ET calendar day
    # boundaries to match the composer's window.
    win_start_utc, win_end_utc = _window_et(PUBLICATION_DATE, EDITION)

    # Derive Congress number from publication date. Each Congress is 2 years,
    # starting on Jan 3 of an odd year. 119th began Jan 3, 2025.
    # Formula: 119 + (year - 2025) // 2 for Jan 3 of odd year onward.
    pub_year = date.fromisoformat(PUBLICATION_DATE).year
    congress_num = 119 + (pub_year - 2025) // 2

    # The list endpoint filters by UPDATE date, not meeting date, so we get
    # a superset of recently-touched meetings. Widen the update window to
    # the past 14 days to make sure we catch meetings whose records were
    # updated some time before the meeting itself, then fetch each detail
    # to get the real meeting date, title, committee, and location. Filter
    # locally to the publication window.
    update_from = (win_start_utc - timedelta(days=14)).strftime("%Y-%m-%dT%H:%M:%SZ")
    update_to = (win_end_utc + timedelta(days=14)).strftime("%Y-%m-%dT%H:%M:%SZ")

    items: list[dict] = []
    # How much of each chamber's list was actually looked at. The list is
    # capped (100 per page, 40 detail lookups), so on a busy week some
    # meetings may never be examined. Recording the numbers makes that
    # visible in daybook_sources instead of silently under-reporting.
    scanned: dict[str, dict] = {}
    for chamber in ("house", "senate"):
        list_url = f"https://api.congress.gov/v3/committee-meeting/{congress_num}/{chamber}"
        list_params = {
            "api_key": key,
            "format": "json",
            "limit": "100",
            "fromDateTime": update_from,
            "toDateTime": update_to,
        }
        r = requests.get(list_url, params=list_params, headers={"User-Agent": UA}, timeout=TIMEOUT)
        if not r.ok:
            return FetchResult(
                ok=False,
                http_status=r.status_code,
                error=f"http_{r.status_code}_on_{chamber}_list",
            )
        listing = r.json() or {}
        meetings = listing.get("committeeMeetings", []) or []
        total = (listing.get("pagination") or {}).get("count")
        scanned[chamber] = {
            "total": total if isinstance(total, int) else None,
            "listed": len(meetings),
            "examined": min(len(meetings), CONGRESS_DETAIL_CAP),
        }

        # Detail fetches: cap at 40 per chamber to keep runtime bounded.
        # For the weekly edition with a busy Congress in session we might
        # need more; observed max in recent weeks is ~30/chamber.
        for meeting in meetings[:CONGRESS_DETAIL_CAP]:
            detail_url = meeting.get("url")
            if not detail_url:
                continue
            # api.congress.gov detail URLs already include ?format=json but
            # not the api_key; append.
            joiner = "&" if "?" in detail_url else "?"
            dr = requests.get(
                f"{detail_url}{joiner}api_key={key}",
                headers={"User-Agent": UA},
                timeout=TIMEOUT,
            )
            if not dr.ok:
                # Skip individual failures; log via source-key error only if
                # every detail fails. That would produce items=[] and let
                # the compose gate treat congress as soft-empty.
                continue
            detail = (dr.json() or {}).get("committeeMeeting") or {}
            date_str = detail.get("date") or ""
            if not date_str:
                continue
            # Filter to the publication window on the actual meeting date.
            # api.congress.gov emits Z-suffixed ISO strings; use datetime
            # .fromisoformat and normalize the trailing 'Z' to '+00:00' so
            # any fractional-second precision is handled without a strict
            # format string.
            try:
                iso = date_str[:-1] + "+00:00" if date_str.endswith("Z") else date_str
                mt = datetime.fromisoformat(iso).astimezone(timezone.utc)
            except (ValueError, TypeError):
                continue
            if not (win_start_utc <= mt < win_end_utc):
                continue

            title = (detail.get("title") or "").strip()
            if not title:
                continue

            # `committees` is an array; take the first committee's name.
            committees_arr = detail.get("committees") or []
            committee_name = (
                (committees_arr[0].get("name") if committees_arr else None)
                or "Committee"
            )

            room = None
            location = detail.get("location") or {}
            if location.get("room") and location.get("building"):
                room = f"{location['building']} {location['room']}"
            elif location.get("building"):
                room = location["building"]

            items.append({
                "chamber": chamber,
                "committee": committee_name,
                "title": title,
                "start": mt.astimezone(ET).isoformat(),
                "room": room,
                # Human-visible URL, not the API URL, for reader clicks.
                "url": f"https://www.congress.gov/committee-meeting/{congress_num}/{chamber}/{detail.get('eventId')}"
                if detail.get("eventId") else None,
            })

    items.sort(key=lambda it: it.get("start") or "")
    capped = any(
        c["examined"] < (c["total"] if c["total"] is not None else c["listed"]) for c in scanned.values()
    )
    return FetchResult(
        ok=True, http_status=200, payload={"items": items, "scanned": scanned, "capped": capped}
    )


# ------------------------------------------------------- shared text helpers


def _clean(text: Any) -> str:
    """Collapse whitespace (including non-breaking spaces) to single spaces."""
    if text is None:
        return ""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", str(text))).strip()


def _window_dates(publication_date: str, edition: str) -> list[date]:
    """The ET calendar dates covered by this publication (1 day or 7)."""
    pub = date.fromisoformat(publication_date)
    span = 7 if edition == "weekly" else 1
    return [pub + timedelta(days=i) for i in range(span)]


_MONTHS = {
    name.lower(): i
    for i, name in enumerate(
        [
            "January", "February", "March", "April", "May", "June", "July",
            "August", "September", "October", "November", "December",
        ],
        start=1,
    )
}
_WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
_MONTH_RE = "|".join(m.capitalize() for m in _MONTHS)


def _truncate(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(",;:-")
    return f"{cut}…"


# ------------------------------------------------------------------ AlertDC

# HSEMA publishes the AlertDC stream as a public HTML table. Each row is
# one alert: issue time, a linked headline, and the body text. MPD crime
# alerts share the stream and are excluded on purpose (editorial rule).
ALERT_DC_URL = "https://trainingtrack.hsema.dc.gov/NRss/RssFeed/AlertDCList"
ALERT_DC_BASE = "https://trainingtrack.hsema.dc.gov"
ALERT_DC_MAX_ITEMS = 12
ALERT_DC_DETAIL_LIMIT = 320

# Editorial rule: a traffic update from an earlier day (a road or lane
# closure, a crash) is old news by the next morning and is left out.
# Two exceptions stay for as long as any other alert does:
#   - anything about First Amendment activity, which readers of this
#     briefing do want to see the day after;
#   - a "Traffic Advisory", which MPD issues ahead of a planned event, so
#     it is still news the morning after it is issued.
_ALERT_DC_TRAFFIC = re.compile(
    r"\b(?:road|lane|street|ramp|bridge|tunnel|highway|sidewalk)\s+closures?\b"
    r"|\btraffic\b|\bcrash(?:es)?\b|\bcollisions?\b|\bdisabled\s+vehicles?\b|\bdetours?\b",
    re.I,
)
_ALERT_DC_FIRST_AMENDMENT = re.compile(r"\bfirst\s+amendment\b", re.I)
_ALERT_DC_ADVANCE_ADVISORY = re.compile(r"\btraffic\s+advisory\b", re.I)


def _alert_dc_is_traffic(headline: str) -> bool:
    """True for traffic updates, judged by the headline alone.

    The body is not consulted: a water outage or a weather alert often
    mentions a closed road in passing and is not a traffic update.
    """
    return bool(_ALERT_DC_TRAFFIC.search(headline))


def _alert_dc_is_first_amendment(headline: str, body: str) -> bool:
    return bool(_ALERT_DC_FIRST_AMENDMENT.search(headline) or _ALERT_DC_FIRST_AMENDMENT.search(body))


def _alert_dc_is_advance_advisory(headline: str) -> bool:
    """True for a "Traffic Advisory", the notice issued ahead of a planned event."""
    return bool(_ALERT_DC_ADVANCE_ADVISORY.search(headline))


def _parse_alert_dc(html_text: str, *, publication_date: str, edition: str) -> dict:
    """Extract AlertDC notices relevant to this publication.

    Window: alerts issued on the publication date or the day before (two
    days before for the weekly edition), so a 6:15 AM briefing still shows
    what was issued overnight and yesterday. Crime alerts are skipped.
    Traffic updates issued before the publication date are skipped too,
    unless they are about First Amendment activity or are advance traffic
    advisories; those stay for the whole window, like any other alert.

    Returns {"items": [...], "rows_seen", "crime_skipped",
    "past_traffic_skipped", "truncated"}.
    Items are newest first, shaped as AlertDcItem:
        { headline, issued_at, url?, detail? }

    Raises ValueError if the page has no recognizable alert rows, so a
    layout change shows up as a failed source instead of a silently empty
    section.
    """
    pub = date.fromisoformat(publication_date)
    lookback = 2 if edition == "weekly" else 1
    win_start = datetime.combine(pub - timedelta(days=lookback), dtime.min, tzinfo=ET)
    win_end = datetime.combine(pub + timedelta(days=1), dtime.min, tzinfo=ET)

    soup = BeautifulSoup(html_text, "html.parser")
    rows_seen = 0
    crime_skipped = 0
    past_traffic_skipped = 0
    items: list[dict] = []
    for tr in soup.find_all("tr"):
        link = tr.find("a", href=re.compile(r"AlertDetails/\d+"))
        cells = tr.find_all("td")
        if link is None or len(cells) < 2:
            continue
        try:
            issued = datetime.strptime(_clean(cells[0].get_text()), "%m/%d/%Y %I:%M %p").replace(tzinfo=ET)
        except ValueError:
            continue
        rows_seen += 1

        raw_title = _clean(link.get_text())
        if raw_title.lower().startswith("crime alert"):
            crime_skipped += 1
            continue
        if not (win_start <= issued < win_end):
            continue

        headline = re.sub(r"^\[AlertDC\]\s*", "", raw_title).strip()
        if not headline:
            continue
        body = _clean(cells[1].get_text(" "))
        if (
            issued.date() < pub
            and _alert_dc_is_traffic(headline)
            and not _alert_dc_is_advance_advisory(headline)
            and not _alert_dc_is_first_amendment(headline, body)
        ):
            past_traffic_skipped += 1
            continue
        if body.startswith(raw_title):
            body = body[len(raw_title):].strip()
        detail = re.sub(r"^\[AlertDC\]\s*", "", body).strip()
        # Short alerts restate the headline as the first sentence of the body.
        if detail.lower().startswith(headline.lower()):
            detail = detail[len(headline):].lstrip(" .:-")

        item: dict[str, Any] = {
            "headline": headline,
            "issued_at": issued.isoformat(),
            "url": f"{ALERT_DC_BASE}{link['href']}" if link["href"].startswith("/") else link["href"],
        }
        if detail:
            item["detail"] = _truncate(detail, ALERT_DC_DETAIL_LIMIT)
        items.append(item)

    if rows_seen == 0:
        raise ValueError("alert_dc_no_rows_recognized")

    items.sort(key=lambda it: it["issued_at"], reverse=True)
    truncated = max(0, len(items) - ALERT_DC_MAX_ITEMS)
    return {
        "items": items[:ALERT_DC_MAX_ITEMS],
        "rows_seen": rows_seen,
        "crime_skipped": crime_skipped,
        "past_traffic_skipped": past_traffic_skipped,
        "truncated": truncated,
    }


def fetch_alert_dc() -> FetchResult:
    """AlertDC notices from HSEMA's public alert list (no crime alerts, no
    earlier-day traffic updates except First Amendment activity and advance
    traffic advisories)."""
    r = requests.get(ALERT_DC_URL, headers={"User-Agent": UA}, timeout=TIMEOUT)
    if not r.ok:
        return FetchResult(ok=False, http_status=r.status_code, error=f"http_{r.status_code}")
    try:
        payload = _parse_alert_dc(r.text, publication_date=PUBLICATION_DATE, edition=EDITION)
    except ValueError as e:
        return FetchResult(ok=False, http_status=r.status_code, error=str(e))
    return FetchResult(ok=True, http_status=r.status_code, payload=payload)


# ------------------------------------------------- Senate press gallery (EBBS)

# The Senate Radio-TV Gallery's Electronic Bulletin Board lists upcoming
# floor schedules, press conferences, and stakeouts. The page's CSS classes
# changed between October and December 2026, so the parser anchors on the
# one stable hook: each entry's `loadevent(<id>)` click handler.
EBBS_URL = "https://ebbs.senate.gov/"
_EBBS_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")
_EBBS_TIME_RE = re.compile(r"\b(\d{1,2}):(\d{2})\s*([ap])\.?m\.?", re.I)


def _parse_ebbs(html_text: str, *, publication_date: str, edition: str) -> dict:
    """Extract press-gallery schedule entries inside the publication window.

    Returns {"items": [...], "entries_seen"}. Items are chronological:
        { time, start?, location?, category?, description, url }

    Raises ValueError when the "Upcoming Schedule" card itself is missing
    (layout change). A card with no entries is a valid, empty result.
    """
    wanted = set(_window_dates(publication_date, edition))
    soup = BeautifulSoup(html_text, "html.parser")
    card = soup.select_one(".todaysEvents")
    if card is None:
        raise ValueError("ebbs_schedule_card_missing")

    items: list[dict] = []
    seen_ids: set[str] = set()
    entries_seen = 0
    for row in card.find_all(attrs={"onclick": re.compile(r"loadevent\(\d+\)")}):
        event_id = re.search(r"loadevent\((\d+)\)", row["onclick"]).group(1)
        if event_id in seen_ids:
            continue
        seen_ids.add(event_id)
        entries_seen += 1

        text = _clean(row.get_text(" "))
        dm = _EBBS_DATE_RE.search(text)
        if not dm:
            continue
        try:
            day = date(int(dm.group(3)), int(dm.group(1)), int(dm.group(2)))
        except ValueError:
            continue
        if day not in wanted:
            continue

        category_el = row.find("small")
        category = _clean(category_el.get_text()) if category_el else ""
        # The description is the text of the column holding the category
        # label, minus the label itself.
        description = ""
        if category_el is not None and category_el.parent is not None:
            description = _clean(category_el.parent.get_text(" "))
            if description.startswith(category):
                description = description[len(category):].strip()
        if not description:
            continue

        location = ""
        lm = re.search(r"Location\s+(.*?)(?:\s+%s|$)" % re.escape(category or "\x00"), text)
        if lm:
            location = _clean(lm.group(1))

        item: dict[str, Any] = {
            "description": description,
            "url": f"https://ebbs.senate.gov/events/{event_id}",
        }
        tm = _EBBS_TIME_RE.search(text)
        if tm:
            hour = int(tm.group(1)) % 12 + (12 if tm.group(3).lower() == "p" else 0)
            start = datetime.combine(day, dtime(hour, int(tm.group(2))), tzinfo=ET)
            item["start"] = start.isoformat()
            item["time"] = start.strftime("%-I:%M %p")
        else:
            item["start"] = datetime.combine(day, dtime.min, tzinfo=ET).isoformat()
            item["time"] = "(time TBD)"
        if location:
            item["location"] = location
        if category:
            item["category"] = category
        items.append(item)

    items.sort(key=lambda it: it["start"])
    return {"items": items, "entries_seen": entries_seen}


def fetch_ebbs() -> FetchResult:
    """Congressional press gallery schedule from the Senate EBBS page."""
    r = requests.get(EBBS_URL, headers={"User-Agent": UA}, timeout=TIMEOUT)
    if not r.ok:
        return FetchResult(ok=False, http_status=r.status_code, error=f"http_{r.status_code}")
    try:
        payload = _parse_ebbs(r.text, publication_date=PUBLICATION_DATE, edition=EDITION)
    except ValueError as e:
        return FetchResult(ok=False, http_status=r.status_code, error=str(e))
    return FetchResult(ok=True, http_status=r.status_code, payload=payload)


# ------------------------------------------------------------ Supreme Court

# supremecourt.gov publishes one argument calendar per session as a
# two-column PDF. We read the list of session PDFs from the "Calendars and
# Lists" page, download the session(s) that could cover the publication
# window, and read each column separately so the left and right weeks do
# not interleave.
SCOTUS_CALENDARS_URL = "https://www.supremecourt.gov/oral_arguments/calendarsandlists.aspx"
SCOTUS_BASE = "https://www.supremecourt.gov/oral_arguments/"
SCOTUS_DOCKET_URL = "https://www.supremecourt.gov/search.aspx?filename=/docket/docketfiles/html/public/{docket}.html"
# A session's printed calendar covers at most two weeks of argument days.
SCOTUS_SESSION_SPAN_DAYS = 16

_SCOTUS_DAY_RE = re.compile(
    r"^(Monday|Tuesday|Wednesday|Thursday|Friday),\s+(%s)\s+(\d{1,2})$" % _MONTH_RE
)
_SCOTUS_DOCKET_RE = re.compile(r"^(\d{2}-\d+|\d+,?\s*Orig\.?)(\))?\s+(.+)$")
_SCOTUS_SMALL_WORDS = {"of", "the", "for", "and", "in", "on", "to", "a", "an", "ex", "rel.", "et", "al."}
_SCOTUS_KEEP_UPPER = {
    "LLC", "LLP", "L.L.C.", "L.P.", "LP", "PLC", "N.A.", "USA", "U.S.", "U.S.A.", "FBI", "EPA",
    "FCC", "FDA", "FTC", "NLRB", "SEC", "IRS", "ICE", "DHS", "CIA", "NCAA", "II", "III", "IV",
}


def _scotus_title_case(name: str) -> str:
    """Turn the calendar's ALL-CAPS case name into normal case.

    Conservative on purpose: "V." becomes "v.", common small words are
    lowercased mid-title, initials like "D." and known acronyms stay upper.
    """
    words = name.split()
    out: list[str] = []
    seen_versus = False
    for i, word in enumerate(words):
        bare = word.strip(",;()")
        # Only the first "V." is "versus"; a later one is a party's initial
        # (e.g. "DEPT. OF HOMELAND SECURITY V. D. V. D.").
        if bare.upper() == "V." and not seen_versus and i > 0:
            seen_versus = True
            out.append(word.lower())
        elif bare.upper() in _SCOTUS_KEEP_UPPER or re.fullmatch(r"(?:[A-Z]\.)+", bare):
            out.append(word.upper())
        elif i > 0 and bare.lower() in _SCOTUS_SMALL_WORDS:
            out.append(word.lower())
        else:
            # Capitalize each hyphen/apostrophe-separated piece: O'BRIEN -> O'Brien
            out.append(re.sub(r"[A-Za-z]+", lambda m: m.group(0).capitalize(), word))
            if re.search(r"[’'][A-Z]\b", out[-1]) and re.search(r"[’'](S|Y|T)\b", word):
                # possessives and contractions: ATT’Y -> Att’y, DOE'S -> Doe's
                out[-1] = re.sub(r"([’'])([A-Z])\b", lambda m: m.group(1) + m.group(2).lower(), out[-1])
    return " ".join(out)


def _parse_scotus_sessions(html_text: str) -> list[dict]:
    """List argument-calendar PDFs with their session start dates.

    Returns [{ "url", "begins": date }]. Raises ValueError if none found.
    """
    soup = BeautifulSoup(html_text, "html.parser")
    sessions: list[dict] = []
    for a in soup.find_all("a", href=re.compile(r"MonthlyArgumentCal\w+\.pdf", re.I)):
        m = re.search(r"Session Beginning\s+(%s)\s+(\d{1,2}),\s*(\d{4})" % _MONTH_RE, _clean(a.get_text()))
        if not m:
            continue
        begins = date(int(m.group(3)), _MONTHS[m.group(1).lower()], int(m.group(2)))
        href = a["href"]
        url = href if href.startswith("http") else SCOTUS_BASE + href.lstrip("/")
        sessions.append({"url": url, "begins": begins})
    if not sessions:
        raise ValueError("scotus_no_session_calendars_found")
    return sessions


def _scotus_column_lines(pdf_bytes: bytes) -> tuple[list[list[str]], str | None]:
    """Return text lines per column (left column first), plus the footer
    note about when the Court convenes, if printed."""
    import io

    import pdfplumber

    columns: list[list[str]] = []
    convenes: str | None = None
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages:
            mid = page.width / 2
            words = page.extract_words(use_text_flow=False, keep_blank_chars=False)
            full_lines: dict[int, list[dict]] = {}
            for w in words:
                full_lines.setdefault(round(w["top"] / 3), []).append(w)
            for group in full_lines.values():
                text = " ".join(w["text"] for w in sorted(group, key=lambda w: w["x0"]))
                m = re.search(r"Court convenes at\s+(\d{1,2}(?::\d{2})?\s*[ap]\.m\.)", text)
                if m:
                    convenes = m.group(1)
            for side in (0, 1):
                col_words = [w for w in words if (w["x0"] >= mid) == bool(side)]
                col_words.sort(key=lambda w: (w["top"], w["x0"]))
                lines: list[list[dict]] = []
                for w in col_words:
                    if lines and abs(lines[-1][0]["top"] - w["top"]) <= 3:
                        lines[-1].append(w)
                    else:
                        lines.append([w])
                columns.append(
                    [" ".join(w["text"] for w in sorted(line, key=lambda w: w["x0"])) for line in lines]
                )
    return columns, convenes


def _parse_scotus_calendar(pdf_bytes: bytes, *, session_begins: date) -> dict:
    """Parse one session's argument calendar PDF.

    Returns {"arguments": [...], "convenes"} where each argument is
        { date (ISO), order (1-based within the day), title, dockets[],
          note? }
    Consolidated cases that share one argument slot are merged into one
    entry. Raises ValueError if no argument days are recognized.
    """
    columns, convenes = _scotus_column_lines(pdf_bytes)
    arguments: list[dict] = []
    days_seen = 0

    for lines in columns:
        current_day: date | None = None
        slot: dict | None = None  # one argument slot = one "(n)" marker

        def close_slot() -> None:
            nonlocal slot
            if slot and slot["cases"] and current_day is not None:
                arguments.append({
                    "date": current_day.isoformat(),
                    "title": "; ".join(_scotus_title_case(_clean(c["name"])) for c in slot["cases"]),
                    "dockets": [c["docket"] for c in slot["cases"]],
                    **({"note": slot["note"]} if slot.get("note") else {}),
                })
            slot = None

        for raw in lines:
            line = _clean(raw)
            if not line:
                continue
            dm = _SCOTUS_DAY_RE.match(line)
            if dm:
                close_slot()
                month = _MONTHS[dm.group(2).lower()]
                year = session_begins.year
                candidate = date(year, month, int(dm.group(3)))
                if candidate < session_begins - timedelta(days=7):
                    candidate = date(year + 1, month, int(dm.group(3)))
                current_day = candidate
                days_seen += 1
                continue
            if current_day is None:
                continue  # page header
            if re.fullmatch(r"\(\d+\)", line):
                close_slot()
                slot = {"cases": [], "note": None}
                continue
            if re.match(r"^(Court convenes|Amended|Revised)\b", line, re.I):
                close_slot()
                continue
            if re.fullmatch(r"LEGAL HOLIDAY", line, re.I):
                close_slot()
                continue
            if line.startswith("(") and line.endswith(")"):
                if slot is not None:
                    slot["note"] = re.sub(r"\s*[–-]\s*", " – ", line.strip("()"))
                continue
            cm = _SCOTUS_DOCKET_RE.match(line)
            if cm:
                if slot is None:
                    slot = {"cases": [], "note": None}
                slot["cases"].append({"docket": _clean(cm.group(1)), "name": cm.group(3)})
                continue
            if slot is not None and slot["cases"]:
                slot["cases"][-1]["name"] += " " + line
        close_slot()

    if days_seen == 0:
        raise ValueError("scotus_calendar_no_argument_days_recognized")

    arguments.sort(key=lambda a: a["date"])
    order: dict[str, int] = {}
    for arg in arguments:
        order[arg["date"]] = order.get(arg["date"], 0) + 1
        arg["order"] = order[arg["date"]]
    return {"arguments": arguments, "convenes": convenes}


def _scotus_items(parsed: dict, *, publication_date: str, edition: str) -> list[dict]:
    """Filter a parsed session to the publication window and shape items."""
    wanted = {d.isoformat() for d in _window_dates(publication_date, edition)}
    items: list[dict] = []
    for arg in parsed["arguments"]:
        if arg["date"] not in wanted:
            continue
        item: dict[str, Any] = {
            "title": arg["title"],
            "date": arg["date"],
            "order": arg["order"],
            "dockets": arg["dockets"],
            "url": SCOTUS_DOCKET_URL.format(docket=arg["dockets"][0]) if re.fullmatch(r"\d{2}-\d+", arg["dockets"][0]) else None,
        }
        if arg.get("note"):
            item["note"] = arg["note"]
        if parsed.get("convenes"):
            item["convenes"] = parsed["convenes"]
        items.append(item)
    return items


def fetch_scotus() -> FetchResult:
    """Supreme Court oral arguments for the publication window."""
    r = requests.get(SCOTUS_CALENDARS_URL, headers={"User-Agent": UA}, timeout=TIMEOUT)
    if not r.ok:
        return FetchResult(ok=False, http_status=r.status_code, error=f"http_{r.status_code}_on_calendar_list")
    try:
        sessions = _parse_scotus_sessions(r.text)
    except ValueError as e:
        return FetchResult(ok=False, http_status=r.status_code, error=str(e))

    dates = _window_dates(PUBLICATION_DATE, EDITION)
    relevant = [
        s for s in sessions
        if s["begins"] <= dates[-1] and dates[0] <= s["begins"] + timedelta(days=SCOTUS_SESSION_SPAN_DAYS)
    ]
    items: list[dict] = []
    calendars: list[str] = []
    for session in relevant:
        pr = requests.get(session["url"], headers={"User-Agent": UA}, timeout=TIMEOUT)
        if not pr.ok:
            return FetchResult(ok=False, http_status=pr.status_code, error=f"http_{pr.status_code}_on_calendar_pdf")
        try:
            parsed = _parse_scotus_calendar(pr.content, session_begins=session["begins"])
        except ValueError as e:
            return FetchResult(ok=False, http_status=pr.status_code, error=str(e))
        calendars.append(session["url"])
        items.extend(_scotus_items(parsed, publication_date=PUBLICATION_DATE, edition=EDITION))

    items.sort(key=lambda it: (it["date"], it["order"]))
    return FetchResult(ok=True, http_status=200, payload={"items": items, "calendars": calendars})


# ------------------------------------------------------------ Mayor's office

# The Executive Office of the Mayor posts a "Public Calendar" press release
# for each day (weekends and holidays are usually combined into one
# release). We find the release in the newsroom listing by its title and
# date rather than by building the URL, because the URL and title both
# carry the mayor's name, which changes with the administration.
MAYOR_BASE = "https://mayor.dc.gov"
MAYOR_NEWSROOM_URL = f"{MAYOR_BASE}/newsroom"
MAYOR_NEWSROOM_PAGES = 3

_MAYOR_TIME_RE = re.compile(r"^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$", re.I)
_MAYOR_SOCIAL_RE = re.compile(r"\b(X|Twitter|Instagram|Bluesky|Facebook|YouTube|LinkedIn|Threads)\s*:", re.I)
_MAYOR_BOILERPLATE_RE = re.compile(
    r"^(Press interested|Media interested|The DC Office of Cable|To view the event|Social Media)", re.I
)
_MAYOR_PRESS_RE = re.compile(r"^(Open|Closed)\b.*\bPress\b|^Open to .*Press$|^Press (Pool|Only)", re.I)


def _calendar_title_dates(title: str) -> list[date]:
    """Dates covered by a release title.

    "... Public Calendar for Monday, December 28, 2026" -> [Dec 28]
    "... Saturday, December 5 – Sunday, December 6, 2026" -> [Dec 5, Dec 6]
    Returns [] when the title has no recognizable date.
    """
    text = _clean(title)
    ym = re.search(r"(\d{4})\s*$", text)
    if not ym:
        return []
    year = int(ym.group(1))
    found = re.findall(r"(%s)\s+(\d{1,2})" % _MONTH_RE, text)
    if not found:
        return []
    try:
        last = date(year, _MONTHS[found[-1][0].lower()], int(found[-1][1]))
        if len(found) == 1:
            return [last]
        first = date(year, _MONTHS[found[0][0].lower()], int(found[0][1]))
    except ValueError:
        return []
    if first > last:  # e.g. "December 31 – January 1, 2027"
        first = first.replace(year=year - 1)
    if (last - first).days > 10:
        return []
    return [first + timedelta(days=i) for i in range((last - first).days + 1)]


def _parse_mayor_newsroom(html_text: str) -> list[dict]:
    """Public-calendar releases linked from one newsroom listing page.

    Returns [{ "url", "title", "dates": [date, ...] }] in page order.
    Raises ValueError if the page links to no press releases at all.
    """
    soup = BeautifulSoup(html_text, "html.parser")
    links = soup.select('a[href^="/release/"], a[href^="https://mayor.dc.gov/release/"]')
    if not links:
        raise ValueError("mayor_newsroom_no_release_links")
    releases: list[dict] = []
    seen: set[str] = set()
    for a in links:
        title = _clean(a.get_text())
        if not re.search(r"public (calendar|schedule)", title, re.I):
            continue
        href = a["href"]
        url = href if href.startswith("http") else MAYOR_BASE + href
        if url in seen:
            continue
        seen.add(url)
        dates = _calendar_title_dates(title)
        if dates:
            releases.append({"url": url, "title": title, "dates": dates})
    return releases


def _parse_mayor_release(html_text: str, *, release_dates: list[date], url: str) -> dict:
    """Extract events from one public-calendar release.

    Returns {"items": [...], "days_without_events": [ISO dates]}.
    Items are shaped as:
        { title, start, time, location?, press?, url }

    Raises ValueError if the release body is missing, or if it contains
    neither a timed event nor the "no public events" statement.
    """
    soup = BeautifulSoup(html_text, "html.parser")
    body = soup.select_one("div.field-name-body")
    if body is None:
        raise ValueError("mayor_release_body_missing")
    for br in body.find_all("br"):
        br.replace_with("\n")
    blocks = body.find_all("p") or [body]
    lines: list[str] = []
    for block in blocks:
        for raw in block.get_text().split("\n"):
            line = _clean(raw)
            if line:
                lines.append(line)

    by_weekday = {_WEEKDAYS[d.weekday()]: d for d in release_dates}
    current_day = release_dates[0]
    items: list[dict] = []
    empty_days: list[str] = []
    event: dict | None = None
    saw_statement = False

    def close_event() -> None:
        nonlocal event
        if event and event.get("title"):
            item: dict[str, Any] = {
                "title": event["title"],
                "start": event["start"],
                "time": event["time"],
                "url": url,
            }
            if event["location"]:
                item["location"] = ", ".join(event["location"])
            if event.get("press"):
                item["press"] = event["press"]
            items.append(item)
        event = None

    for line in lines:
        if _MAYOR_SOCIAL_RE.search(line):
            break  # social-media footer: nothing after it is calendar content
        day_word = re.match(r"^(%s)\b" % "|".join(_WEEKDAYS), line, re.I)
        if day_word and len(line) <= 40 and day_word.group(1).lower() in by_weekday:
            close_event()
            current_day = by_weekday[day_word.group(1).lower()]
            continue
        if re.search(r"no public events", line, re.I):
            close_event()
            saw_statement = True
            empty_days.append(current_day.isoformat())
            continue
        tm = _MAYOR_TIME_RE.match(line)
        if tm or line.lower() == "noon":
            close_event()
            if tm:
                hour = int(tm.group(1)) % 12 + (12 if tm.group(3).lower() == "p" else 0)
                minute = int(tm.group(2) or 0)
            else:
                hour, minute = 12, 0
            start = datetime.combine(current_day, dtime(hour, minute), tzinfo=ET)
            event = {
                "start": start.isoformat(),
                "time": start.strftime("%-I:%M %p"),
                "title": "",
                "location": [],
            }
            continue
        if event is None:
            continue
        if _MAYOR_BOILERPLATE_RE.match(line) or len(line) > 160:
            close_event()
            continue
        if line.startswith("*"):
            continue  # "*Closest Metro Station: ...*" transit notes
        if _MAYOR_PRESS_RE.search(line):
            event["press"] = line
            continue
        if not event["title"]:
            event["title"] = line
        else:
            event["location"].append(line)
    close_event()

    if not items and not saw_statement:
        raise ValueError("mayor_release_unrecognized_format")
    items.sort(key=lambda it: it["start"])
    return {"items": items, "days_without_events": empty_days}


def fetch_mayor() -> FetchResult:
    """Mayor's public calendar for the publication window.

    ok=True with items=[] covers two normal cases: the release says there
    are no public events, or no release has been posted yet for the date.
    """
    wanted = set(_window_dates(PUBLICATION_DATE, EDITION))
    matched: dict[str, dict] = {}
    covered: set[date] = set()
    for page in range(MAYOR_NEWSROOM_PAGES):
        r = requests.get(
            MAYOR_NEWSROOM_URL, params={"page": page}, headers={"User-Agent": UA}, timeout=TIMEOUT
        )
        if not r.ok:
            return FetchResult(ok=False, http_status=r.status_code, error=f"http_{r.status_code}_on_newsroom")
        try:
            releases = _parse_mayor_newsroom(r.text)
        except ValueError as e:
            return FetchResult(ok=False, http_status=r.status_code, error=str(e))
        for rel in releases:
            if wanted.intersection(rel["dates"]):
                matched.setdefault(rel["url"], rel)
                covered.update(rel["dates"])
        # Listings are newest first; stop once every date is covered or the
        # page has moved past the window.
        if wanted <= covered:
            break
        if releases and max(d for rel in releases for d in rel["dates"]) < min(wanted):
            break

    items: list[dict] = []
    release_urls: list[str] = []
    for rel in matched.values():
        rr = requests.get(rel["url"], headers={"User-Agent": UA}, timeout=TIMEOUT)
        if not rr.ok:
            return FetchResult(ok=False, http_status=rr.status_code, error=f"http_{rr.status_code}_on_release")
        try:
            parsed = _parse_mayor_release(rr.text, release_dates=rel["dates"], url=rel["url"])
        except ValueError as e:
            return FetchResult(ok=False, http_status=rr.status_code, error=str(e))
        release_urls.append(rel["url"])
        items.extend(it for it in parsed["items"] if date.fromisoformat(it["start"][:10]) in wanted)

    items.sort(key=lambda it: it["start"])
    return FetchResult(
        ok=True,
        http_status=200,
        payload={"items": items, "releases": release_urls, "release_found": bool(release_urls)},
    )


# ---------------------------------------------------------------- DC Council

# The Council moved its hearing calendar off dccouncil.gov's WordPress
# events plugin (which now returns zero events for every date) and onto
# its Hearings Management System. That site's public calendar is backed by
# a JSON endpoint that returns a month of hearings at a time.
DC_COUNCIL_API_URL = "https://lims.dccouncil.gov/Hearings/API/Public/GetHearingsCalendar"
DC_COUNCIL_PUBLIC_URL = "https://lims.dccouncil.gov/hearings/"
DC_COUNCIL_MAX_TOPICS = 3


def _parse_dc_council(months: list[Any], *, publication_date: str, edition: str) -> dict:
    """Shape Hearings Management System records for the publication window.

    `months` is a list of decoded API responses (one per month queried).
    Returns {"items": [...], "records_seen"}; items are chronological:
        { title, committee, start, hearing_type?, joint_with?, detail?,
          location?, url }

    Raises ValueError if a response is not a list of hearing records.
    """
    wanted = set(_window_dates(publication_date, edition))
    items: list[dict] = []
    seen_ids: set[Any] = set()
    records_seen = 0
    for records in months:
        if not isinstance(records, list):
            raise ValueError("dc_council_unexpected_response_shape")
        for rec in records:
            if not isinstance(rec, dict):
                raise ValueError("dc_council_unexpected_response_shape")
            records_seen += 1
            hearing_id = rec.get("hearingId")
            raw_start = rec.get("hearingDateTime") or ""
            title = _clean(rec.get("hearingTitle"))
            if not (raw_start and title) or hearing_id in seen_ids:
                continue
            try:
                # The API returns DC wall-clock time with no UTC offset.
                start = datetime.fromisoformat(raw_start).replace(tzinfo=ET)
            except ValueError:
                continue
            if start.date() not in wanted:
                continue
            seen_ids.add(hearing_id)

            # hearingTitle is the committee or body ("Housing", "Committee of
            # the Whole", "Legislative Meeting"); hearingType says what kind
            # of session it is. Show both unless they say the same thing.
            hearing_type = _clean(rec.get("hearingType"))
            display = title
            if hearing_type and hearing_type.lower() not in title.lower():
                display = f"{title} ({hearing_type})"
            item: dict[str, Any] = {
                "title": display,
                "committee": title,
                "start": start.isoformat(),
                "url": DC_COUNCIL_PUBLIC_URL,
            }
            if hearing_type:
                item["hearing_type"] = hearing_type
            joint = _clean(rec.get("jointHearingCommittees"))
            if joint:
                item["joint_with"] = joint

            topics: list[str] = []
            for t in rec.get("topics") or []:
                if not isinstance(t, dict):
                    continue
                topic = _clean(t.get("topic"))
                number = _clean(t.get("legislationNumber"))
                if topic:
                    topics.append(f"{number}: {topic}" if number and number not in topic else topic)
            # A topic that only repeats the meeting's own name adds nothing.
            topics = [t for t in topics if t.lower() != title.lower()]
            if topics:
                shown = [_truncate(t, 200) for t in topics[:DC_COUNCIL_MAX_TOPICS]]
                extra = len(topics) - len(shown)
                item["detail"] = "; ".join(shown) + (f"; and {extra} more" if extra > 0 else "")

            location = _clean(rec.get("location"))
            if location and location.lower() != "other":
                item["location"] = location
            items.append(item)

    items.sort(key=lambda it: it["start"])
    return {"items": items, "records_seen": records_seen}


def fetch_dc_council() -> FetchResult:
    """DC Council hearings, roundtables, and meetings for the window."""
    dates = _window_dates(PUBLICATION_DATE, EDITION)
    month_keys = sorted({(d.year, d.month) for d in dates})
    months: list[Any] = []
    status = None
    for year, month in month_keys:
        r = requests.post(
            DC_COUNCIL_API_URL,
            json={"month": f"{month:02d}", "year": str(year), "committeeId": 0, "searchText": ""},
            headers={"User-Agent": UA, "Accept": "application/json"},
            timeout=TIMEOUT,
        )
        status = r.status_code
        if not r.ok:
            return FetchResult(ok=False, http_status=r.status_code, error=f"http_{r.status_code}")
        try:
            months.append(r.json())
        except ValueError:
            return FetchResult(ok=False, http_status=r.status_code, error="invalid_json")
    try:
        payload = _parse_dc_council(months, publication_date=PUBLICATION_DATE, edition=EDITION)
    except ValueError as e:
        return FetchResult(ok=False, http_status=status, error=str(e))
    return FetchResult(ok=True, http_status=status, payload=payload)


# ------------------------------------------------------------------ Weather
#
# National Weather Service forecast for downtown DC (free, no key). Daily
# edition only. The section leads with the forecast for the publication
# day, then a short outlook (tonight and the next two days), plus any
# active NWS alert for the District.

NWS_UA = "DCDaybook/1.0 (movementinfrastructureproject.org)"
NWS_LAT, NWS_LON = 38.9072, -77.0369
NWS_POINTS_URL = f"https://api.weather.gov/points/{NWS_LAT},{NWS_LON}"
# Used only if the points lookup fails. This is the grid cell the points
# lookup returned on 2026-12-28.
NWS_FORECAST_FALLBACK_URL = "https://api.weather.gov/gridpoints/LWX/96,72/forecast"
NWS_ALERTS_URL = "https://api.weather.gov/alerts/active?zone=DCZ001"
NWS_FORECAST_PAGE = f"https://forecast.weather.gov/MapClick.php?lat={NWS_LAT}&lon={NWS_LON}"
WEATHER_OUTLOOK_DAYS = 2
# A forecast last updated longer ago than this is treated as a failure
# rather than printed. NWS normally reissues every few hours.
WEATHER_MAX_AGE_HOURS = 30
_ALERT_SEVERITY_RANK = {"Extreme": 0, "Severe": 1, "Moderate": 2, "Minor": 3}


def _clock_label(dt: datetime) -> str:
    return dt.astimezone(ET).strftime("%-I:%M %p")


def _sun_times(day: date) -> tuple[str | None, str | None]:
    """Sunrise and sunset in DC, computed locally. (None, None) if unavailable."""
    try:
        from astral import Observer
        from astral.sun import sun

        s = sun(Observer(latitude=NWS_LAT, longitude=NWS_LON), date=day, tzinfo=ET)
        return _clock_label(s["sunrise"]), _clock_label(s["sunset"])
    except Exception as e:  # noqa: BLE001 - sun times are a nicety, never fatal
        print(f"[weather] sun times unavailable: {e}", file=sys.stderr)
        return None, None


def _weather_periods(forecast: Any) -> list[dict[str, Any]]:
    """Normalize the NWS forecast periods, or raise if the shape is wrong."""
    raw = ((forecast or {}).get("properties") or {}).get("periods") if isinstance(forecast, dict) else None
    if not isinstance(raw, list) or not raw:
        raise ValueError("weather_no_forecast_periods")
    out: list[dict[str, Any]] = []
    for p in raw:
        if not isinstance(p, dict):
            raise ValueError("weather_bad_period")
        try:
            start = datetime.fromisoformat(str(p.get("startTime"))).astimezone(ET)
        except ValueError:
            raise ValueError("weather_bad_period_start") from None
        temp = p.get("temperature")
        if isinstance(temp, dict):  # newer API shape: {"unitCode": ..., "value": n}
            temp = temp.get("value")
        if not isinstance(temp, (int, float)) or isinstance(temp, bool):
            raise ValueError("weather_bad_temperature")
        if str(p.get("temperatureUnit") or "F").upper() != "F":
            raise ValueError("weather_unexpected_temperature_unit")
        name = _clean(p.get("name"))
        short = _clean(p.get("shortForecast"))
        if not name or not short:
            raise ValueError("weather_period_missing_text")
        pop = (p.get("probabilityOfPrecipitation") or {}).get("value")
        wind = " ".join(x for x in (_clean(p.get("windDirection")), _clean(p.get("windSpeed"))) if x)
        out.append({
            "name": name,
            "start": start,
            "is_day": bool(p.get("isDaytime")),
            "temp": int(round(temp)),
            "short": short,
            "detail": _clean(p.get("detailedForecast")) or None,
            "wind": wind or None,
            "pop": int(round(pop)) if isinstance(pop, (int, float)) and not isinstance(pop, bool) else None,
        })
    return out


def _weather_alerts(alerts: Any, *, now: datetime) -> list[dict[str, Any]]:
    """Active NWS alerts for DC: one entry per alert type, most severe first."""
    features = alerts.get("features") if isinstance(alerts, dict) else None
    if not isinstance(features, list):
        raise ValueError("weather_alerts_unrecognized")
    by_event: dict[str, dict[str, Any]] = {}
    for f in features:
        pr = (f or {}).get("properties") if isinstance(f, dict) else None
        if not isinstance(pr, dict):
            continue
        event = _clean(pr.get("event"))
        if not event or pr.get("status") != "Actual" or pr.get("messageType") == "Cancel":
            continue
        ends: datetime | None = None
        for key in ("ends", "expires"):
            try:
                ends = datetime.fromisoformat(str(pr.get(key))).astimezone(ET)
                break
            except ValueError:
                continue
        if ends is not None and ends <= now:
            continue
        entry = {
            "event": event,
            "ends": ends.isoformat() if ends else None,
            "severity": _clean(pr.get("severity")) or None,
        }
        prev = by_event.get(event)
        if prev is None or (entry["ends"] or "") > (prev["ends"] or ""):
            by_event[event] = entry
    return sorted(
        by_event.values(),
        key=lambda a: (_ALERT_SEVERITY_RANK.get(a["severity"] or "", 9), a["event"]),
    )


def _parse_weather(
    forecast: Any,
    alerts: Any,
    *,
    publication_date: str,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Build the weather payload for one publication day.

    `alerts` may be None when the alerts request failed; the forecast is
    still reported, without a banner.
    """
    now = (now or datetime.now(timezone.utc)).astimezone(ET)
    pub = date.fromisoformat(publication_date)
    periods = _weather_periods(forecast)
    is_today = now.date() == pub

    updated: datetime | None = None
    try:
        updated = datetime.fromisoformat(str(forecast["properties"].get("updateTime")))
    except (ValueError, TypeError):
        updated = None
    if is_today and updated is not None and now - updated > timedelta(hours=WEATHER_MAX_AGE_HOURS):
        raise ValueError("weather_forecast_stale")

    def day_period(d: date) -> dict[str, Any] | None:
        return next((p for p in periods if p["is_day"] and p["start"].date() == d), None)

    def night_period(d: date) -> dict[str, Any] | None:
        # The evening period starts at 6 PM. An "Overnight" period that
        # starts after midnight belongs to the night before, so skip it.
        return next(
            (p for p in periods if not p["is_day"] and p["start"].date() == d and p["start"].hour >= 12),
            None,
        )

    day, night = day_period(pub), night_period(pub)
    lead = day or night
    base = {"periods_seen": len(periods), "updated_at": updated.isoformat() if updated else None}
    if lead is None:
        # Publication date is outside the forecast (a test for another day).
        return {"items": [], "reason": "no_forecast_for_date", **base}

    outlook: list[dict[str, Any]] = []
    if day and night:
        outlook.append({"label": night["name"], "high_f": None, "low_f": night["temp"], "summary": night["short"]})
    for offset in range(1, WEATHER_OUTLOOK_DAYS + 1):
        d = pub + timedelta(days=offset)
        dp, np_ = day_period(d), night_period(d)
        if dp is None:
            continue
        outlook.append({
            "label": dp["name"],
            "high_f": dp["temp"],
            "low_f": np_["temp"] if np_ else None,
            "summary": dp["short"],
        })

    alert_items: list[dict[str, Any]] = []
    alerts_checked = False
    if is_today and alerts is not None:
        alert_items = _weather_alerts(alerts, now=now)
        alerts_checked = True

    sunrise, sunset = _sun_times(pub)
    item = {
        "date": pub.isoformat(),
        "period": lead["name"],
        "headline": lead["short"],
        "detail": lead["detail"],
        "high_f": day["temp"] if day else None,
        "low_f": night["temp"] if night else None,
        "wind": lead["wind"],
        "precip_pct": lead["pop"],
        "sunrise": sunrise,
        "sunset": sunset,
        "outlook": outlook,
        "alerts": alert_items,
        "url": NWS_FORECAST_PAGE,
    }
    return {"items": [item], "alerts_checked": alerts_checked, **base}


def fetch_weather() -> FetchResult:
    """NWS forecast and active alerts for DC. Daily edition only."""
    if EDITION != "daybook":
        return FetchResult(ok=True, payload={"items": [], "reason": "daily_edition_only"})
    headers = {"User-Agent": NWS_UA, "Accept": "application/geo+json"}

    forecast_url = NWS_FORECAST_FALLBACK_URL
    try:
        pr = requests.get(NWS_POINTS_URL, headers=headers, timeout=TIMEOUT)
        candidate = pr.json()["properties"]["forecast"] if pr.ok else None
        if isinstance(candidate, str) and candidate.startswith("https://api.weather.gov/gridpoints/"):
            forecast_url = candidate
    except Exception as e:  # noqa: BLE001 - fall back to the known grid cell
        print(f"[weather] points lookup failed, using fallback grid: {e}", file=sys.stderr)

    r = requests.get(forecast_url, headers=headers, timeout=TIMEOUT)
    if not r.ok:
        return FetchResult(ok=False, http_status=r.status_code, error=f"http_{r.status_code}")
    try:
        forecast = r.json()
    except ValueError:
        return FetchResult(ok=False, http_status=r.status_code, error="invalid_json")

    alerts: Any = None
    alerts_error: str | None = None
    try:
        ar = requests.get(NWS_ALERTS_URL, headers=headers, timeout=TIMEOUT)
        if ar.ok:
            alerts = ar.json()
        else:
            alerts_error = f"http_{ar.status_code}"
    except Exception as e:  # noqa: BLE001 - forecast is still worth reporting
        alerts_error = f"exception:{e}"

    try:
        payload = _parse_weather(forecast, alerts, publication_date=PUBLICATION_DATE)
    except ValueError as e:
        if str(e) == "weather_alerts_unrecognized":
            alerts_error = str(e)
            try:
                payload = _parse_weather(forecast, None, publication_date=PUBLICATION_DATE)
            except ValueError as e2:
                return FetchResult(ok=False, http_status=r.status_code, error=str(e2))
        else:
            return FetchResult(ok=False, http_status=r.status_code, error=str(e))
    if alerts_error:
        payload["alerts_error"] = alerts_error
    return FetchResult(ok=True, http_status=r.status_code, payload=payload)


# ---------------------------------------------------------------- main

FETCHERS: dict[str, Callable[[], FetchResult]] = {
    "weather": fetch_weather,
    "mip_calendar": fetch_mip_calendar,
    "forth": fetch_forth_wh_pool,
    "congress": fetch_congress,
    "ebbs": fetch_ebbs,
    "alert_dc": fetch_alert_dc,
    "scotus": fetch_scotus,
    "mayor": fetch_mayor,
    "dc_council": fetch_dc_council,
}


def main() -> int:
    print(f"[daybook] run_id={RUN_ID} edition={EDITION} date={PUBLICATION_DATE}")
    any_hard_failed = False
    for name, fn in FETCHERS.items():
        result = _with_retry(fn, name)
        _report(name, result)
        if not result.ok and name == "mip_calendar":
            any_hard_failed = True
    # Exit non-zero on hard-source failure so the workflow surfaces it in
    # the run list — compose will also refuse to proceed.
    return 2 if any_hard_failed else 0


if __name__ == "__main__":
    sys.exit(main())
