"""Read-only Home Assistant todo.* discovery and import mapping."""
from copy import deepcopy
from datetime import date, datetime
from types import SimpleNamespace
import unittest
from custom_components.todo_plus.domain import TaskError
from custom_components.todo_plus.ha_import import (
    collect_sources,
    discover_lists,
    due_date,
    fetch_items,
    import_into,
    items_from_response,
    map_item,
    normalize_entity_ids,
)
from custom_components.todo_plus.service import TaskService


class MemoryStore:
    data = None

    async def async_load(self):
        return deepcopy(self.data)

    async def async_save(self, data):
        self.data = deepcopy(data)


def item(summary, *, uid=None, status="needs_action", due=None, description=None):
    payload = {"summary": summary, "status": status}
    if uid is not None:
        payload["uid"] = uid
    if due is not None:
        payload["due"] = due
    if description is not None:
        payload["description"] = description
    return payload


class FakeHass:
    def __init__(self, lists):
        self.lists = lists
        self.calls = []
        self.states = SimpleNamespace(async_all=self._states)
        self.services = SimpleNamespace(async_call=self._call)

    def _states(self, domain=None):
        result = []
        for entity_id, spec in self.lists.items():
            if domain and not entity_id.startswith(domain + "."):
                continue
            result.append(SimpleNamespace(
                entity_id=entity_id,
                state=spec.get("state", "0"),
                attributes={"friendly_name": spec.get("name", entity_id)},
            ))
        return result

    async def _call(self, domain, service, data=None, **kwargs):
        self.calls.append({"domain": domain, "service": service, "data": data, **kwargs})
        if domain != "todo" or service != "get_items":
            raise AssertionError(f"Unexpected write or service: {domain}.{service}")
        entity_id = (kwargs.get("target") or {}).get("entity_id")
        spec = self.lists[entity_id]
        if spec.get("fail"):
            raise RuntimeError(spec["fail"])
        statuses = set((data or {}).get("status") or ["needs_action"])
        items = [entry for entry in spec.get("items", []) if entry.get("status", "needs_action") in statuses]
        return {entity_id: {"items": items}}


class MappingTests(unittest.TestCase):
    def test_due_dates_keep_calendar_day_from_date_datetime_and_iso(self):
        self.assertEqual(due_date("2026-12-28"), "2026-12-28")
        self.assertEqual(due_date("2026-12-28T18:30:00"), "2026-12-28")
        self.assertEqual(due_date(date(2026, 12, 28)), "2026-12-28")
        self.assertEqual(due_date(datetime(2026, 12, 28, 9, 15)), "2026-12-28")
        self.assertIsNone(due_date("not-a-date"))
        self.assertIsNone(due_date(None))

    def test_maps_summary_description_due_and_completed_status(self):
        mapped = map_item("todo.groceries", item(
            "Buy oat milk", uid="milk", status="completed", due="2026-12-29T08:00:00", description="Two cartons",
        ))
        self.assertEqual(mapped, {
            "uid": "milk", "title": "Buy oat milk", "notes": "Two cartons",
            "due": "2026-12-29", "completed": True,
        })

    def test_skips_blank_summaries_and_builds_fallback_uids(self):
        self.assertIsNone(map_item("todo.groceries", item("  ")))
        mapped = map_item("todo.groceries", item("Soap", due="2026-12-30"))
        self.assertTrue(mapped["uid"].startswith("fallback:todo.groceries|Soap|2026-12-30|"))

    def test_response_can_be_keyed_by_entity_or_flat(self):
        keyed = items_from_response({"todo.groceries": {"items": [item("Milk", uid="1")]}}, "todo.groceries")
        flat = items_from_response({"items": [item("Milk", uid="1")]}, "todo.groceries")
        self.assertEqual(keyed, flat)
        self.assertEqual(keyed[0]["title"], "Milk")

    def test_normalize_rejects_empty_and_non_todo_ids(self):
        with self.assertRaises(TaskError):
            normalize_entity_ids([])
        with self.assertRaises(TaskError):
            normalize_entity_ids(["light.kitchen"])
        self.assertEqual(normalize_entity_ids(["todo.a", "todo.a", "todo.b"]), ["todo.a", "todo.b"])


class DiscoveryTests(unittest.IsolatedAsyncioTestCase):
    async def test_lists_friendly_names_and_open_completed_counts(self):
        hass = FakeHass({
            "todo.groceries": {"name": "Groceries", "items": [
                item("Milk", uid="1"),
                item("Bread", uid="2", status="completed"),
            ]},
            "todo.weekend": {"name": "Weekend Errands", "items": [item("Library", uid="3")]},
            "light.kitchen": {"name": "Kitchen", "items": []},
        })
        lists = await discover_lists(hass)
        self.assertEqual([entry["entity_id"] for entry in lists], ["todo.groceries", "todo.weekend"])
        groceries = lists[0]
        self.assertEqual((groceries["name"], groceries["open"], groceries["completed"], groceries["available"]),
                         ("Groceries", 1, 1, True))
        self.assertTrue(all(call["service"] == "get_items" for call in hass.calls))
        self.assertEqual(hass.calls[0]["data"]["status"], ["needs_action", "completed"])

    async def test_unavailable_list_is_reported_without_failing_discovery(self):
        hass = FakeHass({
            "todo.broken": {"name": "Broken", "fail": "provider offline", "items": []},
            "todo.ok": {"name": "OK", "items": []},
        })
        lists = await discover_lists(hass)
        broken = next(entry for entry in lists if entry["entity_id"] == "todo.broken")
        self.assertFalse(broken["available"])
        self.assertEqual((broken["open"], broken["completed"]), (0, 0))

    async def test_fetch_items_never_calls_mutating_todo_services(self):
        hass = FakeHass({"todo.groceries": {"name": "Groceries", "items": [item("Milk", uid="1")]}})
        await fetch_items(hass, "todo.groceries")
        self.assertEqual([(c["domain"], c["service"]) for c in hass.calls], [("todo", "get_items")])


class ImportApplyTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.store = MemoryStore()
        self.now = datetime.fromisoformat("2026-12-27T09:00:00-06:00")
        self.service = TaskService(self.store, "America/Chicago", lambda: self.now)
        await self.service.state("alice")

    def source(self, entity_id, name, items):
        return {"entity_id": entity_id, "name": name, "items": items}

    async def test_import_creates_lists_and_maps_open_items_by_default(self):
        sources = [self.source("todo.groceries", "Groceries", [
            map_item("todo.groceries", item("Milk", uid="1", description="Oat", due="2026-12-28")),
            map_item("todo.groceries", item("Bread", uid="2", status="completed")),
        ])]
        result = await self.service.import_ha_lists("alice", sources, include_completed=False)
        self.assertEqual(result["ack"]["lists_imported"], 1)
        self.assertEqual(result["ack"]["tasks_imported"], 1)
        imported = next(task for task in result["tasks"] if task["title"] == "Milk")
        self.assertEqual((imported["notes"], imported["due"], imported["completed"]), ("Oat", "2026-12-28", False))
        self.assertFalse(any(task["title"] == "Bread" for task in result["tasks"]))
        self.assertNotIn("_ha_source", next(lst for lst in result["lists"] if lst["name"] == "Groceries"))

    async def test_include_completed_preserves_status(self):
        sources = [self.source("todo.groceries", "Groceries", [
            map_item("todo.groceries", item("Milk", uid="1")),
            map_item("todo.groceries", item("Bread", uid="2", status="completed", description="Sourdough")),
        ])]
        result = await self.service.import_ha_lists("alice", sources, include_completed=True)
        bread = next(task for task in result["tasks"] if task["title"] == "Bread")
        self.assertTrue(bread["completed"])
        self.assertEqual(bread["notes"], "Sourdough")
        self.assertEqual(result["ack"]["tasks_imported"], 2)

    async def test_rerun_skips_duplicates_and_reuses_the_same_list(self):
        sources = [self.source("todo.groceries", "Groceries", [
            map_item("todo.groceries", item("Milk", uid="1")),
        ])]
        first = await self.service.import_ha_lists("alice", sources)
        second = await self.service.import_ha_lists("alice", sources)
        self.assertEqual(first["ack"]["lists_imported"], 1)
        self.assertEqual(second["ack"]["lists_imported"], 0)
        self.assertEqual(second["ack"]["lists_reused"], 1)
        self.assertEqual(second["ack"]["tasks_imported"], 0)
        self.assertEqual(second["ack"]["tasks_skipped"], 1)
        self.assertEqual(len([lst for lst in second["lists"] if lst["name"] == "Groceries"]), 1)
        self.assertEqual(len([task for task in second["tasks"] if task["title"] == "Milk"]), 1)

    async def test_empty_list_still_creates_a_todo_plus_list(self):
        result = await self.service.import_ha_lists("alice", [self.source("todo.empty", "Empty Shelf", [])])
        self.assertEqual(result["ack"]["lists_imported"], 1)
        self.assertEqual(result["ack"]["tasks_imported"], 0)
        self.assertTrue(any(lst["name"] == "Empty Shelf" for lst in result["lists"]))

    async def test_collect_sources_records_missing_and_unreadable_lists(self):
        hass = FakeHass({
            "todo.ok": {"name": "OK", "items": [item("Soap", uid="s")]},
            "todo.broken": {"name": "Broken", "fail": "offline", "items": []},
        })
        sources, failed = await collect_sources(hass, ["todo.ok", "todo.broken", "todo.missing"])
        self.assertEqual([source["entity_id"] for source in sources], ["todo.ok"])
        self.assertEqual({entry["entity_id"] for entry in failed}, {"todo.broken", "todo.missing"})
        self.assertTrue(all(call["service"] == "get_items" for call in hass.calls))

    async def test_failed_lists_are_returned_in_the_ack(self):
        result = await self.service.import_ha_lists(
            "alice",
            [self.source("todo.ok", "OK", [map_item("todo.ok", item("Soap", uid="s"))])],
            failed=[{"entity_id": "todo.broken", "error": "offline"}],
        )
        self.assertEqual(result["ack"]["failed"][0]["entity_id"], "todo.broken")
        self.assertEqual(result["ack"]["tasks_imported"], 1)

    def test_import_into_does_not_require_home_assistant(self):
        data = {"groups": {}, "lists": {}, "tasks": {}, "users": {
            "alice": {"timezone": "America/Chicago", "my_day": {}, "reminder_acks": {}},
        }}
        data["lists"]["default"] = {
            "id": "default", "name": "Tasks", "owner_id": "alice", "group_id": None,
            "shares": {}, "is_default": True,
        }
        ack = import_into(data, "alice", [self.source("todo.home", "Home Projects", [
            {"uid": "p1", "title": "Patch drywall", "notes": "Hall closet", "due": "2026-12-31", "completed": False},
        ])], False, self.now)
        self.assertEqual(ack["tasks_imported"], 1)
        self.assertEqual(next(iter(data["tasks"].values()))["notes"], "Hall closet")


if __name__ == "__main__":
    unittest.main()
