"""Lovelace card auto-registration: storage, YAML fallback, and idempotency."""
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import patch

from custom_components.todo_plus import frontend


class ResourceStore:
    def __init__(self, items=None, loaded=True):
        self._items = list(items or [])
        self.loaded = loaded
        self.created = []
        self.updated = []
        self.deleted = []
        self._next = 1

    async def async_get_info(self):
        self.loaded = True
        return {"resources": len(self._items)}

    def async_items(self):
        return list(self._items)

    async def async_create_item(self, data):
        item = {"id": f"r{self._next}", "type": "module", **data}
        self._next += 1
        self._items.append(item)
        self.created.append(item)
        return item

    async def async_update_item(self, item_id, updates):
        self.updated.append((item_id, updates))
        for item in self._items:
            if item["id"] == item_id:
                item.update({"url": updates.get("url", item["url"]), "type": "module"})
                return item
        raise KeyError(item_id)

    async def async_delete_item(self, item_id):
        self.deleted.append(item_id)
        self._items = [item for item in self._items if item["id"] != item_id]


class YamlResources:
    loaded = True

    def async_items(self):
        return []


def hass_with(*, mode=None, resources=None, lovelace="missing", running=True):
    extra = []
    frontend_mod = SimpleNamespace(
        add_extra_js_url=lambda _hass, url: extra.append(url),
        remove_extra_js_url=lambda _hass, url: extra.remove(url) if url in extra else None,
    )
    data = {}
    if lovelace != "missing":
        if lovelace == "dict":
            data["lovelace"] = {"mode": mode, "resources": resources}
        else:
            data["lovelace"] = SimpleNamespace(resource_mode=mode, resources=resources)
    hass = SimpleNamespace(data=data, is_running=running, extra_js=extra, frontend=frontend_mod)
    return hass, frontend_mod


class FrontendRegistrationTests(unittest.IsolatedAsyncioTestCase):
    def modules(self, frontend_mod):
        components = ModuleType("homeassistant.components")
        components.frontend = frontend_mod
        return {
            "homeassistant": ModuleType("homeassistant"),
            "homeassistant.components": components,
            "homeassistant.components.frontend": frontend_mod,
            "homeassistant.const": SimpleNamespace(EVENT_HOMEASSISTANT_STARTED="homeassistant_started"),
        }

    async def test_storage_mode_creates_one_versioned_resource(self):
        store = ResourceStore()
        hass, frontend_mod = hass_with(mode="storage", resources=store, lovelace="object")
        with patch.dict(sys.modules, self.modules(frontend_mod)):
            result = await frontend.async_register_lovelace_card(hass)
        self.assertEqual(result, "storage")
        self.assertEqual(len(store.created), 1)
        self.assertEqual(store.created[0]["url"], "/todo_plus_static/todo-plus-card.js?v=0.3.0")
        self.assertEqual(store.created[0]["res_type"], "module")
        self.assertEqual(hass.extra_js, [])

    async def test_storage_mode_is_idempotent_and_updates_the_version(self):
        store = ResourceStore([
            {"id": "old", "url": "/todo_plus_static/todo-plus-card.js?v=0.2.0", "type": "module"},
        ])
        hass, frontend_mod = hass_with(mode="storage", resources=store, lovelace="object")
        with patch.dict(sys.modules, self.modules(frontend_mod)):
            self.assertEqual(await frontend.async_register_lovelace_card(hass), "storage")
            self.assertEqual(await frontend.async_register_lovelace_card(hass), "storage")
        self.assertEqual(store.created, [])
        self.assertEqual(store.updated, [("old", {"res_type": "module", "url": "/todo_plus_static/todo-plus-card.js?v=0.3.0"})])
        self.assertEqual(store.async_items()[0]["url"], "/todo_plus_static/todo-plus-card.js?v=0.3.0")
        self.assertEqual(len(store.async_items()), 1)

    async def test_duplicate_storage_resources_are_collapsed(self):
        store = ResourceStore([
            {"id": "a", "url": "/todo_plus_static/todo-plus-card.js?v=0.2.0", "type": "module"},
            {"id": "b", "url": "/todo_plus_static/todo-plus-card.js", "type": "module"},
        ])
        hass, frontend_mod = hass_with(mode="storage", resources=store, lovelace="dict")
        with patch.dict(sys.modules, self.modules(frontend_mod)):
            self.assertEqual(await frontend.async_register_lovelace_card(hass), "storage")
        self.assertEqual(store.deleted, ["b"])
        self.assertEqual([item["id"] for item in store.async_items()], ["a"])

    async def test_yaml_mode_falls_back_to_extra_js_without_writing_resources(self):
        store = ResourceStore()
        hass, frontend_mod = hass_with(mode="yaml", resources=store, lovelace="object")
        with patch.dict(sys.modules, self.modules(frontend_mod)):
            result = await frontend.async_register_lovelace_card(hass)
            again = await frontend.async_register_lovelace_card(hass)
        self.assertEqual(result, "yaml")
        self.assertEqual(again, "yaml")
        self.assertEqual(store.created, [])
        self.assertEqual(hass.extra_js, ["/todo_plus_static/todo-plus-card.js?v=0.3.0"])

    async def test_yaml_collection_without_create_does_not_crash(self):
        hass, frontend_mod = hass_with(mode="yaml", resources=YamlResources(), lovelace="object")
        with patch.dict(sys.modules, self.modules(frontend_mod)):
            self.assertEqual(await frontend.async_register_lovelace_card(hass), "yaml")
        self.assertEqual(hass.extra_js, ["/todo_plus_static/todo-plus-card.js?v=0.3.0"])

    async def test_missing_lovelace_uses_extra_js_and_does_not_raise(self):
        hass, frontend_mod = hass_with()
        with patch.dict(sys.modules, self.modules(frontend_mod)):
            self.assertEqual(await frontend.async_register_lovelace_card(hass), "extra_js")
            self.assertEqual(await frontend.async_register_lovelace_card(hass), "extra_js")
        self.assertEqual(hass.extra_js, ["/todo_plus_static/todo-plus-card.js?v=0.3.0"])

    async def test_storage_registration_failure_falls_back_cleanly(self):
        class Broken(ResourceStore):
            async def async_create_item(self, data):
                raise RuntimeError("storage unavailable")

        hass, frontend_mod = hass_with(mode="storage", resources=Broken(), lovelace="object")
        with patch.dict(sys.modules, self.modules(frontend_mod)):
            self.assertEqual(await frontend.async_register_lovelace_card(hass), "extra_js")
        self.assertEqual(hass.extra_js, ["/todo_plus_static/todo-plus-card.js?v=0.3.0"])

    async def test_unloaded_store_is_loaded_before_listing(self):
        store = ResourceStore(loaded=False)
        hass, frontend_mod = hass_with(mode="storage", resources=store, lovelace="object")
        with patch.dict(sys.modules, self.modules(frontend_mod)):
            self.assertEqual(await frontend.async_register_lovelace_card(hass), "storage")
        self.assertTrue(store.loaded)
        self.assertEqual(len(store.created), 1)

    async def test_card_url_is_versioned(self):
        self.assertEqual(frontend.card_module_url(), "/todo_plus_static/todo-plus-card.js?v=0.3.0")
        self.assertEqual(frontend.FRONTEND_VERSION, "0.3.0")
