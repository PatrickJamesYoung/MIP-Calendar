"""Sample source payloads used to test the Python -> TypeScript contract.

The fetchers in fetch_daybook_sources.py emit items; src/lib/daybook/build.ts
copies them into the briefing after checking each one against a schema. If
the two sides disagree about a field, a whole section is left out of the
email. To catch that before it ships:

  1. build_sample() runs the real parsers over the saved real responses in
     ingest/daybook/fixtures/ and returns what each source would report.
  2. That output is committed at tests/fixtures/daybook-source-payloads.json.
  3. test_contract_sample.py fails if the committed file no longer matches
     the parsers; tests/daybook-build.test.ts fails if the TypeScript side
     rejects any item in the committed file.

After changing a parser, regenerate with:

    RUN_ID=x INGEST_API_BASE=http://x DAYBOOK_BEARER_TOKEN=x \\
    PUBLICATION_DATE=2026-12-28 EDITION=daybook \\
    python3 ingest/daybook/contract_sample.py --write

Each source is sampled on a date for which its saved response has entries,
so the dates differ from source to source. That is fine for a shape check.
"""

from __future__ import annotations

import json
import sys
from datetime import date, datetime
from pathlib import Path

import fetch_daybook_sources as fds

FIXTURES = Path(__file__).parent / "fixtures"
SAMPLE_PATH = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "daybook-source-payloads.json"

_MOVEMENT_ICS = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//contract-sample//EN
BEGIN:VEVENT
UID:sample-1@mip
DTSTART:20261228T220000Z
DTEND:20261228T233000Z
SUMMARY:Tenant Union Organizing Meeting
LOCATION:Petworth Library &#43\\; Online
URL:https://calendar.movementinfrastructureproject.org/events/sample-1
ORGANIZER;CN=DC Tenants Union:mailto:info@example.org
END:VEVENT
BEGIN:VEVENT
UID:sample-2@mip
DTSTART:20261228T150000Z
SUMMARY:Rally & March: "Housing Now" <bring signs>
END:VEVENT
END:VCALENDAR
"""

_WH_ICS = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//contract-sample//EN
BEGIN:VEVENT
UID:wh-1
DTSTART:20261228T160000Z
SUMMARY:The President receives his Intelligence Briefing
DESCRIPTION:Closed Press
END:VEVENT
BEGIN:VEVENT
UID:wh-2
DTSTART:20261228T190000Z
SUMMARY:The President signs Executive Orders
LOCATION:Oval Office
END:VEVENT
END:VCALENDAR
"""


def _text(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def build_sample() -> dict:
    scotus = fds._parse_scotus_calendar(
        (FIXTURES / "scotus_argument_calendar_december_2026.pdf").read_bytes(),
        session_begins=date(2026, 11, 30),
    )
    return {
        # Real NWS responses saved the afternoon of 2026-12-28, with two
        # alerts active. `now` is pinned so the output does not drift.
        "weather": fds._parse_weather(
            json.loads(_text("nws_forecast_2026-12-28_afternoon.json")),
            json.loads(_text("nws_alerts_2026-12-28.json")),
            publication_date="2026-12-28",
            now=datetime.fromisoformat("2026-12-28T16:50:00-05:00"),
        ),
        "mip_calendar": {
            "items": fds._parse_ics(_MOVEMENT_ICS, publication_date="2026-12-28", edition="daybook"),
        },
        "forth": {
            "items": fds._parse_wh_ics(_WH_ICS, publication_date="2026-12-28", edition="daybook"),
        },
        # fetch_congress talks to api.congress.gov and has no offline parser,
        # so these are real items copied from production runs stored in
        # daybook_sources (2026-09-30 and 2026-10-06).
        "congress": {
            "items": [
                {
                    "chamber": "senate",
                    "committee": "Senate Health, Education, Labor, and Pensions",
                    "title": (
                        'Business meeting to consider the nominations of Nicole Saphier, of New Jersey, to be Medical Director in the Regular Corps of the Public Health Service, subject to qualifications therefor as provided by law and regulations, and to be Surgeon General of the Public Health Service, Timothy Westlake, of Wisconsin, to be Assistant Secretary for Mental Health and Substance Use, and Mary Lazare, of Florida, to be Assistant Secretary for Aging, all of the Department of Health and Human Services, and Loren E. Sweatt, of Virginia, and Douglas Ralph, of Kentucky, both to be a Member of the National Mediation Board.'
                    ),
                    "start": "2026-09-30T09:45:00-04:00",
                    "room": "Dirksen Senate Office Building 430",
                    "url": "https://www.congress.gov/committee-meeting/119/senate/338770",
                },
                {
                    "chamber": "senate",
                    "committee": "Senate Judiciary",
                    "title": "Hearings to examine pending nominations.",
                    "start": "2026-09-30T10:15:00-04:00",
                    "room": "Hart Senate Office Building 216",
                    "url": "https://www.congress.gov/committee-meeting/119/senate/338781",
                },
                {
                    "chamber": "house",
                    "committee": "House Ways and Means",
                    "title": "The One, Big, Beautiful Bill Delivering for Small Business, Manufacturing, and Working Families",
                    "start": "2026-10-06T09:00:00-04:00",
                    "room": None,
                    "url": "https://www.congress.gov/committee-meeting/119/house/119575",
                },
            ],
        },
        "ebbs": fds._parse_ebbs(_text("ebbs_2026-12-28.html"), publication_date="2026-12-31", edition="daybook"),
        "alert_dc": fds._parse_alert_dc(
            _text("alert_dc_list_2026-12-28.html"), publication_date="2026-12-28", edition="daybook"
        ),
        "scotus": {
            "items": fds._scotus_items(scotus, publication_date="2026-11-29", edition="weekly"),
        },
        "mayor": {
            "items": fds._parse_mayor_release(
                _text("mayor_release_2026-12-10_press_event.html"),
                release_dates=[date(2026, 12, 10)],
                url="https://mayor.dc.gov/release/sample",
            )["items"],
        },
        "dc_council": fds._parse_dc_council(
            [json.loads(_text("dc_council_hearings_2026-12.json"))],
            publication_date="2026-12-01",
            edition="daybook",
        ),
    }


def dumps(sample: dict) -> str:
    return json.dumps(sample, indent=2, ensure_ascii=False, sort_keys=True) + "\n"


if __name__ == "__main__":
    text = dumps(build_sample())
    if "--write" in sys.argv:
        SAMPLE_PATH.parent.mkdir(parents=True, exist_ok=True)
        SAMPLE_PATH.write_text(text, encoding="utf-8")
        print(f"wrote {SAMPLE_PATH}")
    else:
        sys.stdout.write(text)
