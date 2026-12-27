"""Local task model with no Home Assistant dependency."""
from __future__ import annotations

import calendar
from copy import deepcopy
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

UTC = timezone.utc
FREQUENCIES = {"daily", "weekdays", "weekly", "monthly", "yearly"}
TASK_FIELDS = {"title", "list_id", "notes", "completed", "important", "due", "reminder", "tags", "steps", "repeat", "assigned_to"}
MAX_TITLE = 240
MAX_NOTES = 20_000


class TaskError(ValueError):
    """User-readable validation failure."""


def empty() -> dict:
    return {"groups": {}, "lists": {}, "tasks": {}, "users": {}}


def _id() -> str:
    return uuid4().hex


def _string(value: Any, maximum: int, *, blank: bool = False) -> str:
    if not isinstance(value, str) or len(value) > maximum or (not blank and not value.strip()):
        raise TaskError(f"Expected text of at most {maximum} characters")
    return value if blank else value.strip()


def _boolean(value: Any) -> bool:
    if type(value) is not bool:
        raise TaskError("Expected true or false")
    return value


def _date(value: Any) -> date:
    try:
        parsed = date.fromisoformat(value)
        if parsed.isoformat() == value:
            return parsed
    except (ValueError, TypeError):
        pass
    raise TaskError("Use YYYY-MM-DD for due dates")


def _zone(value: Any) -> ZoneInfo:
    if not isinstance(value, str) or not value or len(value) > 100:
        raise TaskError("Use an IANA time zone, such as America/Chicago")
    try:
        return ZoneInfo(value)
    except (ValueError, ZoneInfoNotFoundError):
        raise TaskError("Use a valid IANA time zone") from None


def _local_wall(wall: datetime, zone: ZoneInfo) -> datetime:
    # fold=0 chooses the earlier instance of repeated wall times. Imaginary
    # times roll forward by the DST gap after a UTC round trip.
    return wall.replace(tzinfo=zone, fold=0).astimezone(UTC).astimezone(zone)


def _reminder(value: Any, zone: ZoneInfo) -> datetime:
    try:
        if not isinstance(value, str) or "T" not in value:
            raise ValueError
        result = datetime.fromisoformat(value)
        if not result.tzinfo:
            result = _local_wall(result, zone)
        return result
    except (TypeError, ValueError, OverflowError):
        raise TaskError("Use an ISO date and time for reminders") from None


def _repeat(value: Any, zone: str) -> dict | None:
    if value is None:
        return None
    if not isinstance(value, dict) or set(value) - {"frequency", "interval", "timezone"}:
        raise TaskError("Invalid recurrence settings")
    frequency = value.get("frequency")
    interval = value.get("interval", 1)
    if not isinstance(frequency, str) or frequency not in FREQUENCIES or type(interval) is not int or not 1 <= interval <= 365:
        raise TaskError("Choose a recurrence frequency and interval between 1 and 365")
    return {"frequency": frequency, "interval": interval, "timezone": _zone(value.get("timezone") or zone).key}


def _next_day(day: date, repeat: dict, anchor: date) -> date:
    count = repeat["interval"]
    frequency = repeat["frequency"]
    if frequency == "daily":
        return day + timedelta(days=count)
    if frequency == "weekdays":
        # Jump the full business weeks first, then count the remainder.
        if day.weekday() < 5:
            weeks, count = divmod(count, 5)
            day += timedelta(weeks=weeks)
        while count:
            day += timedelta(days=1)
            if day.weekday() < 5:
                count -= 1
        return day
    if frequency == "weekly":
        return day + timedelta(weeks=count)
    if frequency == "monthly":
        months = day.year * 12 + day.month - 1 + count
        year, month = divmod(months, 12)
        month += 1
    else:
        year, month = day.year + count, anchor.month
    return date(year, month, min(anchor.day, calendar.monthrange(year, month)[1]))


def _steps(value: Any, before: list[dict]) -> list[dict]:
    if not isinstance(value, list) or len(value) > 200:
        raise TaskError("A task can have at most 200 steps")
    known = {s["id"] for s in before}
    result, seen = [], set()
    for step in value:
        if not isinstance(step, dict) or set(step) - {"id", "title", "completed"}:
            raise TaskError("Invalid task step")
        step_id = step.get("id")
        # Client-generated opaque ids are accepted only as new ids on this task.
        if step_id is None:
            step_id = _id()
        else:
            step_id = _string(step_id, 100)
            if step_id not in known and any(not (c.isascii() and (c.isalnum() or c in "-_")) for c in step_id):
                raise TaskError("Invalid step ID")
        if step_id in seen:
            raise TaskError("Duplicate step ID")
        seen.add(step_id)
        result.append({"id": step_id, "title": _string(step.get("title"), MAX_TITLE), "completed": _boolean(step.get("completed", False))})
    return result


def _tags(value: Any) -> list[str]:
    if not isinstance(value, list) or len(value) > 50:
        raise TaskError("A task can have at most 50 tags")
    return list(dict.fromkeys(_string(x, 60) for x in value))


def _role(item: dict, user: str) -> str | None:
    return "owner" if item["owner_id"] == user else item["shares"].get(user)


def _get(table: dict, key: Any, message: str) -> dict:
    item = table.get(key) if isinstance(key, str) else None
    if item is None:
        raise TaskError(message)
    return item


def _list(data: dict, key: Any, user: str, level: str = "viewer") -> dict:
    item = _get(data["lists"], key, "List not found")
    allowed = {"viewer": {"owner", "editor", "viewer"}, "editor": {"owner", "editor"}, "owner": {"owner"}}
    if _role(item, user) not in allowed[level]:
        raise TaskError("List not found or change not permitted")
    return item


def _task(data: dict, key: Any, user: str, level: str = "viewer") -> tuple[dict, dict]:
    task = _get(data["tasks"], key, "Task not found")
    return task, _list(data, task["list_id"], user, level)


def _group(data: dict, key: Any, user: str) -> dict:
    group = _get(data["groups"], key, "Group not found")
    if group["owner_id"] != user:
        raise TaskError("Group not found")
    return group


def _ensure_user(data: dict, user: str, default_zone: str) -> bool:
    if user in data["users"]:
        return False
    data["users"][user] = {"timezone": _zone(default_zone).key, "my_day": {}, "reminder_acks": {}}
    list_id = _id()
    data["lists"][list_id] = {"id": list_id, "name": "Tasks", "owner_id": user, "group_id": None, "shares": {}, "is_default": True}
    return True


def _remove_task(data: dict, task_id: str) -> None:
    del data["tasks"][task_id]
    for settings in data["users"].values():
        for selected in settings["my_day"].values():
            if task_id in selected:
                selected.remove(task_id)
        settings["reminder_acks"].pop(task_id, None)


def _prune(settings: dict, today: date) -> None:
    cutoff = (today - timedelta(days=30)).isoformat()
    settings["my_day"] = {day: tasks for day, tasks in settings["my_day"].items() if day >= cutoff}


def _new_task(list_id: str, title: Any, now: datetime) -> dict:
    return {"id": _id(), "list_id": list_id, "title": _string(title, MAX_TITLE), "notes": "",
            "completed": False, "important": False, "due": None, "reminder": None, "tags": [],
            "steps": [], "repeat": None, "assigned_to": None, "created_at": now.isoformat(),
            "updated_at": now.isoformat(), "completed_at": None, "_anchor": None, "_reminder_wall": None,
            "_next_occurrence": None}


def _advance(task: dict, now: datetime) -> dict | None:
    if not task["repeat"] or not task["due"]:
        return None
    day = _date(task["due"])
    anchor = _date(task["_anchor"]) if task["_anchor"] else day
    zone = _zone(task["repeat"]["timezone"])
    reference = max(day, now.astimezone(zone).date())
    projected = day
    try:
        while projected <= reference:
            if task["repeat"]["frequency"] in {"daily", "weekly"}:
                # Skip elapsed intervals in constant time.
                stride = task["repeat"]["interval"] * (7 if task["repeat"]["frequency"] == "weekly" else 1)
                projected += timedelta(days=((reference - projected).days // stride + 1) * stride)
            else:
                projected = _next_day(projected, task["repeat"], anchor)
        next_task = deepcopy(task)
        next_task.update(id=_id(), due=projected.isoformat(), completed=False, completed_at=None,
                         created_at=now.isoformat(), updated_at=now.isoformat(), _next_occurrence=None,
                         _anchor=anchor.isoformat())
        for step in next_task["steps"]:
            step.update(id=_id(), completed=False)
        if task["reminder"]:
            local = _reminder(task["reminder"], zone).astimezone(zone)
            offset = (local.date() - day).days
            wall_time = time.fromisoformat(task["_reminder_wall"]) if task["_reminder_wall"] else local.time()
            next_task["reminder"] = _local_wall(datetime.combine(projected + timedelta(days=offset), wall_time), zone).isoformat()
        return next_task
    except (ValueError, OverflowError):
        raise TaskError("Next recurrence is outside the supported date range") from None


def _changes(task: dict, changes: Any, data: dict, user: str, zone: ZoneInfo, now: datetime) -> bool:
    if not isinstance(changes, dict) or set(changes) - TASK_FIELDS:
        raise TaskError("Unrecognized task changes")
    if "list_id" in changes:
        destination = _list(data, changes["list_id"], user, "editor")
        if destination["id"] != task["list_id"]:
            source = _list(data, task["list_id"], user, "owner")
            # An editor cannot move a task into a list with a different audience.
            if destination["owner_id"] != user:
                raise TaskError("You must own both lists to move this task")
            if source["shares"] != destination["shares"]:
                raise TaskError("Move between lists with different access is not supported")
            task["list_id"] = destination["id"]
    if "title" in changes:
        task["title"] = _string(changes["title"], MAX_TITLE)
    if "notes" in changes:
        task["notes"] = _string(changes["notes"], MAX_NOTES, blank=True)
    if "important" in changes:
        task["important"] = _boolean(changes["important"])
    if "repeat" in changes:
        new_repeat = _repeat(changes["repeat"], zone.key)
        if task["repeat"] != new_repeat:
            task["repeat"] = new_repeat
            task["_anchor"] = task["due"]
    if "due" in changes:
        supplied_due = changes["due"]
        new_due = _date(supplied_due).isoformat() if supplied_due not in (None, "") else None
        # Some clients submit a complete editor payload on every save.
        if new_due != task["due"] or not task["_anchor"]:
            task["_anchor"] = new_due
        task["due"] = new_due
    if task["repeat"] and not task["due"]:
        raise TaskError("A repeating task needs a due date")
    if "reminder" in changes:
        supplied_reminder = changes["reminder"]
        if supplied_reminder != task["reminder"]:
            reminder_zone = _zone(task["repeat"]["timezone"]) if task["repeat"] else zone
            reminder = _reminder(supplied_reminder, reminder_zone) if supplied_reminder not in (None, "") else None
            task["reminder"] = reminder.isoformat() if reminder else None
            task["_reminder_wall"] = reminder.astimezone(reminder_zone).time().isoformat() if reminder else None
            # For an imaginary local input, retain the requested wall clock for future occurrences.
            if reminder and isinstance(supplied_reminder, str):
                wall = datetime.fromisoformat(supplied_reminder)
                if wall.tzinfo is None:
                    task["_reminder_wall"] = wall.time().isoformat()
    if "tags" in changes:
        task["tags"] = _tags(changes["tags"])
    if "steps" in changes:
        task["steps"] = _steps(changes["steps"], task["steps"])
    if "assigned_to" in changes:
        assign = changes["assigned_to"]
        task_list = data["lists"][task["list_id"]]
        if assign is not None and (not isinstance(assign, str) or _role(task_list, assign) is None):
            raise TaskError("Assign only to a member of this list")
        task["assigned_to"] = assign
    transition = False
    if "completed" in changes:
        complete = _boolean(changes["completed"])
        transition = complete and not task["completed"]
        if complete != task["completed"]:
            task["completed"] = complete
            task["completed_at"] = now.isoformat() if complete else None
        if transition and not task["_next_occurrence"]:
            next_task = _advance(task, now)
            if next_task:
                task["_next_occurrence"] = next_task["id"]
                data["tasks"][next_task["id"]] = next_task
    task["updated_at"] = now.isoformat()
    return transition


def view(data: dict, user: str, now: datetime) -> dict:
    settings = data["users"][user]
    zone = _zone(settings["timezone"])
    local = now.astimezone(zone)
    today = local.date().isoformat()
    yesterday = (local.date() - timedelta(days=1)).isoformat()
    memberships = settings["my_day"]
    lists = {key: item for key, item in data["lists"].items() if _role(item, user)}
    result_lists = []
    for item in lists.values():
        role = _role(item, user)
        visible = {k: v for k, v in item.items() if k not in {"shares", "calendar_visibility"} and not k.startswith("_")}
        if role != "owner":
            visible["group_id"] = None  # Groups are private to their owners.
        else:
            visible["shares"] = deepcopy(item["shares"])
            visible["calendar_visibility"] = item.get("calendar_visibility", "off")
        visible["role"] = role
        result_lists.append(visible)
    tasks = {key: {k: v for k, v in task.items() if not k.startswith("_")}
             for key, task in data["tasks"].items() if task["list_id"] in lists}
    selected = [key for key in memberships.get(today, ()) if key in tasks]
    resuggest = [key for key in memberships.get(yesterday, ())
                 if key in tasks and key not in selected and not tasks[key]["completed"]]
    pending = [t for t in tasks.values() if not t["completed"]]
    suggested = sorted(
        (t for t in pending if t["id"] not in selected and t["id"] not in resuggest
         and (t["important"] or (t["due"] and t["due"] <= today))),
        key=lambda t: (t["due"] or "9999-12-31", not t["important"], t["created_at"], t["id"]),
    )
    reminders = [t["id"] for t in pending if t["reminder"] and (
        _reminder(t["reminder"], zone).astimezone(UTC) <= now.astimezone(UTC)
        and settings["reminder_acks"].get(t["id"]) != t["reminder"]
    )]
    # Calculate tomorrow's local boundary, not a fixed 24-hour delay.
    next_midnight = _local_wall(datetime.combine(local.date() + timedelta(days=1), time.min), zone).isoformat()
    return deepcopy({
        "today": today, "timezone": zone.key, "next_midnight": next_midnight, "user_id": user,
        "groups": [g for g in data["groups"].values() if g["owner_id"] == user],
        "lists": result_lists, "tasks": list(tasks.values()), "my_day": selected,
        "suggestions": resuggest + [t["id"] for t in suggested],
        "reminders_due": reminders,
        "smart": {
            "important": [t["id"] for t in pending if t["important"]],
            "planned": [t["id"] for t in pending if t["due"] or t["reminder"]],
            "assigned_to_me": [t["id"] for t in pending if t["assigned_to"] == user],
            "completed": [t["id"] for t in tasks.values() if t["completed"]],
        },
    })


def _validate_group_parent(data: dict, parent_id: Any, user: str, moving: str | None) -> None:
    visited = {moving} if moving else set()
    while parent_id is not None:
        group = _group(data, parent_id, user)
        if group["id"] in visited:
            raise TaskError("A group cannot contain itself or one of its ancestors")
        visited.add(group["id"])
        parent_id = group["parent_id"]


def apply(data: dict, user: str, action: str, payload: Any, now: datetime, *, active_users: set[str] | None = None) -> dict:
    """Apply a validated action to a transaction copy, returning scalar ack values."""
    if not isinstance(payload, dict):
        raise TaskError("Action data must be an object")
    settings = data["users"][user]
    zone = _zone(settings["timezone"])
    today = now.astimezone(zone).date()
    ack = {"completed_transition": False}

    if action == "set_timezone":
        settings["timezone"] = _zone(payload.get("timezone")).key
    elif action in {"create_group", "update_group", "delete_group"}:
        if action == "create_group":
            parent = payload.get("parent_id")
            _validate_group_parent(data, parent, user, None)
            key = _id()
            data["groups"][key] = {"id": key, "name": _string(payload.get("name"), MAX_TITLE),
                                   "owner_id": user, "parent_id": parent}
            ack["group_id"] = key
        else:
            group = _group(data, payload.get("group_id"), user)
            key = group["id"]
            if action == "update_group":
                if "name" in payload:
                    group["name"] = _string(payload["name"], MAX_TITLE)
                if "parent_id" in payload:
                    parent = payload["parent_id"]
                    _validate_group_parent(data, parent, user, key)
                    group["parent_id"] = parent
            else:
                for item in data["lists"].values():
                    if item["group_id"] == key:
                        item["group_id"] = group["parent_id"]
                for child in data["groups"].values():
                    if child["parent_id"] == key:
                        child["parent_id"] = group["parent_id"]
                del data["groups"][key]
    elif action in {"create_list", "update_list", "delete_list", "share_list"}:
        if action == "create_list":
            group = payload.get("group_id")
            if group is not None:
                _group(data, group, user)
            key = _id()
            data["lists"][key] = {"id": key, "name": _string(payload.get("name"), MAX_TITLE), "owner_id": user,
                                  "group_id": group, "is_default": False, "shares": {}}
            ack["list_id"] = key
        else:
            item = _list(data, payload.get("list_id"), user, "owner")
            if action == "delete_list":
                if item["is_default"]:
                    raise TaskError("The default Tasks list cannot be deleted")
                for key in [t["id"] for t in data["tasks"].values() if t["list_id"] == item["id"]]:
                    _remove_task(data, key)
                del data["lists"][item["id"]]
            elif action == "share_list":
                share = payload.get("user_id")
                role = payload.get("role")
                if not isinstance(share, str) or share == user or not isinstance(role, (str, type(None))) or role not in {None, "editor", "viewer"}:
                    raise TaskError("Choose a different active Home Assistant user and a valid role")
                if role is None:
                    item["shares"].pop(share, None)
                    for t in data["tasks"].values():
                        if t["list_id"] == item["id"] and t["assigned_to"] == share:
                            t["assigned_to"] = None
                else:
                    if active_users is None or share not in active_users:
                        raise TaskError("The recipient is not an active Home Assistant user")
                    item["shares"][share] = role
            else:
                if "calendar_visibility" in payload:
                    visibility = payload["calendar_visibility"]
                    if not isinstance(visibility, str) or visibility not in {"off", "busy", "title"}:
                        raise TaskError("Calendar visibility must be off, busy or title")
                    item["calendar_visibility"] = visibility
                if "name" in payload:
                    item["name"] = _string(payload["name"], MAX_TITLE)
                if "group_id" in payload:
                    group = payload["group_id"]
                    if group is not None:
                        _group(data, group, user)
                    item["group_id"] = group
    elif action in {"create_task", "update_task", "delete_task", "set_my_day", "ack_reminder"}:
        if action == "create_task":
            add_to_day = _boolean(payload.get("my_day", False))
            if add_to_day and payload.get("date", today.isoformat()) != today.isoformat():
                raise TaskError("My Day changed at midnight; refresh and try again")
            key = payload.get("list_id")
            item = _list(data, key, user, "editor")
            task = _new_task(item["id"], payload.get("title"), now)
            changes = {k: v for k, v in payload.items() if k in TASK_FIELDS - {"title", "list_id"}}
            extra = payload.get("changes", {})
            if not isinstance(extra, dict) or "list_id" in extra:
                raise TaskError("Invalid create-task metadata")
            changes.update(extra)
            data["tasks"][task["id"]] = task
            ack["completed_transition"] = _changes(task, changes, data, user, zone, now)
            ack["task_id"] = task["id"]
            if add_to_day:
                settings["my_day"].setdefault(today.isoformat(), []).append(task["id"])
        else:
            is_write = action in {"update_task", "delete_task"}
            task, _ = _task(data, payload.get("task_id"), user, "editor" if is_write else "viewer")
            if action == "update_task":
                ack["completed_transition"] = _changes(task, payload.get("changes"), data, user, zone, now)
            elif action == "delete_task":
                _remove_task(data, task["id"])
            elif action == "set_my_day":
                if payload.get("date", today.isoformat()) != today.isoformat():
                    raise TaskError("My Day changed at midnight; refresh and try again")
                selected = settings["my_day"].setdefault(today.isoformat(), [])
                if _boolean(payload.get("selected", True)):
                    if task["id"] not in selected:
                        selected.append(task["id"])
                elif task["id"] in selected:
                    selected.remove(task["id"])
            elif task["reminder"]:
                settings["reminder_acks"][task["id"]] = task["reminder"]
    else:
        raise TaskError("Unknown action")
    _prune(settings, today)
    return ack
