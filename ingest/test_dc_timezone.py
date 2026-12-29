import json
import os
import unittest
from datetime import date, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch


class IngestTimeTest(unittest.TestCase):
    def test_timestamp_sources(self):
        with TemporaryDirectory() as folder, patch.dict(os.environ, {"RUN_DIR": folder}):
            from vendor import runner

            root = Path(folder)
            with patch.object(runner, "RUN_DIR", root), patch.object(runner, "TODAY", date(2026, 1, 1)):
                for utc, start, end in [
                    ("2027-01-08T00:00", "7:00 PM", "8:00 PM"),
                    ("2027-07-07T23:00", "7:00 PM", "8:00 PM"),
                    ("2027-03-14T06:30", "1:30 AM", "3:30 AM"),
                    ("2027-11-07T07:30", "2:30 AM", "3:30 AM"),
                ]:
                    with self.subTest(utc=utc):
                        dt = datetime.fromisoformat(utc + "+00:00")
                        stamp = int(dt.timestamp())
                        (root / "raw_freedc.json").write_text(json.dumps({"upcoming": [{
                            "startDate": stamp * 1000, "endDate": (stamp + 3600) * 1000,
                            "title": "Sample",
                        }]}))
                        (root / "raw_mobilize_93.json").write_text(json.dumps({"data": [{
                            "location": {"region": "DC"}, "timeslots": [{"start_date": stamp}],
                        }]}))
                        (root / "raw_festival_center.ics").write_text(
                            f"BEGIN:VEVENT\nSUMMARY:Sample\nDTSTART:{dt:%Y%m%dT%H%M%SZ}\nEND:VEVENT\n"
                        )
                        event = runner.parse_freedc()[0]
                        self.assertEqual((event["time"], event["end_time"]), (start, end))
                        if utc.startswith("2027-01"):
                            self.assertEqual(event["date"], "1/7/2027")
                        self.assertEqual(runner.parse_mobilize()[0]["time"], start)
                        self.assertEqual(runner.parse_festival_center()[0]["time"], start)
