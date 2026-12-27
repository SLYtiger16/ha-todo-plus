"""Local-first To-do Plus storage, authenticated API and sidebar panel."""
from __future__ import annotations

from importlib import import_module
import logging
from pathlib import Path

from .domain import TaskError
from .ha_import import collect_sources, discover_lists, normalize_entity_ids
from .service import TaskService

DOMAIN = "todo_plus"
PANEL_ROUTE = "todo-plus"
STATIC_ROUTE = "/todo_plus_static"
FRONTEND_FILE = "todo-plus-card.js"
FRONTEND_VERSION = "0.2.0"
_LOGGER = logging.getLogger(__name__)

try:
    from homeassistant.helpers.config_validation import (
        config_entry_only_config_schema as _config_entry_only_config_schema,
    )
except ImportError:  # Repository unit tests run without Home Assistant installed.
    def _config_entry_only_config_schema(domain: str):
        return {domain: dict}

CONFIG_SCHEMA = _config_entry_only_config_schema(DOMAIN)


def _websocket_markers(websocket_api):
    """Use the schema engine of Core's exported WebSocket command schema."""
    base = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA
    namespace = type(base).__module__.split(".", 1)[0]
    if namespace not in {"voluptuous", "probatio"}:
        raise RuntimeError(f"Unsupported Home Assistant WebSocket schema engine: {namespace}")
    return import_module(namespace)


async def async_setup(hass, config) -> bool:
    """Register authenticated commands once; unavailable without a config entry."""
    from homeassistant.components import websocket_api

    markers = _websocket_markers(websocket_api)

    @websocket_api.websocket_command({markers.Required("type"): "todo_plus/state"})
    @websocket_api.async_response
    async def state(hass, connection, msg):
        runtime = hass.data.get(DOMAIN, {}).get("service")
        if runtime is None:
            connection.send_error(msg["id"], "not_ready", "Set up To-do Plus first")
            return
        try:
            result = await runtime.state(connection.user.id)
        except TaskError as err:
            connection.send_error(msg["id"], "invalid_todo", str(err))
        except Exception:
            _LOGGER.exception("To-do Plus could not read its local storage")
            connection.send_error(msg["id"], "storage_error", "Unable to open local task data")
        else:
            connection.send_result(msg["id"], result)

    @websocket_api.websocket_command({
        markers.Required("type"): "todo_plus/action",
        markers.Required("action"): str,
        markers.Optional("data"): dict,
    })
    @websocket_api.async_response
    async def action(hass, connection, msg):
        runtime = hass.data.get(DOMAIN, {}).get("service")
        if runtime is None:
            connection.send_error(msg["id"], "not_ready", "Set up To-do Plus first")
            return
        try:
            active_users = None
            if msg["action"] == "share_list":
                active_users = {u.id for u in await hass.auth.async_get_users() if u.is_active and not u.system_generated}
            result = await runtime.action(connection.user.id, msg["action"], msg.get("data", {}), active_users=active_users)
        except TaskError as err:
            connection.send_error(msg["id"], "invalid_todo", str(err))
        except Exception:
            _LOGGER.exception("To-do Plus could not save its local storage")
            connection.send_error(msg["id"], "storage_error", "Unable to save local task data")
        else:
            connection.send_result(msg["id"], result)

    @websocket_api.websocket_command({markers.Required("type"): "todo_plus/ha_lists"})
    @websocket_api.async_response
    async def ha_lists(hass, connection, msg):
        runtime = hass.data.get(DOMAIN, {}).get("service")
        if runtime is None:
            connection.send_error(msg["id"], "not_ready", "Set up To-do Plus first")
            return
        try:
            result = await discover_lists(hass)
        except Exception:
            _LOGGER.exception("To-do Plus could not list Home Assistant to-do lists")
            connection.send_error(msg["id"], "import_error", "Unable to list Home Assistant to-do lists")
        else:
            connection.send_result(msg["id"], {"lists": result})

    @websocket_api.websocket_command({
        markers.Required("type"): "todo_plus/import_ha",
        markers.Required("entity_ids"): list,
        markers.Optional("include_completed"): bool,
    })
    @websocket_api.async_response
    async def import_ha(hass, connection, msg):
        runtime = hass.data.get(DOMAIN, {}).get("service")
        if runtime is None:
            connection.send_error(msg["id"], "not_ready", "Set up To-do Plus first")
            return
        try:
            entity_ids = normalize_entity_ids(msg.get("entity_ids"))
            include_completed = msg.get("include_completed", False)
            if type(include_completed) is not bool:
                raise TaskError("Expected true or false")
            sources, failed = await collect_sources(hass, entity_ids)
            if not sources and failed:
                raise TaskError(failed[0]["error"] if len(failed) == 1 else "Unable to read the selected Home Assistant lists")
            result = await runtime.import_ha_lists(
                connection.user.id, sources, include_completed=include_completed, failed=failed,
            )
        except TaskError as err:
            connection.send_error(msg["id"], "invalid_todo", str(err))
        except Exception:
            _LOGGER.exception("To-do Plus could not import Home Assistant to-do lists")
            connection.send_error(msg["id"], "storage_error", "Unable to import Home Assistant lists")
        else:
            connection.send_result(msg["id"], result)

    websocket_api.async_register_command(hass, state)
    websocket_api.async_register_command(hass, action)
    websocket_api.async_register_command(hass, ha_lists)
    websocket_api.async_register_command(hass, import_ha)
    return True


async def async_setup_entry(hass, entry) -> bool:
    """Open the shared local store and register the authenticated sidebar panel."""
    from homeassistant.components import panel_custom
    from homeassistant.components.http import StaticPathConfig
    from homeassistant.exceptions import ConfigEntryError
    from homeassistant.helpers.storage import Store

    settings = hass.data.setdefault(DOMAIN, {})
    if "service" in settings:
        return False
    def new_store():
        return Store(hass, 1, "todo_plus.tasks", private=True, atomic_writes=True)

    async def read_persisted():
        # Core Store can log errors without raising. A new Store cannot return
        # this writer's pending in-memory data during shutdown.
        return await new_store().async_load()

    service = TaskService(new_store(), hass.config.time_zone, read_persisted=read_persisted)
    try:
        await service.load()
    except (TaskError, ValueError, OSError) as err:
        raise ConfigEntryError("Unable to read the existing To-do Plus store") from err

    if not settings.get("static_registered"):
        frontend = Path(__file__).parent / "frontend"
        await hass.http.async_register_static_paths([
            StaticPathConfig(f"{STATIC_ROUTE}/{name}", str(frontend / name), False)
            for name in (FRONTEND_FILE, "quick-capture.mjs")
        ])
        settings["static_registered"] = True

    settings["service"] = service
    try:
        await hass.config_entries.async_forward_entry_setups(entry, ["calendar"])
        await panel_custom.async_register_panel(
            hass,
            frontend_url_path=PANEL_ROUTE,
            webcomponent_name="todo-plus-panel",
            sidebar_title="To-do Plus",
            sidebar_icon="mdi:checkbox-marked-circle-outline",
            module_url=f"{STATIC_ROUTE}/{FRONTEND_FILE}?v={FRONTEND_VERSION}",
            require_admin=False,
        )
    except Exception:
        settings.pop("service", None)
        try:
            await hass.config_entries.async_unload_platforms(entry, ["calendar"])
        except Exception:
            _LOGGER.exception("To-do Plus could not unload partial calendar registration")
        raise
    return True


async def async_unload_entry(hass, entry) -> bool:
    """Unload UI without deleting user tasks."""
    from homeassistant.components import frontend

    if not await hass.config_entries.async_unload_platforms(entry, ["calendar"]):
        return False
    hass.data[DOMAIN].pop("service", None)
    frontend.async_remove_panel(hass, PANEL_ROUTE)
    return True
