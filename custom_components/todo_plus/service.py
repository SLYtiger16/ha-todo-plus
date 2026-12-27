"""Transactional task service and dependency-injected storage."""
from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from copy import deepcopy
from datetime import datetime
from typing import Protocol

from .domain import UTC, TaskError, _ensure_user, apply, empty, view
from .ha_import import import_into

_LOGGER = logging.getLogger(__name__)


class Storage(Protocol):
    async def async_load(self) -> dict | None: ...
    async def async_save(self, data: dict) -> None: ...


class TaskService:
    """Serialize edits, persist before acknowledgement, never expose live state."""

    def __init__(self, storage: Storage, timezone: str, clock: Callable[[], datetime] | None = None,
                 *, read_persisted: Callable[[], Awaitable[dict | None]] | None = None):
        self._storage = storage
        self._read_persisted = read_persisted or storage.async_load
        self._timezone = timezone
        self._clock = clock or (lambda: datetime.now(UTC))
        self._lock = asyncio.Lock()
        self._data = empty()
        self._listeners: set[Callable[[], None]] = set()

    async def load(self) -> None:
        stored = await self._storage.async_load()
        if stored is None:
            return
        if not isinstance(stored, dict) or set(stored) != set(empty()) or any(not isinstance(table, dict) for table in stored.values()):
            raise TaskError("Stored To-do Plus data is not recognized; it was not overwritten")
        self._data = deepcopy(stored)

    async def _commit(self, data: dict) -> None:
        async def transaction() -> None:
            await self._storage.async_save(data)
            if await self._read_persisted() != data:
                raise OSError("Unable to verify persisted To-do Plus data")
            self._data = data
            for listener in tuple(self._listeners):
                try:
                    listener()
                except Exception:
                    _LOGGER.exception("To-do Plus update listener failed")

        # A disconnected client cannot interrupt the write and leave our
        # in-memory state behind a save that has already reached disk.
        job = asyncio.create_task(transaction())
        try:
            await asyncio.shield(job)
        except asyncio.CancelledError:
            await job
            raise

    async def state(self, user_id: str) -> dict:
        async with self._lock:
            if user_id not in self._data["users"]:
                fresh = deepcopy(self._data)
                _ensure_user(fresh, user_id, self._timezone)
                await self._commit(fresh)
            return view(self._data, user_id, self._clock())

    async def action(self, user_id: str, action: str, payload: dict, *, active_users: set[str] | None = None) -> dict:
        async with self._lock:
            fresh = deepcopy(self._data)
            _ensure_user(fresh, user_id, self._timezone)
            now = self._clock()
            ack = apply(fresh, user_id, action, payload, now, active_users=active_users)
            result = view(fresh, user_id, now)
            await self._commit(fresh)
            return {**result, "ack": ack}

    async def import_ha_lists(self, user_id: str, sources: list[dict], *, include_completed: bool = False,
                             failed: list[dict] | None = None) -> dict:
        async with self._lock:
            fresh = deepcopy(self._data)
            _ensure_user(fresh, user_id, self._timezone)
            now = self._clock()
            ack = import_into(fresh, user_id, sources, include_completed, now)
            ack["failed"] = list(failed or [])
            result = view(fresh, user_id, now)
            await self._commit(fresh)
            return {**result, "ack": ack}

    def add_listener(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Call a synchronous non-blocking listener after persisted edits."""
        self._listeners.add(listener)
        return lambda: self._listeners.discard(listener)

    async def calendar_tasks(self) -> list[dict]:
        """Export only explicitly opted-in open due tasks, never private metadata."""
        async with self._lock:
            result = []
            for task in self._data["tasks"].values():
                mode = self._data["lists"][task["list_id"]].get("calendar_visibility", "off")
                if mode not in {"busy", "title"} or not task["due"] or task["completed"]:
                    continue
                result.append({"id": task["id"], "due": task["due"],
                               "summary": task["title"] if mode == "title" else "Task due"})
            return result
