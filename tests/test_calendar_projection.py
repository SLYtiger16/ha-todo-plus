import importlib.util
from datetime import date, datetime
from pathlib import Path
from unittest import TestCase
from zoneinfo import ZoneInfo

path = Path(__file__).resolve().parents[1] / "custom_components" / "todo_plus" / "calendar_projection.py"
spec = importlib.util.spec_from_file_location("calendar_projection", path)
projection = importlib.util.module_from_spec(spec)
spec.loader.exec_module(projection)
project = projection.project_due_dates
ZONE = ZoneInfo("America/Chicago")


def instant(day, hour=0):
    return datetime(2027, 3, day, hour, tzinfo=ZONE)


class CalendarProjectionTest(TestCase):
    records = [
        {"id":"public","due":"2027-03-14","summary":"Task due","notes":"never export"},
        {"id":"next","due":"2027-03-15","summary":"Next"},
    ]

    def test_no_records(self):
        self.assertEqual(project([], instant(13), instant(16)), [])

    def test_all_day_and_minimal_fields(self):
        self.assertEqual(project(self.records, instant(14), instant(15)),
            [{"uid":"public","summary":"Task due","start":date(2027,3,14),"end":date(2027,3,15)}])

    def test_exclusive_bounds_and_dst(self):
        self.assertEqual(project(self.records, instant(13), instant(14)), [])
        self.assertEqual([e["uid"] for e in project(self.records, instant(14, 21), instant(15, 10))],
                         ["public", "next"])
        self.assertEqual([e["uid"] for e in project(self.records, instant(15), instant(16))],
                         ["next"])
