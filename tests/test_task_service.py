"""Behavioral tests: no live instance, integrations, or credentials."""
import asyncio
from copy import deepcopy
from datetime import datetime
import unittest

from custom_components.todo_plus.domain import TaskError
from custom_components.todo_plus.service import TaskService


class MemoryStore:
    data = None
    fail = False
    silent_failure = False

    async def async_load(self):
        return deepcopy(self.data)

    async def async_save(self, data):
        if self.fail:
            raise OSError("test write failure")
        if not self.silent_failure:
            self.data = deepcopy(data)


class TaskServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.store = MemoryStore()
        self.set_time("2026-03-07T23:00:00-06:00")
        self.service = TaskService(self.store, "America/Chicago", lambda: self.now)
        self.alice = await self.service.state("alice")
        self.default = self.alice["lists"][0]["id"]

    def set_time(self, value):
        self.now = datetime.fromisoformat(value)

    async def call(self, action, user="alice", **payload):
        return await self.service.action(user, action, payload, active_users={"alice", "bob", "chris"})

    async def task(self, **kwargs):
        result = await self.call("create_task", list_id=kwargs.pop("list_id", self.default), title="Original", **kwargs)
        return result["ack"]["task_id"]

    async def test_my_day_refs_midnight_rediscovery_and_reload(self):
        task_id = await self.task(notes="Keep this", my_day=True)
        unused = await self.task()
        initial = await self.service.state("alice")
        self.assertEqual(initial["my_day"], [task_id])
        self.assertEqual(initial["next_midnight"], "2026-03-08T00:00:00-06:00")
        self.set_time("2026-03-08T00:01:00-06:00")
        second = TaskService(self.store, "America/Chicago", lambda: self.now)
        await second.load()
        restored = await second.state("alice")
        self.assertEqual(restored["my_day"], [])
        self.assertEqual(restored["suggestions"], [task_id])
        self.assertEqual(restored["next_midnight"], "2026-03-09T00:00:00-05:00")
        self.assertEqual([t["id"] for t in restored["tasks"]], [task_id, unused])
        first = restored["tasks"][0]
        self.assertEqual((first["list_id"], first["notes"], first["completed"]), (self.default, "Keep this", False))
        with self.assertRaises(TaskError):
            await second.action("alice", "set_my_day", {"task_id": task_id, "date": "2026-03-07"})
        with self.assertRaises(TaskError):
            await second.action("alice", "create_task", {
                "list_id": self.default, "title": "Stale", "my_day": True, "date": "2026-03-07",
            })
        self.assertEqual(len((await second.state("alice"))["tasks"]), 2)
        selected = await second.action("alice", "set_my_day", {"task_id": task_id, "date": restored["today"]})
        self.assertEqual(selected["my_day"], [task_id])
        done = await second.action("alice", "update_task", {"task_id": task_id, "changes": {"completed": True}})
        self.assertTrue(done["ack"]["completed_transition"])
        self.assertTrue(next(t for t in done["tasks"] if t["id"] == task_id)["completed"])
        self.assertEqual((await second.state("bob"))["tasks"], [])
        self.set_time("2026-03-09T00:01:00-05:00")
        after = await second.state("alice")
        self.assertEqual((after["my_day"], after["suggestions"]), ([], []))

    async def test_logged_only_write_failure_is_not_acknowledged(self):
        task_id = await self.task()
        self.store.silent_failure = True
        with self.assertRaisesRegex(OSError, "Unable to verify persisted"):
            await self.call("update_task", task_id=task_id, changes={"completed":True})
        state = await self.service.state("alice")
        self.assertFalse(state["tasks"][0]["completed"])

    async def test_shared_visibility_is_not_shared_my_day(self):
        task_id = await self.task(my_day=True)
        await self.call("share_list", list_id=self.default, user_id="bob", role="viewer")
        bob = await self.service.state("bob")
        self.assertEqual(bob["tasks"][0]["id"], task_id)
        self.assertEqual(bob["my_day"], [])
        selected = await self.call("set_my_day", user="bob", task_id=task_id, selected=True)
        self.assertEqual(selected["my_day"], [task_id])
        self.assertEqual((await self.service.state("alice"))["my_day"], [task_id])
        with self.assertRaises(TaskError):
            await self.call("update_task", user="bob", task_id=task_id, changes={"title": "Denied"})
        with self.assertRaises(TaskError):
            await self.call("share_list", user="bob", list_id=self.default, user_id="chris", role="editor")
        await self.call("share_list", list_id=self.default, user_id="bob", role="editor")
        await self.call("update_task", user="bob", task_id=task_id, changes={"assigned_to": "bob"})
        with self.assertRaises(TaskError):
            await self.call("update_task", user="bob", task_id=task_id, changes={"assigned_to": "chris"})
        await self.call("share_list", list_id=self.default, user_id="bob", role=None)
        self.assertEqual((await self.service.state("bob"))["tasks"], [])
        self.assertIsNone((await self.service.state("alice"))["tasks"][0]["assigned_to"])

    async def test_nested_lists_do_not_cascade_delete(self):
        outer = (await self.call("create_group", name="Outer"))["ack"]["group_id"]
        inner = (await self.call("create_group", name="Inner", parent_id=outer))["ack"]["group_id"]
        result = await self.call("create_list", name="List", group_id=inner)
        list_id = result["ack"]["list_id"]
        task_id = await self.task(list_id=list_id)
        with self.assertRaises(TaskError):
            await self.call("update_group", group_id=outer, parent_id=inner)
        after = await self.call("delete_group", group_id=inner)
        self.assertEqual(next(l for l in after["lists"] if l["id"] == list_id)["group_id"], outer)
        self.assertEqual(after["tasks"][0]["id"], task_id)

    async def test_recurrence_month_end_steps_and_ding_once(self):
        self.set_time("2026-01-31T08:00:00-06:00")
        repeat = {"frequency": "monthly", "interval": 1}
        original = await self.task(due="2026-01-31", repeat=repeat, steps=[{"title": "First step", "completed": True}], tags=["home", "home"], notes="Review")
        results = await asyncio.gather(
            self.call("update_task", task_id=original, changes={"completed": True}),
            self.call("update_task", task_id=original, changes={"completed": True}),
        )
        self.assertEqual([r["ack"]["completed_transition"] for r in results].count(True), 1)
        self.assertEqual(len(results[-1]["tasks"]), 2)
        feb = next(t for t in results[-1]["tasks"] if not t["completed"])
        self.assertEqual(feb["due"], "2026-02-28")
        self.assertFalse(feb["steps"][0]["completed"])
        self.assertEqual(feb["tags"], ["home"])
        self.set_time("2026-02-28T08:00:00-06:00")
        closure = await self.call("update_task", task_id=feb["id"], changes={"completed": True, "due": feb["due"], "repeat": feb["repeat"]})
        self.assertEqual(next(t for t in closure["tasks"] if not t["completed"])["due"], "2026-03-31")

    async def test_spring_gap_and_next_wall_time(self):
        self.set_time("2026-03-07T04:00:00-06:00")
        task_id = await self.task(due="2026-03-07", repeat={"frequency": "daily"}, reminder="2026-03-07T02:30:00")
        done = await self.call("update_task", task_id=task_id, changes={"completed": True})
        tomorrow = next(t for t in done["tasks"] if not t["completed"])
        self.assertEqual(tomorrow["reminder"], "2026-03-08T03:30:00-05:00")
        self.set_time("2026-03-08T03:30:00-05:00")
        self.assertEqual((await self.service.state("alice"))["reminders_due"], [tomorrow["id"]])
        ack = await self.call("ack_reminder", task_id=tomorrow["id"])
        self.assertEqual(ack["reminders_due"], [])
        next_done = await self.call("update_task", task_id=tomorrow["id"], changes={"completed": True})
        self.assertEqual(next(t for t in next_done["tasks"] if not t["completed"])["reminder"], "2026-03-09T02:30:00-05:00")

    async def test_recurrence_weekday_yearly_and_fall_fold(self):
        self.set_time("2024-02-29T08:00:00-06:00")
        task_id = await self.task(due="2024-02-29", repeat={"frequency": "yearly"})
        done = await self.call("update_task", task_id=task_id, changes={"completed": True})
        self.assertEqual(next(t for t in done["tasks"] if not t["completed"])["due"], "2025-02-28")
        self.set_time("2026-10-30T08:00:00-05:00")
        friday = await self.task(due="2026-10-30", repeat={"frequency": "weekdays"})
        closed = await self.call("update_task", task_id=friday, changes={"completed": True})
        self.assertIn("2026-11-02", [t["due"] for t in closed["tasks"] if not t["completed"]])
        fold_id = await self.task(reminder="2026-11-01T01:30")
        fold = next(t for t in (await self.service.state("alice"))["tasks"] if t["id"] == fold_id)
        self.assertEqual(fold["reminder"], "2026-11-01T01:30:00-05:00")

    async def test_calendar_is_off_until_owner_explicitly_opts_in(self):
        task = await self.task(due="2026-03-07", notes="Never in calendar")
        await self.call("share_list", list_id=self.default, user_id="bob", role="editor")
        with self.assertRaises(TaskError):
            await self.call("update_list", user="bob", list_id=self.default, calendar_visibility="title")
        self.assertEqual(await self.service.calendar_tasks(), [])
        await self.call("update_list", list_id=self.default, calendar_visibility="busy")
        self.assertEqual(await self.service.calendar_tasks(), [{"id": task, "due": "2026-03-07", "summary": "Task due"}])
        await self.call("update_list", list_id=self.default, calendar_visibility="title")
        self.assertEqual((await self.service.calendar_tasks())[0]["summary"], "Original")
        await self.call("update_list", list_id=self.default, calendar_visibility="off")
        self.assertEqual(await self.service.calendar_tasks(), [])

    async def test_bad_payload_and_failed_save_do_not_change_existing_state(self):
        task = await self.task()
        with self.assertRaises(TaskError):
            await self.call("update_task", task_id=task, changes={"title": "Changed", "important": "false"})
        self.store.fail = True
        with self.assertRaises(OSError):
            await self.call("update_task", task_id=task, changes={"title": "Not persisted"})
        self.assertEqual((await self.service.state("alice"))["tasks"][0]["title"], "Original")
        self.assertEqual(self.store.data["tasks"][task]["title"], "Original")


if __name__ == "__main__":
    unittest.main()
