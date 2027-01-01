"""Tests for the daybook ICS parser.

Run with `pytest ingest/daybook/test_fetch_daybook_sources.py`.
Env vars are set before import so module-level os.environ[...] reads succeed.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

os.environ.setdefault("RUN_ID", "00000000-0000-0000-0000-000000000000")
os.environ.setdefault("INGEST_API_BASE", "https://example.invalid")
os.environ.setdefault("DAYBOOK_BEARER_TOKEN", "test-token")
os.environ.setdefault("PUBLICATION_DATE", "2026-09-22")
os.environ.setdefault("EDITION", "daybook")

sys.path.insert(0, str(Path(__file__).parent))
from fetch_daybook_sources import _parse_ics, _window_et  # noqa: E402


def _ics(*vevents: str) -> str:
    body = "\r\n".join(
        [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//test//test//EN",
            *vevents,
            "END:VCALENDAR",
            "",
        ]
    )
    return body


def _vevent(**fields: str) -> str:
    lines = ["BEGIN:VEVENT"]
    for k, v in fields.items():
        lines.append(f"{k}:{v}")
    lines.append("END:VEVENT")
    return "\r\n".join(lines)


def test_window_daybook_covers_single_day_in_et():
    start, end = _window_et("2026-09-22", "daybook")
    # 2026-09-22 midnight EDT = 04:00 UTC same day
    assert start.isoformat() == "2026-09-22T04:00:00+00:00"
    assert end.isoformat() == "2026-09-23T04:00:00+00:00"


def test_window_weekly_covers_seven_days():
    start, end = _window_et("2026-09-22", "weekly")
    assert (end - start).days == 7


def test_parses_utc_event_inside_window():
    ics = _ics(
        _vevent(
            UID="e1@test",
            SUMMARY="Rally at Franklin Square",
            DTSTART="20260922T170000Z",  # 1pm ET
            DTEND="20260922T190000Z",
            LOCATION="Franklin Square",
            URL="https://example.org/rally",
        )
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert len(items) == 1
    it = items[0]
    assert it["title"] == "Rally at Franklin Square"
    assert it["start"] == "2026-09-22T13:00:00-04:00"
    assert it["end"] == "2026-09-22T15:00:00-04:00"
    assert it["location"] == "Franklin Square"
    assert it["url"] == "https://example.org/rally"


def test_window_daily_span_extends_the_daybook_only():
    start, end = _window_et("2026-09-22", "daybook", daily_span=2)
    assert start.isoformat() == "2026-09-22T04:00:00+00:00"
    assert end.isoformat() == "2026-09-24T04:00:00+00:00"
    # The weekly edition is seven days whatever the daily span is.
    w_start, w_end = _window_et("2026-09-22", "weekly", daily_span=2)
    assert (w_end - w_start).days == 7


def test_daybook_calendar_covers_today_and_tomorrow_only():
    ics = _ics(
        _vevent(UID="a@test", SUMMARY="Yesterday", DTSTART="20260921T170000Z"),
        _vevent(UID="b@test", SUMMARY="Today", DTSTART="20260922T170000Z"),
        _vevent(UID="c@test", SUMMARY="Tomorrow", DTSTART="20260923T170000Z"),
        _vevent(UID="d@test", SUMMARY="Day after", DTSTART="20260924T170000Z"),
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert [it["title"] for it in items] == ["Today", "Tomorrow"]


def test_daybook_calendar_window_uses_eastern_midnight():
    ics = _ics(
        # 11:30 PM ET tomorrow: still tomorrow.
        _vevent(UID="a@test", SUMMARY="Late tomorrow", DTSTART="20260924T033000Z"),
        # 12:30 AM ET the day after: out.
        _vevent(UID="b@test", SUMMARY="After midnight", DTSTART="20260924T043000Z"),
        # 11:30 PM ET yesterday: out.
        _vevent(UID="c@test", SUMMARY="Late yesterday", DTSTART="20260922T033000Z"),
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert [it["title"] for it in items] == ["Late tomorrow"]
    assert items[0]["start"] == "2026-09-23T23:30:00-04:00"


def test_daybook_calendar_includes_all_day_event_tomorrow():
    ics = _ics(
        _vevent(UID="a@test", SUMMARY="All day tomorrow", **{"DTSTART;VALUE=DATE": "20260923"}),
        _vevent(UID="b@test", SUMMARY="All day after", **{"DTSTART;VALUE=DATE": "20260924"}),
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert [it["title"] for it in items] == ["All day tomorrow"]


def test_weekly_edition_expands_to_seven_days():
    ics = _ics(
        _vevent(UID="a@test", SUMMARY="Day 1", DTSTART="20260922T170000Z"),
        _vevent(UID="b@test", SUMMARY="Day 5", DTSTART="20260926T170000Z"),
        _vevent(UID="c@test", SUMMARY="Day 8", DTSTART="20260929T170000Z"),
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="weekly")
    assert [it["title"] for it in items] == ["Day 1", "Day 5"]


def test_items_are_sorted_by_start():
    ics = _ics(
        _vevent(UID="b@test", SUMMARY="Later", DTSTART="20260922T210000Z"),
        _vevent(UID="a@test", SUMMARY="Earlier", DTSTART="20260922T130000Z"),
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert [it["title"] for it in items] == ["Earlier", "Later"]


def test_empty_summary_events_are_dropped():
    ics = _ics(
        _vevent(UID="a@test", SUMMARY="", DTSTART="20260922T170000Z"),
        _vevent(UID="b@test", SUMMARY="Good one", DTSTART="20260922T170000Z"),
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert len(items) == 1


def test_rrule_events_raise_not_implemented():
    ics = _ics(
        _vevent(
            UID="r@test",
            SUMMARY="Weekly standup",
            DTSTART="20260922T170000Z",
            RRULE="FREQ=WEEKLY;COUNT=4",
        )
    )
    import pytest

    with pytest.raises(NotImplementedError):
        _parse_ics(ics, publication_date="2026-09-22", edition="daybook")


def test_mailto_prefix_stripped_from_organizer():
    ics = _ics(
        _vevent(
            UID="o@test",
            SUMMARY="Test",
            DTSTART="20260922T170000Z",
            ORGANIZER="MAILTO:x@example.org",
        )
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert items[0]["organizer"] == "x@example.org"


def test_html_entities_in_calendar_text_are_decoded():
    # Seen in the live feed on 2026-12-28: "Gigi&#39;s Coffee Roasters" and
    # "Cleveland Park Library &#43; Online".
    ics = _ics(
        _vevent(
            DTSTART="20260922T210000Z",
            SUMMARY="Know Your Rights &amp\\; Zine Night",
            LOCATION="Gigi&#39\\;s Coffee Roasters",
        )
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert items[0]["title"] == "Know Your Rights & Zine Night"
    assert items[0]["location"] == "Gigi's Coffee Roasters"


def test_non_http_urls_are_dropped():
    ics = _ics(
        _vevent(
            UID="u@test",
            SUMMARY="Test",
            DTSTART="20260922T170000Z",
            URL="javascript:alert(1)",
        )
    )
    items = _parse_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert "url" not in items[0]


# --- WH ICS parser (Factba.se schedule) tests -------------------------------


from fetch_daybook_sources import _parse_wh_ics  # noqa: E402


def test_wh_parser_extracts_time_description_and_pool_status():
    ics = _ics(
        _vevent(
            DTSTART="20260922T140000Z",  # 10:00 AM EDT
            SUMMARY="The President delivers Remarks",
            DESCRIPTION="Pre-Credentialed Media",
        )
    )
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert len(items) == 1
    assert items[0]["time"] == "10:00 AM ET"
    assert items[0]["description"] == "The President delivers Remarks"
    assert items[0]["pool_status"] == "Pre-Credentialed Media"


def test_wh_parser_omits_pool_status_when_description_absent():
    ics = _ics(
        _vevent(
            DTSTART="20260922T140000Z",
            SUMMARY="The President arrives at United Nations",
            LOCATION="United Nations Headquarters, New York",
        )
    )
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert len(items) == 1
    assert "pool_status" not in items[0]


def test_wh_parser_filters_out_of_window_events():
    ics = _ics(
        _vevent(
            DTSTART="20260921T140000Z",  # yesterday
            SUMMARY="Should be excluded",
        ),
        _vevent(
            DTSTART="20260922T140000Z",
            SUMMARY="Today's event",
        ),
    )
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert len(items) == 1
    assert items[0]["description"] == "Today's event"


def test_wh_parser_sorts_by_time():
    ics = _ics(
        _vevent(DTSTART="20260922T230000Z", SUMMARY="Evening remarks"),  # 7:00 PM ET
        _vevent(DTSTART="20260922T140000Z", SUMMARY="Morning remarks"),  # 10:00 AM ET
    )
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert [i["description"] for i in items] == ["Morning remarks", "Evening remarks"]


def test_wh_parser_recognizes_all_pool_phrases():
    phrases = [
        "Out-of-Town Travel Pool",
        "In-Town Pool",
        "Open Press",
        "Closed Press",
    ]
    for i, phrase in enumerate(phrases):
        # Space events out across the day to avoid identical timestamps.
        hour = 14 + i
        ics = _ics(
            _vevent(
                DTSTART=f"20260922T{hour:02d}0000Z",
                SUMMARY=f"Event {i}",
                DESCRIPTION=phrase,
            )
        )
        items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
        assert items[0]["pool_status"] == phrase, phrase


def test_wh_parser_sorts_am_before_pm_chronologically():
    """Regression: '10:40 AM' must sort before '12:00 AM' even though the
    strings compare wrong lexically."""
    ics = _ics(
        _vevent(DTSTART="20260922T160000Z", SUMMARY="Noon UTC event"),   # 12:00 PM ET
        _vevent(DTSTART="20260922T144000Z", SUMMARY="10:40 AM ET event"),  # 10:40 AM ET
        _vevent(DTSTART="20260923T035959Z", SUMMARY="Late night ET event"),  # 11:59 PM ET
    )
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert [i["description"] for i in items] == [
        "10:40 AM ET event",
        "Noon UTC event",
        "Late night ET event",
    ]


def test_wh_parser_labels_tbd_events_and_strips_prefix():
    """Factba.se stashes 'time TBD' items at midnight ET with a 'TBD:'
    SUMMARY prefix. Show those as '(time TBD)' and strip the prefix so
    readers don't see them mislabeled as '12:00 AM ET' or '4:00 AM ET'.

    Midnight ET on 2026-09-22 = 04:00 UTC on 2026-09-22 (EDT).
    """
    ics = _ics(
        _vevent(
            DTSTART="20260922T040000Z",
            SUMMARY="TBD: The President departs the White House",
        )
    )
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert len(items) == 1
    assert items[0]["time"] == "(time TBD)"
    assert items[0]["description"] == "The President departs the White House"


def test_wh_parser_labels_all_day_tbd_events():
    """An all-day VALUE=DATE entry with a TBD: SUMMARY should also render
    as (time TBD). _to_aware_utc treats DATE-only values as midnight ET."""
    ics = _ics(
        _vevent(
            **{"DTSTART;VALUE=DATE": "20260922"},
            SUMMARY="TBD: The President departs on travel",
        )
    )
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert len(items) == 1
    assert items[0]["time"] == "(time TBD)"
    assert items[0]["description"] == "The President departs on travel"


def test_wh_parser_keeps_clock_time_when_summary_not_tbd():
    """Midnight-ET events WITHOUT a 'TBD:' prefix keep their clock display.
    Rare in practice, but we should not steal the clock display for events
    that happen to be at midnight for legitimate reasons."""
    ics = _ics(
        _vevent(
            DTSTART="20260922T040000Z",  # midnight EDT
            SUMMARY="Late-night event",
        )
    )
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert items[0]["time"] == "12:00 AM ET"
    assert items[0]["description"] == "Late-night event"



# =====================================================================
# Source parsers added for the missing sections. Every fixture under
# ingest/daybook/fixtures/ is a real response saved from the live source
# (scripts and stylesheets stripped from HTML to keep the files small).
# =====================================================================

import json  # noqa: E402
from datetime import date  # noqa: E402
from unittest.mock import MagicMock, patch  # noqa: E402

import pytest  # noqa: E402

import fetch_daybook_sources as fds  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"


def _fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _response(*, status_code=200, text="", content=b"", json_data=None):
    m = MagicMock()
    m.status_code = status_code
    m.ok = 200 <= status_code < 300
    m.text = text
    m.content = content
    if isinstance(json_data, Exception):
        m.json.side_effect = json_data
    else:
        m.json.return_value = json_data
    return m


# ------------------------------------------------------------------ AlertDC


def test_alert_dc_keeps_public_alerts_and_skips_crime_alerts():
    out = fds._parse_alert_dc(
        _fixture("alert_dc_list_2026-12-28.html"), publication_date="2026-12-28", edition="daybook"
    )
    assert out["rows_seen"] == 20
    assert out["crime_skipped"] == 10
    headlines = [it["headline"] for it in out["items"]]
    assert headlines == [
        "Lane Closures / High Standing Water (South Capitol Street, SE)",
        "DC Water Controlled Blasting Beginning January 2027",
        "Cold Alert for DC: 9AM Today to 9AM on 12/29",
        "Final Update: Water Outage / Utility Repairs (56th Street, NE)",
        "Cold Alert for DC: 7PM Today to 9AM on 12/28",
        "Water Outage / Utility Repairs (K Street, NW)",
    ]
    assert not any("crime" in h.lower() for h in headlines)
    assert not any("[AlertDC]" in json.dumps(it) for it in out["items"])


def _alert_headlines(pub: str, edition: str = "daybook", fixture: str = "alert_dc_list_2026-12-31.html"):
    out = fds._parse_alert_dc(_fixture(fixture), publication_date=pub, edition=edition)
    return [it["headline"] for it in out["items"]], out


def test_alert_dc_drops_earlier_day_traffic_updates():
    headlines, out = _alert_headlines("2026-12-29")
    # Issued Dec 28: four traffic updates go, the two about First Amendment
    # activity stay, and so does the notice that is not about traffic.
    assert out["past_traffic_skipped"] == 4
    for gone in (
        "Final Update: Road Closure / Downed Wires (Alabama Avenue, SE)",
        "Road Closure / Downed Wires (Alabama Avenue, SE)",
        "Update 1: Road Closure / Utility Repairs (South Capitol Street, SE)",
        "Lane Closures / High Standing Water (South Capitol Street, SE)",
    ):
        assert gone not in headlines
    assert "DC Water Controlled Blasting Beginning January 2027" in headlines


def test_alert_dc_keeps_earlier_day_first_amendment_traffic_updates():
    headlines, _ = _alert_headlines("2026-12-29")
    assert "Road Closures / First Amendment Activity (16th Street, NW)" in headlines
    assert "Final Update: Road Closures / First Amendment Activity (16th Street, NW)" in headlines

    headlines, out = _alert_headlines("2026-12-31")
    assert out["past_traffic_skipped"] == 0
    assert headlines == [
        "Cold Alert for DC: 9AM Today to 9AM on 1/1",
        "Final Update: Road Closure / First Amendment Activity (7th Street and H Street, NW)",
        "Road Closure / First Amendment Activity (7th Street and H Street, NW)",
        "Cold Alert for DC: 9AM Today to 9AM on 12/31",
    ]


def test_alert_dc_keeps_same_day_traffic_updates():
    # The standing-water lane closure was issued on Dec 28 itself.
    headlines, out = _alert_headlines("2026-12-28", fixture="alert_dc_list_2026-12-28.html")
    assert "Lane Closures / High Standing Water (South Capitol Street, SE)" in headlines
    assert out["past_traffic_skipped"] == 0


def test_alert_dc_keeps_advance_traffic_advisories_for_a_second_day():
    swearing_in = "Traffic Advisory: 2027 DC Government Swearing-In Ceremony"
    demonstrations = "Traffic Advisory: First Amendment Demonstrations"
    # Issued Dec 29: shown that day and the next.
    for pub in ("2026-12-29", "2026-12-30"):
        headlines, _ = _alert_headlines(pub)
        assert swearing_in in headlines
        assert demonstrations in headlines
    _, out = _alert_headlines("2026-12-30")
    assert out["past_traffic_skipped"] == 0
    # On the third day they are outside the window, like any other alert.
    headlines, _ = _alert_headlines("2026-12-31")
    assert swearing_in not in headlines
    assert demonstrations not in headlines


def test_alert_dc_weekly_also_drops_earlier_day_traffic_updates():
    # The weekly looks back two days; the rule is the same.
    headlines, out = _alert_headlines("2026-12-30", edition="weekly")
    assert out["past_traffic_skipped"] == 4
    assert not any("Downed Wires" in h or "Standing Water" in h or "Utility Repairs" in h for h in headlines)
    assert "Road Closures / First Amendment Activity (16th Street, NW)" in headlines
    assert "Traffic Advisory: 2027 DC Government Swearing-In Ceremony" in headlines


def test_alert_dc_traffic_is_judged_by_headline_only():
    assert fds._alert_dc_is_traffic("Update 2: Lane Closure / Crash (I-295 Northbound)")
    assert fds._alert_dc_is_traffic("Traffic Advisory: Rock 'n' Roll Marathon")
    assert fds._alert_dc_is_traffic("Bridge Closure / Police Activity (14th Street Bridge)")
    assert fds._alert_dc_is_advance_advisory("Traffic Advisory: Rock 'n' Roll Marathon")
    assert fds._alert_dc_is_advance_advisory("Update 1: Traffic Advisory: Rock 'n' Roll Marathon")
    assert not fds._alert_dc_is_advance_advisory("Road Closure / Traffic Signal Outage (K Street, NW)")
    assert not fds._alert_dc_is_traffic("Water Outage / Utility Repairs (K Street, NW)")
    assert not fds._alert_dc_is_traffic("Cold Alert for DC: 9AM Today to 9AM on 12/29")
    assert not fds._alert_dc_is_traffic("DC Water Controlled Blasting Beginning January 2027")
    # A water outage issued the day before stays even though it is not today's.
    headlines, _ = _alert_headlines("2026-12-28", fixture="alert_dc_list_2026-12-28.html")
    assert "Water Outage / Utility Repairs (K Street, NW)" in headlines
    assert "Lane Closures / High Standing Water (South Capitol Street, SE)" in headlines


def test_alert_dc_items_are_newest_first_with_et_timestamps_and_links():
    out = fds._parse_alert_dc(
        _fixture("alert_dc_list_2026-12-28.html"), publication_date="2026-12-28", edition="daybook"
    )
    first = out["items"][0]
    assert first["issued_at"] == "2026-12-28T11:43:00-05:00"
    assert first["url"] == "https://trainingtrack.hsema.dc.gov/NRss/RssFeed/AlertDetails/66116"
    stamps = [it["issued_at"] for it in out["items"]]
    assert stamps == sorted(stamps, reverse=True)


def test_alert_dc_detail_does_not_repeat_the_headline():
    out = fds._parse_alert_dc(
        _fixture("alert_dc_list_2026-12-28.html"), publication_date="2026-12-28", edition="daybook"
    )
    cold = next(it for it in out["items"] if it["headline"].startswith("Cold Alert for DC: 9AM"))
    assert cold["detail"].startswith("Will feel like 32F or colder")
    blasting = next(it for it in out["items"] if "Blasting" in it["headline"])
    assert len(blasting["detail"]) <= fds.ALERT_DC_DETAIL_LIMIT + 1
    assert blasting["detail"].endswith("…")


def test_alert_dc_window_is_publication_day_and_the_day_before():
    html = _fixture("alert_dc_list_2026-12-28.html")
    daybook = fds._parse_alert_dc(html, publication_date="2026-12-28", edition="daybook")
    assert all(it["issued_at"][:10] in {"2026-12-27", "2026-12-28"} for it in daybook["items"])
    weekly = fds._parse_alert_dc(html, publication_date="2026-12-28", edition="weekly")
    assert {it["issued_at"][:10] for it in weekly["items"]} == {"2026-12-26", "2026-12-27", "2026-12-28"}
    later = fds._parse_alert_dc(html, publication_date="2026-12-31", edition="daybook")
    assert later["items"] == [] and later["rows_seen"] == 20


def test_alert_dc_unrecognized_page_is_an_error_not_an_empty_section():
    with pytest.raises(ValueError, match="alert_dc_no_rows_recognized"):
        fds._parse_alert_dc("<html><body><p>Site maintenance</p></body></html>",
                            publication_date="2026-12-28", edition="daybook")


def test_fetch_alert_dc_reports_http_error():
    with patch.object(fds.requests, "get", return_value=_response(status_code=503)):
        res = fds.fetch_alert_dc()
    assert res.ok is False and res.error == "http_503"


# --------------------------------------------------------------------- EBBS


def test_ebbs_parses_current_markup():
    out = fds._parse_ebbs(_fixture("ebbs_2026-12-28.html"), publication_date="2026-12-31", edition="daybook")
    assert out["items"] == [
        {
            "description": "The House meets at 3:00 pm in a pro forma session.",
            "url": "https://ebbs.senate.gov/events/10065",
            "start": "2026-12-31T15:00:00-05:00",
            "time": "3:00 PM",
            "location": "House Floor",
            "category": "House Floor Schedule",
        }
    ]


def test_ebbs_parses_the_older_markup_too():
    """The page's CSS classes changed between October and December 2026.
    The parser must not depend on them."""
    out = fds._parse_ebbs(
        _fixture("ebbs_2026-10-16_old_markup.html"), publication_date="2026-10-19", edition="daybook"
    )
    assert len(out["items"]) == 1
    item = out["items"][0]
    assert item["start"] == "2026-10-19T10:00:00-04:00"
    assert item["time"] == "10:00 AM"
    assert item["location"] == "House Floor"
    assert item["description"] == "The House will meet at 10:00 am in a pro forma session."


def test_ebbs_filters_to_the_publication_window():
    html = _fixture("ebbs_2026-12-28.html")
    today = fds._parse_ebbs(html, publication_date="2026-12-28", edition="daybook")
    assert today["items"] == [] and today["entries_seen"] == 1
    weekly = fds._parse_ebbs(html, publication_date="2026-12-27", edition="weekly")
    assert len(weekly["items"]) == 1


def test_ebbs_missing_schedule_card_is_an_error():
    with pytest.raises(ValueError, match="ebbs_schedule_card_missing"):
        fds._parse_ebbs("<html><body>Sign-in required</body></html>",
                        publication_date="2026-12-28", edition="daybook")


# ------------------------------------------------------------ Supreme Court


def test_scotus_session_list_finds_calendar_pdfs():
    sessions = fds._parse_scotus_sessions(_fixture("scotus_calendars_2026-12-28.html"))
    by_begin = {s["begins"]: s["url"] for s in sessions}
    assert by_begin[date(2027, 1, 11)] == (
        "https://www.supremecourt.gov/oral_arguments/argument_calendars/MonthlyArgumentCalJanuary2027.pdf"
    )
    assert date(2026, 11, 30) in by_begin


def test_scotus_session_list_without_calendars_is_an_error():
    with pytest.raises(ValueError, match="scotus_no_session_calendars_found"):
        fds._parse_scotus_sessions("<html><body>nothing here</body></html>")


def test_scotus_calendar_reads_each_column_separately():
    """The PDF prints two weeks side by side. Reading it as one stream of
    text interleaves the weeks; each column has to be read on its own."""
    pdf = (FIXTURES / "scotus_argument_calendar_january_2027.pdf").read_bytes()
    parsed = fds._parse_scotus_calendar(pdf, session_begins=date(2027, 1, 11))
    assert parsed["convenes"] == "10 a.m."
    got = [(a["date"], a["order"], a["title"], a["dockets"]) for a in parsed["arguments"]]
    assert got == [
        ("2027-01-11", 1, "Montoya Palacios v. Guadian", ["25-1223"]),
        ("2027-01-11", 2, "Apple Inc. v. Epic Games, Inc.", ["25-1311"]),
        ("2027-01-12", 1, "Riseandshine Corp. v. Pepsico, Inc.", ["24-1016"]),
        ("2027-01-13", 1, "Kian v. Florida", ["25-6623"]),
        ("2027-01-19", 1, "Marschner v. Marschner", ["25-1349"]),
        ("2027-01-20", 1, "Missionaries of St. John the Baptist, Inc. v. Frederic", ["25-1131"]),
    ]
    # Monday January 18 is printed as LEGAL HOLIDAY: no arguments that day.
    assert not any(a["date"] == "2027-01-18" for a in parsed["arguments"])


def test_scotus_calendar_merges_consolidated_cases_into_one_argument():
    pdf = (FIXTURES / "scotus_argument_calendar_december_2026.pdf").read_bytes()
    parsed = fds._parse_scotus_calendar(pdf, session_begins=date(2026, 11, 30))
    assert len(parsed["arguments"]) == 8
    dec2 = [a for a in parsed["arguments"] if a["date"] == "2026-12-02"]
    assert dec2 == [
        {
            "date": "2026-12-02",
            "title": "Khaya v. Cook County; Grant v. Higgins",
            "dockets": ["25-238", "25-566"],
            "note": "Consolidated – 1 hr. for argument",
            "order": 1,
        }
    ]
    dec9 = [a["title"] for a in parsed["arguments"] if a["date"] == "2026-12-09"]
    assert dec9 == ["Dept. of Homeland Security v. D. V. D.", "Grand v. City of University Heights"]


def test_scotus_items_filter_to_window_and_link_to_docket():
    pdf = (FIXTURES / "scotus_argument_calendar_january_2027.pdf").read_bytes()
    parsed = fds._parse_scotus_calendar(pdf, session_begins=date(2027, 1, 11))
    day = fds._scotus_items(parsed, publication_date="2027-01-11", edition="daybook")
    assert [it["title"] for it in day] == ["Montoya Palacios v. Guadian", "Apple Inc. v. Epic Games, Inc."]
    assert day[0]["url"] == (
        "https://www.supremecourt.gov/search.aspx?filename=/docket/docketfiles/html/public/25-1223.html"
    )
    assert day[0]["convenes"] == "10 a.m."
    week = fds._scotus_items(parsed, publication_date="2027-01-10", edition="weekly")
    assert len(week) == 4
    none = fds._scotus_items(parsed, publication_date="2027-01-18", edition="daybook")
    assert none == []


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("APPLE INC. V. EPIC GAMES, INC.", "Apple Inc. v. Epic Games, Inc."),
        ("DEPT. OF HOMELAND SECURITY V. D. V. D.", "Dept. of Homeland Security v. D. V. D."),
        ("WASSILY V. BLANCHE, ATT’Y GEN.", "Wassily v. Blanche, Att’y Gen."),
        ("O'BRIEN V. U.S. BANK N.A.", "O'Brien v. U.S. Bank N.A."),
        ("UNITED STATES EX REL. DOE V. ACME LLC", "United States ex rel. Doe v. Acme LLC"),
    ],
)
def test_scotus_title_case(raw, expected):
    assert fds._scotus_title_case(raw) == expected


def test_scotus_unreadable_pdf_content_is_an_error():
    import io

    pytest.importorskip("reportlab")  # only needed to build this throwaway PDF
    from reportlab.lib.pagesizes import letter  # type: ignore
    from reportlab.pdfgen import canvas  # type: ignore

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    c.drawString(72, 700, "This calendar has moved.")
    c.save()
    with pytest.raises(ValueError, match="scotus_calendar_no_argument_days_recognized"):
        fds._parse_scotus_calendar(buf.getvalue(), session_begins=date(2027, 1, 11))


def test_fetch_scotus_downloads_only_the_session_covering_the_date(monkeypatch):
    monkeypatch.setattr(fds, "PUBLICATION_DATE", "2027-01-12")
    monkeypatch.setattr(fds, "EDITION", "daybook")
    listing = _fixture("scotus_calendars_2026-12-28.html")
    pdf = (FIXTURES / "scotus_argument_calendar_january_2027.pdf").read_bytes()
    requested: list[str] = []

    def fake_get(url, **kwargs):
        requested.append(url)
        if url == fds.SCOTUS_CALENDARS_URL:
            return _response(text=listing)
        return _response(content=pdf)

    with patch.object(fds.requests, "get", side_effect=fake_get):
        res = fds.fetch_scotus()
    assert res.ok is True
    assert [u for u in requested if u.endswith(".pdf")] == [
        "https://www.supremecourt.gov/oral_arguments/argument_calendars/MonthlyArgumentCalJanuary2027.pdf"
    ]
    assert [it["title"] for it in res.payload["items"]] == ["Riseandshine Corp. v. Pepsico, Inc."]


def test_fetch_scotus_between_sessions_is_ok_and_empty(monkeypatch):
    monkeypatch.setattr(fds, "PUBLICATION_DATE", "2026-12-28")
    monkeypatch.setattr(fds, "EDITION", "daybook")
    requested: list[str] = []

    def fake_get(url, **kwargs):
        requested.append(url)
        return _response(text=_fixture("scotus_calendars_2026-12-28.html"))

    with patch.object(fds.requests, "get", side_effect=fake_get):
        res = fds.fetch_scotus()
    assert res.ok is True and res.payload["items"] == []
    assert requested == [fds.SCOTUS_CALENDARS_URL]  # no PDF downloaded


# ------------------------------------------------------------ Mayor's office


@pytest.mark.parametrize(
    "title,expected",
    [
        ("Mayor Bowser Public Calendar for Monday, December 28, 2026", [date(2026, 12, 28)]),
        (
            "Mayor Bowser Public Calendar Saturday, October 24 – Sunday, October 25, 2026",
            [date(2026, 10, 24), date(2026, 10, 25)],
        ),
        (
            "Mayor Bowser Public Calendar for Thursday, November 26 – Sunday, November 29, 2026",
            [date(2026, 11, 26), date(2026, 11, 27), date(2026, 11, 28), date(2026, 11, 29)],
        ),
        (
            "Mayor Example Public Schedule for Thursday, December 31, 2026 - Friday, January 1, 2027",
            [date(2026, 12, 31), date(2027, 1, 1)],
        ),
        ("Merry Christmas and Happy Holidays!", []),
    ],
)
def test_mayor_title_dates(title, expected):
    assert fds._calendar_title_dates(title) == expected


def test_mayor_newsroom_lists_only_public_calendar_releases():
    releases = fds._parse_mayor_newsroom(_fixture("mayor_newsroom_2026-12-28.html"))
    assert releases[0] == {
        "url": "https://mayor.dc.gov/release/mayor-bowser-public-calendar-monday-december-28-2026",
        "title": "Mayor Bowser Public Calendar for Monday, December 28, 2026",
        "dates": [date(2026, 12, 28)],
    }
    assert all("Public Calendar" in r["title"] for r in releases)
    assert any(r["dates"] == [date(2026, 12, 24), date(2026, 12, 25)] for r in releases)


def test_mayor_newsroom_without_releases_is_an_error():
    with pytest.raises(ValueError, match="mayor_newsroom_no_release_links"):
        fds._parse_mayor_newsroom("<html><body>Access denied</body></html>")


def test_mayor_release_with_no_public_events():
    out = fds._parse_mayor_release(
        _fixture("mayor_release_2026-12-28_none.html"), release_dates=[date(2026, 12, 28)], url="https://x/r"
    )
    assert out == {"items": [], "days_without_events": ["2026-12-28"]}


def test_mayor_release_event_with_location_and_press_status():
    out = fds._parse_mayor_release(
        _fixture("mayor_release_2026-12-10_press_event.html"),
        release_dates=[date(2026, 12, 10)],
        url="https://x/r",
    )
    assert out["items"] == [
        {
            "title": "Deliver Remarks at the 28th Annual Senior Holiday Celebration",
            "start": "2026-12-10T11:00:00-05:00",
            "time": "11:00 AM",
            "url": "https://x/r",
            "location": "Southeast Tennis and Learning Center, 701 Mississippi Ave SE",
            "press": "Open Press",
        }
    ]
    # Transit notes, RSVP boilerplate, and the social-media footer stay out.
    blob = json.dumps(out)
    for junk in ("Closest", "RSVP", "Instagram", "live feed", "@"):
        assert junk not in blob


def test_mayor_release_with_time_and_details_in_separate_paragraphs():
    out = fds._parse_mayor_release(
        _fixture("mayor_release_2026-12-11_split_paragraphs.html"),
        release_dates=[date(2026, 12, 11)],
        url="https://x/r",
    )
    assert len(out["items"]) == 1
    item = out["items"][0]
    assert item["time"] == "12:00 PM"
    assert item["start"] == "2026-12-11T12:00:00-05:00"
    assert item["title"] == "Participate in 'The Politics Hour' with Kojo Nnamdi Live Interview"
    assert "WAMU Radio Station, 4401 Connecticut Ave NW" in item["location"]


def test_mayor_release_single_event_without_press_line():
    out = fds._parse_mayor_release(
        _fixture("mayor_release_2026-12-17_one_event.html"),
        release_dates=[date(2026, 12, 17)],
        url="https://x/r",
    )
    assert [(it["time"], it["title"]) for it in out["items"]] == [
        ("8:45 AM", "Participate in Good Day DC Live Interview")
    ]


def test_mayor_weekend_release_assigns_events_to_the_right_day():
    out = fds._parse_mayor_release(
        _fixture("mayor_release_2026-12-05_weekend.html"),
        release_dates=[date(2026, 12, 5), date(2026, 12, 6)],
        url="https://x/r",
    )
    assert [(it["start"], it["press"]) for it in out["items"]] == [("2026-12-05T18:00:00-05:00", "Open Press")]
    assert out["days_without_events"] == ["2026-12-06"]


def test_mayor_release_in_an_unknown_format_is_an_error():
    html = '<div class="field-name-body"><p>The calendar is attached as a PDF.</p></div>'
    with pytest.raises(ValueError, match="mayor_release_unrecognized_format"):
        fds._parse_mayor_release(html, release_dates=[date(2026, 12, 28)], url="https://x/r")
    with pytest.raises(ValueError, match="mayor_release_body_missing"):
        fds._parse_mayor_release("<html></html>", release_dates=[date(2026, 12, 28)], url="https://x/r")


def test_fetch_mayor_finds_the_release_by_date_not_by_url(monkeypatch):
    monkeypatch.setattr(fds, "PUBLICATION_DATE", "2026-12-28")
    monkeypatch.setattr(fds, "EDITION", "daybook")
    requested: list[str] = []

    def fake_get(url, **kwargs):
        requested.append(url)
        if url == fds.MAYOR_NEWSROOM_URL:
            return _response(text=_fixture("mayor_newsroom_2026-12-28.html"))
        return _response(text=_fixture("mayor_release_2026-12-28_none.html"))

    with patch.object(fds.requests, "get", side_effect=fake_get):
        res = fds.fetch_mayor()
    assert res.ok is True
    assert res.payload["items"] == []
    assert res.payload["release_found"] is True
    assert requested == [
        fds.MAYOR_NEWSROOM_URL,
        "https://mayor.dc.gov/release/mayor-bowser-public-calendar-monday-december-28-2026",
    ]


def test_fetch_mayor_with_no_release_posted_yet_is_ok_and_empty(monkeypatch):
    monkeypatch.setattr(fds, "PUBLICATION_DATE", "2026-12-29")
    monkeypatch.setattr(fds, "EDITION", "daybook")
    with patch.object(
        fds.requests, "get", return_value=_response(text=_fixture("mayor_newsroom_2026-12-28.html"))
    ) as get:
        res = fds.fetch_mayor()
    assert res.ok is True
    assert res.payload == {"items": [], "releases": [], "release_found": False}
    # The listing is newest first, and its newest calendar (Dec 28) is already
    # older than the date wanted, so there is no point reading further pages.
    assert get.call_count == 1


# ---------------------------------------------------------------- DC Council


def _council(name: str):
    return json.loads(_fixture(name))


def test_dc_council_parses_a_hearing_day():
    out = fds._parse_dc_council(
        [_council("dc_council_hearings_2026-10.json")], publication_date="2026-10-01", edition="daybook"
    )
    assert out["records_seen"] == 37
    assert out["items"] == [
        {
            "title": "Housing (Roundtable)",
            "committee": "Housing",
            "start": "2026-10-01T10:00:00-04:00",
            "url": "https://lims.dccouncil.gov/hearings/",
            "hearing_type": "Roundtable",
            "detail": "Improving Housing Conditions and Strengthening Landlord Accountability in the District",
            "location": "Room 123 (Track C)",
        },
        {
            "title": "Transportation and the Environment (Hearing)",
            "committee": "Transportation and the Environment",
            "start": "2026-10-01T10:00:00-04:00",
            "url": "https://lims.dccouncil.gov/hearings/",
            "hearing_type": "Hearing",
            "detail": (
                "B26-0697: Department of Energy and Environment Reporting Requirements Amendment Act of 2026; "
                "B26-0704: Public Trust in Utility Regulation Act of 2026; "
                "B26-0750: Retail Energy Market Consumer Protection Amendment Act of 2026"
            ),
            "location": "Room 120 (Track D)",
        },
    ]


def test_dc_council_legislative_day_titles_and_long_agendas():
    out = fds._parse_dc_council(
        [_council("dc_council_hearings_2026-12.json")], publication_date="2026-12-01", edition="daybook"
    )
    titles = [(it["start"][11:16], it["title"]) for it in out["items"]]
    assert titles == [
        ("09:00", "Legislative Meeting"),          # type "Meeting" is already in the name
        ("11:00", "Committee of the Whole (Meeting)"),
        ("12:00", "Legislative Meeting"),
    ]
    assert "location" not in out["items"][0]        # the API's placeholder "Other" is dropped
    assert out["items"][1]["detail"].endswith("and 9 more")


def test_dc_council_weekly_window_spans_two_months():
    months = [_council("dc_council_hearings_2026-12.json"), _council("dc_council_hearings_2027-01.json")]
    quiet = fds._parse_dc_council(months, publication_date="2026-12-27", edition="weekly")
    assert quiet["items"] == []
    new_year = fds._parse_dc_council(months, publication_date="2027-01-03", edition="weekly")
    assert [it["start"][:10] for it in new_year["items"]] == ["2027-01-04", "2027-01-05", "2027-01-05"]


def test_dc_council_unexpected_response_shape_is_an_error():
    with pytest.raises(ValueError, match="dc_council_unexpected_response_shape"):
        fds._parse_dc_council([{"events": []}], publication_date="2026-12-01", edition="daybook")


def test_fetch_dc_council_posts_one_request_per_month_in_window(monkeypatch):
    monkeypatch.setattr(fds, "PUBLICATION_DATE", "2026-12-27")
    monkeypatch.setattr(fds, "EDITION", "weekly")
    bodies: list[dict] = []

    def fake_post(url, json=None, **kwargs):
        bodies.append(json)
        name = "dc_council_hearings_2026-12.json" if json["month"] == "12" else "dc_council_hearings_2027-01.json"
        return _response(json_data=_council(name))

    with patch.object(fds.requests, "post", side_effect=fake_post):
        res = fds.fetch_dc_council()
    assert res.ok is True
    assert [(b["month"], b["year"]) for b in bodies] == [("12", "2026"), ("01", "2027")]


def test_fetch_dc_council_reports_http_error_and_invalid_json(monkeypatch):
    monkeypatch.setattr(fds, "PUBLICATION_DATE", "2026-12-01")
    monkeypatch.setattr(fds, "EDITION", "daybook")
    with patch.object(fds.requests, "post", return_value=_response(status_code=503)):
        res = fds.fetch_dc_council()
    assert res.ok is False and res.error == "http_503"
    with patch.object(fds.requests, "post", return_value=_response(json_data=ValueError("bad"))):
        res = fds.fetch_dc_council()
    assert res.ok is False and res.error == "invalid_json"


# ------------------------------------------------------------- registration


def test_every_new_source_is_registered():
    assert list(fds.FETCHERS) == [
        "weather", "mip_calendar", "forth", "congress", "ebbs", "alert_dc", "scotus", "mayor", "dc_council",
    ]


def test_wh_items_carry_a_start_for_weekly_day_labels():
    ics = _ics(_vevent(DTSTART="20260922T141500Z", SUMMARY="The President signs an order"))
    items = _parse_wh_ics(ics, publication_date="2026-09-22", edition="daybook")
    assert items[0]["start"] == "2026-09-22T10:15:00-04:00"
    assert items[0]["time"] == "10:15 AM ET"


# ----------------------------------------------------------------- Congress


def _congress_get(meetings_by_chamber, total_by_chamber):
    """Fake api.congress.gov: a list call per chamber, then detail calls."""

    def get(url, params=None, **_kwargs):
        resp = MagicMock()
        resp.ok = True
        resp.status_code = 200
        for chamber, event_ids in meetings_by_chamber.items():
            if url.endswith(f"/committee-meeting/120/{chamber}"):
                resp.json.return_value = {
                    "committeeMeetings": [
                        {"eventId": e, "url": f"https://api.congress.gov/v3/committee-meeting/120/{chamber}/{e}?format=json"}
                        for e in event_ids
                    ],
                    "pagination": {"count": total_by_chamber[chamber]},
                }
                return resp
        event_id = url.split("/")[-1].split("?")[0]
        resp.json.return_value = {
            "committeeMeeting": {
                "eventId": event_id,
                "date": "2027-01-12T15:00:00Z",
                "title": f"Hearing {event_id}",
                "committees": [{"name": "Senate Judiciary"}],
                "location": {"building": "Hart Senate Office Building", "room": "216"},
            }
        }
        return resp

    return get


def test_congress_records_how_much_of_each_list_was_examined():
    get = _congress_get({"house": ["h1", "h2"], "senate": ["s1"]}, {"house": 2, "senate": 1})
    with patch.dict(os.environ, {"CONGRESS_API_KEY": "k"}), \
            patch.object(fds, "PUBLICATION_DATE", "2027-01-12"), patch.object(fds, "EDITION", "daybook"), \
            patch.object(fds.requests, "get", side_effect=get):
        res = fds.fetch_congress()
    assert res.ok is True
    assert [it["title"] for it in res.payload["items"]] == ["Hearing h1", "Hearing h2", "Hearing s1"]
    assert res.payload["items"][0]["start"] == "2027-01-12T10:00:00-05:00"
    assert res.payload["scanned"] == {
        "house": {"total": 2, "listed": 2, "examined": 2},
        "senate": {"total": 1, "listed": 1, "examined": 1},
    }
    assert res.payload["capped"] is False


def test_congress_flags_when_the_lookup_cap_left_meetings_unexamined():
    many = [f"h{i}" for i in range(100)]
    get = _congress_get({"house": many, "senate": []}, {"house": 137, "senate": 0})
    with patch.dict(os.environ, {"CONGRESS_API_KEY": "k"}), \
            patch.object(fds, "PUBLICATION_DATE", "2027-01-12"), patch.object(fds, "EDITION", "daybook"), \
            patch.object(fds.requests, "get", side_effect=get):
        res = fds.fetch_congress()
    assert res.ok is True
    assert len(res.payload["items"]) == fds.CONGRESS_DETAIL_CAP
    assert res.payload["scanned"]["house"] == {"total": 137, "listed": 100, "examined": fds.CONGRESS_DETAIL_CAP}
    assert res.payload["capped"] is True



# ------------------------------------------------------------------ Weather

from datetime import datetime  # noqa: E402

_NWS_NOW = datetime.fromisoformat("2026-12-28T16:50:00-05:00")


def _nws_forecast():
    return json.loads(_fixture("nws_forecast_2026-12-28_afternoon.json"))


def _nws_alerts():
    return json.loads(_fixture("nws_alerts_2026-12-28.json"))


def _period(name, start, *, day, temp, short="Sunny"):
    return {
        "name": name, "startTime": start, "isDaytime": day, "temperature": temp,
        "temperatureUnit": "F", "shortForecast": short, "detailedForecast": f"{short}.",
        "windSpeed": "5 mph", "windDirection": "N", "probabilityOfPrecipitation": {"value": None},
    }


def test_weather_leads_with_the_publication_day_and_adds_an_outlook():
    out = fds._parse_weather(_nws_forecast(), _nws_alerts(), publication_date="2026-12-28", now=_NWS_NOW)
    assert len(out["items"]) == 1
    w = out["items"][0]
    assert w["date"] == "2026-12-28" and w["period"] == "This Afternoon"
    assert w["headline"] == "Light Rain"
    assert (w["high_f"], w["low_f"]) == (46, 37)
    assert w["precip_pct"] == 87 and w["wind"].startswith("NW ")
    assert [(o["label"], o["high_f"], o["low_f"]) for o in w["outlook"]] == [
        ("Tonight", None, 37), ("Tuesday", 47, 34), ("Wednesday", 45, 31),
    ]
    assert w["url"].startswith("https://forecast.weather.gov/")


def test_weather_sun_times_are_for_dc_on_the_publication_date():
    w = fds._parse_weather(_nws_forecast(), None, publication_date="2026-12-28", now=_NWS_NOW)["items"][0]
    assert (w["sunrise"], w["sunset"]) == ("7:26 AM", "4:53 PM")


def test_weather_alerts_are_listed_once_each_most_severe_first():
    w = fds._parse_weather(_nws_forecast(), _nws_alerts(), publication_date="2026-12-28", now=_NWS_NOW)["items"][0]
    assert [(a["event"], a["severity"]) for a in w["alerts"]] == [
        ("Flood Watch", "Severe"), ("Wind Advisory", "Moderate"),
    ]
    assert w["alerts"][0]["ends"] == "2026-12-28T19:00:00-05:00"


def test_weather_drops_alerts_that_have_already_ended():
    late = datetime.fromisoformat("2026-12-28T18:30:00-05:00")
    w = fds._parse_weather(_nws_forecast(), _nws_alerts(), publication_date="2026-12-28", now=late)["items"][0]
    assert [a["event"] for a in w["alerts"]] == ["Flood Watch"]


def test_weather_alerts_are_only_attached_to_todays_forecast():
    out = fds._parse_weather(_nws_forecast(), _nws_alerts(), publication_date="2026-12-29", now=_NWS_NOW)
    w = out["items"][0]
    assert w["period"] == "Tuesday" and (w["high_f"], w["low_f"]) == (47, 34)
    assert w["alerts"] == [] and out["alerts_checked"] is False
    assert [o["label"] for o in w["outlook"]] == ["Tuesday Night", "Wednesday", "Thursday"]


def test_weather_still_reports_the_forecast_when_alerts_are_unavailable():
    out = fds._parse_weather(_nws_forecast(), None, publication_date="2026-12-28", now=_NWS_NOW)
    assert out["items"][0]["alerts"] == [] and out["alerts_checked"] is False


def test_weather_early_morning_overnight_period_is_not_mistaken_for_tonight():
    forecast = {"properties": {"updateTime": "2026-12-29T09:00:00+00:00", "periods": [
        _period("Overnight", "2026-12-29T04:00:00-05:00", day=False, temp=33, short="Cloudy"),
        _period("Tuesday", "2026-12-29T06:00:00-05:00", day=True, temp=47, short="Mostly Sunny"),
        _period("Tuesday Night", "2026-12-29T18:00:00-05:00", day=False, temp=34, short="Rain Likely"),
        _period("Wednesday", "2026-12-30T06:00:00-05:00", day=True, temp=45),
    ]}}
    now = datetime.fromisoformat("2026-12-29T04:30:00-05:00")
    w = fds._parse_weather(forecast, None, publication_date="2026-12-29", now=now)["items"][0]
    assert w["period"] == "Tuesday" and w["headline"] == "Mostly Sunny"
    assert (w["high_f"], w["low_f"]) == (47, 34)
    assert w["outlook"][0] == {"label": "Tuesday Night", "high_f": None, "low_f": 34, "summary": "Rain Likely"}


def test_weather_after_dark_leads_with_tonight():
    forecast = _nws_forecast()
    forecast["properties"]["periods"] = forecast["properties"]["periods"][1:]
    w = fds._parse_weather(forecast, None, publication_date="2026-12-28", now=_NWS_NOW)["items"][0]
    assert w["period"] == "Tonight" and w["high_f"] is None and w["low_f"] == 37
    assert [o["label"] for o in w["outlook"]] == ["Tuesday", "Wednesday"]


def test_weather_date_outside_the_forecast_is_empty_not_an_error():
    out = fds._parse_weather(_nws_forecast(), None, publication_date="2027-01-10", now=_NWS_NOW)
    assert out["items"] == [] and out["reason"] == "no_forecast_for_date"


def test_weather_stale_forecast_is_an_error():
    # The saved forecast was last updated 2026-12-28 15:53 ET.
    next_night = datetime.fromisoformat("2026-12-29T23:30:00-05:00")
    with pytest.raises(ValueError, match="weather_forecast_stale"):
        fds._parse_weather(_nws_forecast(), None, publication_date="2026-12-29", now=next_night)


@pytest.mark.parametrize("forecast, error", [
    ({"properties": {"periods": []}}, "weather_no_forecast_periods"),
    ({"title": "Unexpected Problem", "status": 503}, "weather_no_forecast_periods"),
    ({"properties": {"periods": [{"name": "Today", "startTime": "nope"}]}}, "weather_bad_period_start"),
    ({"properties": {"periods": [
        {"name": "Today", "startTime": "2026-12-28T06:00:00-05:00", "temperature": None}]}},
     "weather_bad_temperature"),
    ({"properties": {"periods": [
        {"name": "Today", "startTime": "2026-12-28T06:00:00-05:00", "temperature": 8,
         "temperatureUnit": "C", "shortForecast": "Sunny"}]}},
     "weather_unexpected_temperature_unit"),
])
def test_weather_unrecognized_forecast_is_an_error(forecast, error):
    with pytest.raises(ValueError, match=error):
        fds._parse_weather(forecast, None, publication_date="2026-12-28", now=_NWS_NOW)


def test_fetch_weather_is_skipped_for_the_weekly_edition(monkeypatch):
    monkeypatch.setattr(fds, "EDITION", "weekly")
    with patch.object(fds.requests, "get") as get:
        res = fds.fetch_weather()
    assert res.ok is True and res.payload == {"items": [], "reason": "daily_edition_only"}
    get.assert_not_called()


def test_fetch_weather_reports_forecast_http_error(monkeypatch):
    monkeypatch.setattr(fds, "EDITION", "daybook")
    with patch.object(fds.requests, "get", return_value=_response(status_code=503)):
        res = fds.fetch_weather()
    assert res.ok is False and res.error == "http_503"


def test_fetch_weather_uses_fallback_grid_and_survives_an_alerts_outage(monkeypatch):
    monkeypatch.setattr(fds, "EDITION", "daybook")
    monkeypatch.setattr(fds, "PUBLICATION_DATE", "2026-12-29")
    calls = []

    def fake_get(url, **kwargs):
        calls.append(url)
        if url == fds.NWS_POINTS_URL:
            return _response(status_code=500)
        if url == fds.NWS_FORECAST_FALLBACK_URL:
            forecast = _nws_forecast()
            # Keep the staleness guard out of this test whatever day it runs.
            forecast["properties"]["updateTime"] = "2099-01-01T00:00:00+00:00"
            return _response(json_data=forecast)
        return _response(status_code=503)

    with patch.object(fds.requests, "get", side_effect=fake_get):
        res = fds.fetch_weather()
    assert calls == [fds.NWS_POINTS_URL, fds.NWS_FORECAST_FALLBACK_URL, fds.NWS_ALERTS_URL]
    assert res.ok is True and res.payload["alerts_error"] == "http_503"
    assert res.payload["items"][0]["headline"] == "Mostly Sunny"
