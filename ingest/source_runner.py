"""Production adapters. Keep the handoff runner and its legacy parsers intact."""
import json
import re
from datetime import datetime
from difflib import SequenceMatcher
from urllib.parse import urljoin
from bs4 import BeautifulSoup
from icalendar import Calendar
from vendor import runner as r
from source_state import load, save
from cross_source_dedup import _normalize_title

DIR = r.RUN_DIR
warnings = {}


def raw(name):
    return (DIR / ("raw_" + name)).read_text(errors="replace")


def event(source, title, url, start, end=None, location="", description="", host=""):
    return dict(source=source, title=r.clean_html(title), date=r.fmt_date(start.date()),
                end_date=r.fmt_date(end.date()) if end else "",
                time=r.fmt_time(start), end_time=r.fmt_time(end) if end and end > start else "",
                event_url=url, location=location, description=r.clean_html(description)[:1000],
                host=host or source, image_url="", rsvp_link="")


def busboys():
    soup = BeautifulSoup(raw("busboys.html"), "html.parser")
    tiles = soup.select("#events-list .event-tile")
    if not tiles:
        raise ValueError("missing calendar tiles")
    for tile in tiles:
        try:
            a = tile.select_one(".event-title a[href]")
            dates = tile.select_one(".event-date").get_text(strip=True).split(" - ")
            start = datetime.strptime(dates[0], "%b %d, %Y %I:%M %p")
            end = datetime.strptime(dates[1], "%b %d, %Y %I:%M %p") if len(dates)>1 else None
            meta = tile.select_one(".event-meta")
            category, _, venue = (meta.get_text(strip=True) if meta else "").partition("|")
            if start.date() >= r.TODAY:
                yield event("Busboys & Poets", a.get_text(strip=True), a["href"], start, end,
                            location=("Busboys and Poets " + venue.strip()).strip(), description=category)
        except (TypeError, AttributeError, ValueError):
            warnings["Busboys & Poets"] = "Partial: unreadable listing"


def festival():
    for e in Calendar.from_ical(raw("festival_center.ics")).walk("VEVENT"):
        if str(e.get("status")) == "CANCELLED":
            continue
        start = e.decoded("dtstart")
        end = e.decoded("dtend") if "dtend" in e else None
        if isinstance(start, datetime):
            start = start.astimezone(r.ET) if start.tzinfo else start
            if end and end.tzinfo:
                end = end.astimezone(r.ET)
            if start.date() >= r.TODAY:
                yield event("Festival Center", str(e["summary"]), str(e.get("url", "")),
                            start, end, str(e.get("location", "")),
                            str(e.get("description", "")).removeprefix("Events"))
        else:
            warnings["Festival Center"] = "Partial: undated time"


def rhizome():
    data = json.loads(raw("rhizome.json"))
    for item in data["upcoming"]:
        start = datetime.fromtimestamp(item["startDate"]/1000, r.ET)
        if start.date() < r.TODAY:
            continue
        desc = r.clean_html(item.get("excerpt") or item.get("body"))
        title = r.clean_html(item["title"])
        if not re.search(r"\b(mutual aid|collective action|community organizing|political education|"
                         r"social justice|co-op film fest|labor rights|tenant rights|abolition|"
                         r"solidarity fundraiser|fascism|grassroots organizing|climate justice|"
                         r"immigrant rights|direct action|anti-racism|worker cooperatives?)\b",
                         title + " " + desc[:500], re.I):
            continue
        venue = (item.get("location") or {}).get("addressTitle") or ""
        if not venue and not re.search("offsite|online", title + desc[:120], re.I):
            venue = "Rhizome DC"
        # Resolve the venue before removing Rhizome's location cue.
        if not venue and (match := re.search(r"\boffsite at\s+([^*]{1,150})\*", desc[:300], re.I)):
            venue = match.group(1).strip()
        title = re.sub(r"^offsite\s*:\s*", "", title, flags=re.I) or title
        end = datetime.fromtimestamp(item["endDate"]/1000, r.ET) if item.get("endDate") else None
        yield event("Rhizome DC", title, urljoin("https://www.rhizomedc.org", item["fullUrl"]),
                    start, end, venue, desc)


def mobilize():
    good = 0
    for path in DIR.glob("raw_mobilize_*.json"):
        oid = int(path.stem.split("_")[-1])
        data = json.loads(path.read_text())
        if not isinstance(data.get("data"), list):
            continue
        good += 1
        if data.get("next"):
            warnings["Mobilize"] = "Partial: additional pages"
        for e in data["data"]:
            loc = e.get("location") or {}
            local = loc.get("region") == "DC"
            virtual = e.get("is_virtual")
            if virtual:
                if not (local or oid in (1723, 34282) or
                        re.search(r"\b(DC|Washington,? D\.C\.|District of Columbia)\b", e["title"])):
                    continue
            elif not local:
                continue
            address = ", ".join(v for v in [loc.get("venue"), *(loc.get("address_lines") or []),
                                             loc.get("locality"), loc.get("region")] if v)
            for slot in e.get("timeslots") or []:
                start = datetime.fromtimestamp(slot["start_date"], r.ET)
                if start <= r.NOW or slot.get("is_cancelled"):
                    continue
                end = datetime.fromtimestamp(slot["end_date"], r.ET) if slot.get("end_date") else None
                row = event("Mobilize", e["title"], e["browser_url"], start, end,
                            "Online" if virtual else address, e.get("description"),
                            (e.get("sponsor") or {}).get("name"))
                row["recurring"] = len(e["timeslots"]) > 1
                yield row
    if good < 7:
        warnings["Mobilize"] = f"Partial: {good}/7 groups" if good else "Failed"


def checked(source, parser):
    if source == "Metro DC DSA":
        stats = json.loads((DIR / "dsa_stats.json").read_text())
        if not stats["links"]:
            raise ValueError("no group links")
        if stats["failed"]:
            warnings[source] = f"Partial: {stats['failed']} unreadable"
    if source == "Grassroots DC":
        details = json.loads(raw("grassroots_details.json"))
        if any(d.get("error") for d in details.values()):
            warnings[source] = "Partial: detail fetch"
    markers = {"PopVille": ("popville.html", "event-list-item"),
               "Grassroots DC": ("grassroots.html", "eventlist-event"),
               "The 51st": ("the_51st.xml", "<item")}
    if source in markers:
        name, marker = markers[source]
        if marker not in raw(name):
            raise ValueError("missing list markup")
    if source == "Free DC" and not {"upcoming", "items"}.intersection(json.loads(raw("freedc.json"))):
        raise ValueError("missing events")
    result = list(parser())
    if not result and source in {"Busboys & Poets", "PopVille"}:
        warnings[source] = "Check: no usable upcoming dates"
    if source == "Busboys & Poets":
        result = list({(e["event_url"],e["date"],e["time"]):e for e in result}.values())
    return result


def main():
    sources = {"Free DC": r.parse_freedc, "Grassroots DC": r.parse_grassroots,
               "PopVille": r.parse_popville, "Busboys & Poets": busboys,
               "Festival Center": festival, "Rhizome DC": rhizome, "Mobilize": mobilize,
               "Metro DC DSA": lambda: r._parse_metro_dc_dsa_ext(DIR, r.TODAY),
               "The 51st": lambda: r._parse_the_51st_ext(DIR, r.TODAY)}
    existing = json.loads((DIR / "existing_rows.json").read_text())
    seen = {(s, r.normalize_title(t), d, tm if s == "Mobilize" else "") for s,t,d,tm in existing}
    excluded = DIR / "excluded.json"
    blocked = set()
    if excluded.exists():
        for s,url,d,tm in json.loads(excluded.read_text()):
            if url:
                blocked.add((s,url,d,tm if s == "Mobilize" else ""))
        excluded.unlink()
    pairs, low, high = r.load_trumba()
    last = load("last")
    health, new, needs = {}, [], []
    for source, parser in sources.items():
        try:
            events = checked(source, parser)
        except Exception as error:
            print(source, "failure:", error)
            events = []
            warnings[source] = "Failed: fetch or parse"
        if source not in warnings:
            last[source] = r.RUN_DATE_ISO
        health[source] = dict(found=len(events), status=warnings.get(source, "OK"),
                              last=last.get(source, "unknown"))
        print(source, health[source])
        for e in events:
            if source == "Free DC" and not e["title"].lower().startswith("free dc"):
                e["title"] = "Free DC " + e["title"]
            tm = e["time"] if source == "Mobilize" else ""
            key = source, r.normalize_title(e["title"]), e["date"], tm
            if key in seen or (source,e["event_url"],e["date"],tm) in blocked:
                continue
            seen.add(key)
            if source in {"Festival Center", "Rhizome DC", "Mobilize", "Busboys & Poets", "PopVille"}:
                title = _normalize_title(e["title"])
                if any(s == source and d == e["date"] and (not tm or not time or time == tm)
                       and SequenceMatcher(None, title, _normalize_title(t)).ratio() >= .95
                       for s,t,d,time in existing):
                    continue
            e["movement_calendar"] = r.trumba_match(e["title"], e["date"], pairs, low, high)
            classify = source in {"PopVille", "Busboys & Poets"}
            e["submit"] = "Don't Submit" if classify or e["movement_calendar"] == "Posted" else "Submit"
            if classify:
                needs.append(e)
            new.append(e)
    save("last", last)
    for name, content in [("source_health",health), ("new_events",new), ("needs_llm",needs)]:
        (DIR / f"{name}.json").write_text(json.dumps(content, indent=1))


if __name__ == "__main__":
    main()
