import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault("RUN_DIR", ".")
import classify_llm as c
import source_state
import source_runner as s
from cross_source_dedup import dedupe


class AuditTest(unittest.TestCase):
    def test_rhizome_offsite(self):
        item = dict(title="Offsite: Mutual Aid", startDate=4070952000000, fullUrl="/event")
        items = [dict(item, excerpt="6pm * offsite at Takoma DC Library * RSVP"),
                 item, dict(item, title="Mutual Aid: Offsite: Panel")]
        with patch.object(s, "raw", return_value=json.dumps(dict(upcoming=items))):
            self.assertEqual([(e["title"], e["location"]) for e in s.rhizome()],
                             [("Mutual Aid", "Takoma DC Library"), ("Mutual Aid", ""),
                              ("Mutual Aid: Offsite: Panel", "")])

    def test_bounded_retry(self):
        with patch.object(c.time, "sleep"), patch.object(c, "_sonar_call", return_value="bad") as call:
            self.assertEqual(c.classify_batch([{}]*20), [""]*20)
            self.assertEqual(call.call_count, 2)

    def test_verdict_cache(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            rows = [dict(source="PopVille", title=t, date="1/1/2099") for t in ("A","B","C")]
            (root/"needs_llm.json").write_text(json.dumps(rows))
            (root/"new_events.json").write_text(json.dumps(rows))
            with patch.object(source_state, "ROOT", root), patch.multiple(
                    c, NEEDS_LLM=root/"needs_llm.json", NEW_EVENTS=root/"new_events.json",
                    RUN_DIR=root, PPLX_API_KEY="mock"), patch.object(
                    c, "classify_batch", side_effect=[["Submit","Don't Submit",""],["Submit"]]) as call:
                c.main()
                c.main()
                self.assertEqual(call.call_args.args[0], rows[2:])
                self.assertNotEqual(c.fingerprint(rows[0]), c.fingerprint(dict(rows[0],location="new")))
                self.assertEqual(c._parse_verdict("not sure"), "")

    def test_titles(self):
        self.assertTrue(c.reject_title("123 E St NW"))
        self.assertFalse(c.reject_title("Comedy benefit for mutual aid"))
        self.assertFalse(c.reject_title("Author Talk: Organizing for Justice"))

    def test_slots(self):
        data = dict(title="Training", browser_url="https://www.mobilize.us/example/",
                    is_virtual=True, timeslots=[dict(start_date=4070952000+i*3600,
                    end_date=4070955600+i*3600) for i in range(2)])
        with tempfile.TemporaryDirectory() as tmp, patch.object(s, "DIR", Path(tmp)), patch.dict(s.warnings):
            for org in [34282,93]:
                (Path(tmp)/f"raw_mobilize_{org}.json").write_text(json.dumps(dict(data=[data])))
            events = list(s.mobilize())
            self.assertEqual(len(events), 2)
            self.assertEqual(len(dedupe(events)[0]), 2)
            self.assertEqual(events[0]["end_time"],events[1]["time"])

    def test_busboys(self):
        markup = """<div id="events-list"><div class="event-tile">
        <p class="event-date">Jan 2, 2099 7:00 pm</p>
        <h3 class="event-title"><a href="/talk">Panel</a></h3></div></div>"""
        with patch.object(s,"raw",return_value=markup):
            self.assertEqual(list(s.busboys())[0]["time"], "7:00 PM")
