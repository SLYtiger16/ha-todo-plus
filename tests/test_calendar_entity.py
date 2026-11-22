"""Smoke-test calendar deployment shape and Recorder exclusions using HA doubles."""
import importlib.util
import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch
from zoneinfo import ZoneInfo


class CalendarDouble:
    async def async_added_to_hass(self):
        pass

    def async_on_remove(self, unsubscribe):
        self.unsubscribe = unsubscribe

    async_schedule_update_ha_state = Mock()
    async_update_event_listeners = Mock()


class CalendarEntityTest(IsolatedAsyncioTestCase):
    async def test_live_projection_is_read_only_and_not_recorded(self):
        root = Path(__file__).resolve().parents[1]
        name = "custom_components.todo_plus.calendar"
        spec = importlib.util.spec_from_file_location(name, root / "custom_components/todo_plus/calendar.py")
        module = importlib.util.module_from_spec(spec)
        zone = ZoneInfo("America/Chicago")
        now = datetime(2026, 11, 22, 9, tzinfo=zone)

        with patch.dict(sys.modules, {
            "homeassistant.components.calendar": SimpleNamespace(CalendarEntity=CalendarDouble, CalendarEvent=SimpleNamespace),
            "homeassistant.const": SimpleNamespace(MATCH_ALL="*"),
            "homeassistant.util": SimpleNamespace(dt=SimpleNamespace(now=lambda: now)),
        }):
            spec.loader.exec_module(module)
        service = SimpleNamespace(calendar_tasks=AsyncMock(return_value=[
            {"id":"t", "due":"2026-11-22", "summary":"Task due"},
        ]), add_listener=Mock(return_value=lambda: None))
        hass = SimpleNamespace(data={"todo_plus":{"service":service}})
        add_entities = Mock()
        await module.async_setup_entry(hass, SimpleNamespace(entry_id="test"), add_entities)
        entity = add_entities.call_args.args[0][0]
        self.assertTrue(add_entities.call_args.kwargs["update_before_add"])
        self.assertEqual(entity._unrecorded_attributes, frozenset({"*"}))
        await entity.async_added_to_hass()
        service.add_listener.call_args.args[0]()
        entity.async_schedule_update_ha_state.assert_called_with(force_refresh=True)
        entity.async_update_event_listeners.assert_called_once()
        await entity.async_update()
        self.assertEqual(entity.event.summary, "Task due")
        events = await entity.async_get_events(hass, now, now.replace(day=23))
        self.assertEqual(events[0].summary, "Task due")
        self.assertFalse(hasattr(events[0], "description"))
        service.calendar_tasks.return_value = []
        await entity.async_update()
        self.assertIsNone(entity.event)
