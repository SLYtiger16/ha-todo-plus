"""Project already-authorized task due dates into HA all-day events."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Iterable


def project_due_dates(
    tasks: Iterable[dict], start: datetime, end: datetime
) -> list[dict]:
    """Return all-day events intersecting the half-open HA-local time window."""
    if start.tzinfo is None or end.tzinfo is None:
        raise ValueError("calendar bounds must be timezone-aware")
    if start >= end:
        return []
    zone = start.tzinfo
    result = []
    for task in tasks:
        day = date.fromisoformat(task["due"])
        if day == date.max:
            continue
        following = day + timedelta(days=1)
        if (
            datetime.combine(day, time.min, zone) >= end
            or datetime.combine(following, time.min, zone) <= start
        ):
            continue
        result.append({"uid": task["id"], "summary": task["summary"], "start": day, "end": following})
    return sorted(result, key=lambda x: (x["start"], x["summary"].casefold(), x["uid"]))
