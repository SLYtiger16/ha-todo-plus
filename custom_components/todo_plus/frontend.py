"""Serve the To-do Plus frontend and register the Lovelace dashboard card."""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

_LOGGER = logging.getLogger(__name__)

DOMAIN = "todo_plus"
STATIC_ROUTE = "/todo_plus_static"
FRONTEND_FILE = "todo-plus-card.js"
QUICK_CAPTURE_FILE = "quick-capture.mjs"
FRONTEND_VERSION = "0.3.0"
CARD_PATH = f"{STATIC_ROUTE}/{FRONTEND_FILE}"
EXTRA_JS_KEY = "extra_js_url"
RESOURCE_KEY = "lovelace_resource_registered"
STARTED_LISTENER_KEY = "lovelace_started_unsub"


def card_module_url(version: str = FRONTEND_VERSION) -> str:
    """Return the cache-busted module URL used by the panel and Lovelace."""
    return f"{CARD_PATH}?v={version}"


def _resource_path(url: str) -> str:
    return str(url or "").split("?", 1)[0]


def lovelace_resources(hass) -> tuple[str | None, Any]:
    """Return (resource_mode, collection) across HA 2024–2026 Lovelace data shapes."""
    data = hass.data.get("lovelace")
    if data is None:
        return None, None
    if isinstance(data, dict):
        return data.get("resource_mode") or data.get("mode"), data.get("resources")
    mode = getattr(data, "resource_mode", None)
    if mode is None:
        mode = getattr(data, "mode", None)
    return mode, getattr(data, "resources", None)


def _is_storage_collection(resources: Any) -> bool:
    if resources is None:
        return False
    return callable(getattr(resources, "async_create_item", None)) and callable(
        getattr(resources, "async_update_item", None)
    )


async def _async_ensure_loaded(resources: Any) -> bool:
    """Load the resource store before listing, so existing entries are not duplicated."""
    if getattr(resources, "loaded", True):
        return True
    getter = getattr(resources, "async_get_info", None) or getattr(resources, "async_load", None)
    if getter is None:
        return bool(getattr(resources, "loaded", False))
    try:
        await getter()
    except Exception:  # noqa: BLE001 - card registration must never break setup
        _LOGGER.debug("Could not load Lovelace resources", exc_info=True)
        return bool(getattr(resources, "loaded", False))
    return bool(getattr(resources, "loaded", True))


def _matching_resources(resources: Any) -> list[dict[str, Any]]:
    items = []
    try:
        listed = resources.async_items() or []
    except Exception:  # noqa: BLE001
        _LOGGER.debug("Could not list Lovelace resources", exc_info=True)
        return []
    for item in listed:
        if _resource_path(item.get("url", "")) == CARD_PATH:
            items.append(item)
    return items


async def async_sync_lovelace_resource(hass, url: str) -> bool:
    """Create or update the storage-mode Lovelace resource. Return True when synced."""
    mode, resources = lovelace_resources(hass)
    if mode == "yaml":
        _LOGGER.debug("Lovelace resources are YAML-managed; using extra JS fallback")
        return False
    if resources is None or not _is_storage_collection(resources):
        return False
    if mode not in {None, "storage"}:
        return False
    if not await _async_ensure_loaded(resources):
        return False

    matches = _matching_resources(resources)
    try:
        if matches:
            primary = matches[0]
            if primary.get("url") != url or primary.get("type") not in {None, "module"}:
                await resources.async_update_item(
                    primary["id"], {"res_type": "module", "url": url}
                )
            for extra in matches[1:]:
                deleter = getattr(resources, "async_delete_item", None)
                if deleter is not None and extra.get("id") is not None:
                    await deleter(extra["id"])
            return True
        await resources.async_create_item({"res_type": "module", "url": url})
        return True
    except Exception:  # noqa: BLE001
        _LOGGER.debug("Could not register the To-do Plus Lovelace resource", exc_info=True)
        return False


def add_card_extra_js(hass, url: str) -> bool:
    """Inject the card module on every frontend page. Safe to call more than once."""
    settings = hass.data.setdefault(DOMAIN, {})
    if settings.get(EXTRA_JS_KEY) == url:
        return True
    try:
        from homeassistant.components.frontend import add_extra_js_url
    except Exception:  # noqa: BLE001
        _LOGGER.debug("Home Assistant frontend is unavailable for extra JS", exc_info=True)
        return False
    previous = settings.get(EXTRA_JS_KEY)
    if previous and previous != url:
        remove = None
        try:
            from homeassistant.components.frontend import remove_extra_js_url as remove
        except Exception:  # noqa: BLE001
            remove = None
        if remove is not None:
            try:
                remove(hass, previous)
            except Exception:  # noqa: BLE001
                _LOGGER.debug("Could not replace previous To-do Plus extra JS URL", exc_info=True)
    try:
        add_extra_js_url(hass, url)
    except Exception:  # noqa: BLE001
        _LOGGER.warning("Could not inject the To-do Plus card script", exc_info=True)
        return False
    settings[EXTRA_JS_KEY] = url
    return True


def remove_card_extra_js(hass) -> None:
    settings = hass.data.get(DOMAIN, {})
    url = settings.pop(EXTRA_JS_KEY, None)
    if not url:
        return
    try:
        from homeassistant.components.frontend import remove_extra_js_url
    except Exception:  # noqa: BLE001
        return
    try:
        remove_extra_js_url(hass, url)
    except Exception:  # noqa: BLE001
        _LOGGER.debug("Could not remove the To-do Plus extra JS URL", exc_info=True)


async def async_register_lovelace_card(hass, url: str | None = None) -> str:
    """Register the dashboard card. Returns storage, yaml, extra_js, or skipped."""
    url = url or card_module_url()
    settings = hass.data.setdefault(DOMAIN, {})
    try:
        synced = await async_sync_lovelace_resource(hass, url)
    except Exception:  # noqa: BLE001
        _LOGGER.warning("To-do Plus Lovelace resource registration failed", exc_info=True)
        synced = False
    if synced:
        settings[RESOURCE_KEY] = True
        # Storage resources already load the module. Extra JS would evaluate it twice.
        if settings.get(EXTRA_JS_KEY):
            remove_card_extra_js(hass)
        return "storage"

    mode, _resources = lovelace_resources(hass)
    added = add_card_extra_js(hass, url)
    if mode == "yaml":
        return "yaml" if added else "skipped"
    return "extra_js" if added else "skipped"


async def async_setup_frontend(hass) -> None:
    """Serve static assets and register the Lovelace card with a YAML-safe fallback."""
    from homeassistant.components.http import StaticPathConfig

    settings = hass.data.setdefault(DOMAIN, {})
    if not settings.get("static_registered"):
        frontend = Path(__file__).parent / "frontend"
        await hass.http.async_register_static_paths([
            StaticPathConfig(f"{STATIC_ROUTE}/{name}", str(frontend / name), False)
            for name in (FRONTEND_FILE, QUICK_CAPTURE_FILE)
        ])
        settings["static_registered"] = True

    url = card_module_url()
    result = await async_register_lovelace_card(hass, url)
    if result == "storage":
        return

    # Lovelace may not be ready during config-entry setup. Keep the extra JS
    # fallback, then retry storage registration once Home Assistant has started.
    if getattr(hass, "is_running", True):
        return
    if settings.get(STARTED_LISTENER_KEY):
        return
    try:
        from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
    except Exception:  # noqa: BLE001
        return

    async def _retry(_event=None):
        settings.pop(STARTED_LISTENER_KEY, None)
        await async_register_lovelace_card(hass, url)

    listen = getattr(getattr(hass, "bus", None), "async_listen_once", None)
    if listen is None:
        return
    settings[STARTED_LISTENER_KEY] = listen(EVENT_HOMEASSISTANT_STARTED, _retry)


async def async_unload_frontend(hass) -> None:
    """Drop the extra JS fallback. Leave the Lovelace resource so dashboards keep working."""
    settings = hass.data.get(DOMAIN, {})
    unsub = settings.pop(STARTED_LISTENER_KEY, None)
    if callable(unsub):
        unsub()
    remove_card_extra_js(hass)
