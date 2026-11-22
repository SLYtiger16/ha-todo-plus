"""Read-only Home Assistant calendar for opted-in task due dates."""
from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.const import MATCH_ALL
from homeassistant.util import dt as dt_util

from .calendar_projection import project_due_dates

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry
    from homeassistant.core import HomeAssistant
    from homeassistant.helpers.entity_platform import AddEntitiesCallback


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    service = hass.data["todo_plus"]["service"]
    async_add_entities([TodoPlusDueDates(entry.entry_id, service)], update_before_add=True)


class TodoPlusDueDates(CalendarEntity):
    """Expose due dates only when a list owner opts in."""

    _attr_name = "To Do Plus due dates"
    _attr_icon = "mdi:calendar-check-outline"
    # The live calendar is opt-in; do not retain its event attributes in Recorder.
    # Calendar automations and other consumers can still retain what they receive.
    _unrecorded_attributes = frozenset({MATCH_ALL})

    def __init__(self, entry_id, service):
        self._attr_unique_id = f"{entry_id}_due_dates"
        self._service = service
        self._event = None

    @property
    def event(self) -> CalendarEvent | None:
        return self._event

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(self._service.add_listener(self._tasks_changed))

    def _tasks_changed(self) -> None:
        self.async_schedule_update_ha_state(force_refresh=True)
        self.async_update_event_listeners()

    async def async_update(self) -> None:
        now = dt_util.now()
        records = await self._service.calendar_tasks()
        # Validation prevents due dates beyond Python's valid calendar bounds.
        candidates = project_due_dates(records, now, datetime.max.replace(tzinfo=now.tzinfo))
        self._event = CalendarEvent(**candidates[0]) if candidates else None

    async def async_get_events(
        self, hass: HomeAssistant, start_date: datetime, end_date: datetime
    ) -> list[CalendarEvent]:
        records = await self._service.calendar_tasks()
        return [CalendarEvent(**event) for event in project_due_dates(records, start_date, end_date)]
