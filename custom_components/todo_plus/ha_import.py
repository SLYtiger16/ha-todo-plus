"""Read-only discovery and mapping of Home Assistant todo.* lists."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any

from .domain import MAX_NOTES, MAX_TITLE, TaskError, _id, _new_task

TODO_DOMAIN = "todo"
GET_ITEMS = "get_items"
ITEM_STATUSES = ["needs_action", "completed"]
MAX_IMPORT_LISTS = 50


def is_todo_entity(entity_id: Any) -> bool:
    if not isinstance(entity_id, str) or not entity_id.startswith("todo."):
        return False
    object_id = entity_id[5:]
    return bool(object_id) and "." not in object_id and " " not in object_id


def due_date(value: Any) -> str | None:
    """Keep a calendar day; datetime dues collapse to YYYY-MM-DD without shifting."""
    if value in (None, ""):
        return None
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        text = value.strip()
        if len(text) >= 10:
            try:
                parsed = date.fromisoformat(text[:10])
            except ValueError:
                return None
            if parsed.isoformat() == text[:10]:
                return parsed.isoformat()
    return None


def _status(value: Any) -> str:
    raw = getattr(value, "value", value)
    return str(raw or "needs_action").strip().lower()


def _clip(value: Any, maximum: int, *, blank: bool = False) -> str:
    text = "" if value is None else str(value)
    text = text if blank else text.strip()
    if len(text) > maximum:
        text = text[:maximum]
    if not blank:
        text = text.strip()
    return text


def item_uid(entity_id: str, item: dict) -> str:
    uid = item.get("uid")
    if isinstance(uid, str) and uid.strip():
        return uid.strip()[:200]
    summary = _clip(item.get("summary"), MAX_TITLE, blank=True)
    due = due_date(item.get("due")) or ""
    status = _status(item.get("status"))
    description = _clip(item.get("description"), MAX_NOTES, blank=True)
    return f"fallback:{entity_id}|{summary}|{due}|{status}|{description}"[:200]


def map_item(entity_id: str, item: Any) -> dict | None:
    if not isinstance(item, dict):
        return None
    title = _clip(item.get("summary"), MAX_TITLE)
    if not title:
        return None
    notes = _clip(item.get("description"), MAX_NOTES, blank=True)
    return {
        "uid": item_uid(entity_id, item),
        "title": title,
        "notes": notes,
        "due": due_date(item.get("due")),
        "completed": _status(item.get("status")) == "completed",
    }


def items_from_response(response: Any, entity_id: str) -> list[dict]:
    if not isinstance(response, dict):
        return []
    bucket = response.get(entity_id, response)
    raw = bucket.get("items") if isinstance(bucket, dict) else None
    if not isinstance(raw, list):
        return []
    mapped = []
    for item in raw:
        parsed = map_item(entity_id, item)
        if parsed:
            mapped.append(parsed)
    return mapped


def _friendly_name(state: Any, entity_id: str) -> str:
    attributes = getattr(state, "attributes", None) or {}
    name = attributes.get("friendly_name") if isinstance(attributes, dict) else None
    clipped = _clip(name, MAX_TITLE)
    return clipped or entity_id


def todo_states(hass) -> list[Any]:
    states = getattr(hass, "states", None)
    if states is None:
        return []
    try:
        found = list(states.async_all(TODO_DOMAIN))
    except TypeError:
        found = [state for state in states.async_all() if is_todo_entity(getattr(state, "entity_id", ""))]
    return [state for state in found if is_todo_entity(getattr(state, "entity_id", ""))]


async def fetch_items(hass, entity_id: str) -> list[dict]:
    """Read items through todo.get_items. Never writes to the source entity."""
    if not is_todo_entity(entity_id):
        raise TaskError("Choose a Home Assistant to-do list")
    services = getattr(hass, "services", None)
    if services is None or not hasattr(services, "async_call"):
        raise TaskError("Home Assistant to-do lists are unavailable")
    response = await services.async_call(
        TODO_DOMAIN,
        GET_ITEMS,
        {"status": list(ITEM_STATUSES)},
        blocking=True,
        return_response=True,
        target={"entity_id": entity_id},
    )
    return items_from_response(response, entity_id)


async def discover_lists(hass) -> list[dict]:
    result = []
    for state in todo_states(hass):
        entity_id = state.entity_id
        entry = {
            "entity_id": entity_id,
            "name": _friendly_name(state, entity_id),
            "open": 0,
            "completed": 0,
            "available": getattr(state, "state", None) not in {"unavailable", "unknown"},
        }
        try:
            items = await fetch_items(hass, entity_id)
        except Exception:
            entry["available"] = False
            result.append(entry)
            continue
        entry["open"] = sum(1 for item in items if not item["completed"])
        entry["completed"] = sum(1 for item in items if item["completed"])
        result.append(entry)
    result.sort(key=lambda item: (item["name"].casefold(), item["entity_id"]))
    return result


def normalize_entity_ids(value: Any) -> list[str]:
    if not isinstance(value, list) or not value:
        raise TaskError("Select at least one Home Assistant to-do list")
    if len(value) > MAX_IMPORT_LISTS:
        raise TaskError(f"Import at most {MAX_IMPORT_LISTS} lists at a time")
    entity_ids = []
    seen = set()
    for entity_id in value:
        if not is_todo_entity(entity_id):
            raise TaskError("Choose Home Assistant to-do lists only")
        if entity_id not in seen:
            seen.add(entity_id)
            entity_ids.append(entity_id)
    return entity_ids


async def collect_sources(hass, entity_ids: list[str]) -> tuple[list[dict], list[dict]]:
    known = {state.entity_id: state for state in todo_states(hass)}
    sources, failed = [], []
    for entity_id in entity_ids:
        state = known.get(entity_id)
        if state is None:
            failed.append({"entity_id": entity_id, "error": "List not found"})
            continue
        try:
            items = await fetch_items(hass, entity_id)
        except Exception as err:
            failed.append({"entity_id": entity_id, "error": str(err) or "Unable to read this list"})
            continue
        sources.append({
            "entity_id": entity_id,
            "name": _friendly_name(state, entity_id),
            "items": items,
        })
    return sources, failed


def _owned_source_list(data: dict, user: str, entity_id: str) -> dict | None:
    for item in data["lists"].values():
        if item.get("owner_id") == user and item.get("_ha_source") == entity_id:
            return item
    return None


def _existing_uids(data: dict, list_id: str, entity_id: str) -> set[str]:
    return {
        task["_ha_uid"]
        for task in data["tasks"].values()
        if task.get("list_id") == list_id and task.get("_ha_entity") == entity_id and task.get("_ha_uid")
    }


def import_into(data: dict, user: str, sources: list[dict], include_completed: bool, now: datetime) -> dict:
    """Copy mapped HA items into To-do Plus. Source lists are not consulted here."""
    lists_imported = 0
    lists_reused = 0
    tasks_imported = 0
    tasks_skipped = 0
    imported_lists = []

    for source in sources:
        entity_id = source["entity_id"]
        existing = _owned_source_list(data, user, entity_id)
        if existing is None:
            list_id = _id()
            data["lists"][list_id] = {
                "id": list_id,
                "name": _clip(source.get("name"), MAX_TITLE) or entity_id,
                "owner_id": user,
                "group_id": None,
                "is_default": False,
                "shares": {},
                "_ha_source": entity_id,
            }
            lists_imported += 1
            destination = data["lists"][list_id]
        else:
            destination = existing
            lists_reused += 1
        known = _existing_uids(data, destination["id"], entity_id)
        created_here = 0
        skipped_here = 0
        for item in source.get("items") or []:
            if item.get("completed") and not include_completed:
                continue
            uid = item.get("uid")
            if not uid or uid in known:
                tasks_skipped += 1
                skipped_here += 1
                continue
            task = _new_task(destination["id"], item["title"], now)
            task["notes"] = item.get("notes") or ""
            task["due"] = item.get("due")
            task["_anchor"] = task["due"]
            task["_ha_entity"] = entity_id
            task["_ha_uid"] = uid
            if item.get("completed"):
                task["completed"] = True
                task["completed_at"] = now.isoformat()
            data["tasks"][task["id"]] = task
            known.add(uid)
            tasks_imported += 1
            created_here += 1
        imported_lists.append({
            "entity_id": entity_id,
            "list_id": destination["id"],
            "name": destination["name"],
            "tasks_imported": created_here,
            "tasks_skipped": skipped_here,
        })

    return {
        "completed_transition": False,
        "lists_imported": lists_imported,
        "lists_reused": lists_reused,
        "tasks_imported": tasks_imported,
        "tasks_skipped": tasks_skipped,
        "lists": imported_lists,
        "failed": [],
    }
