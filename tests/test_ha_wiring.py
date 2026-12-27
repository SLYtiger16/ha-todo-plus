"""Check wiring against small test doubles, not an actual HA installation."""
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from custom_components import todo_plus


class Store:
    def __init__(self, hass, version, key, **kwargs):
        assert kwargs == {"private": True, "atomic_writes": True}

    async def async_load(self):
        return None


class ManifestWiringTests(unittest.TestCase):
    def test_config_schema_is_defined_for_config_entry_setup(self):
        self.assertTrue(hasattr(todo_plus, "CONFIG_SCHEMA"))
        self.assertEqual(todo_plus.FRONTEND_VERSION, "0.3.0")


class WiringTests(unittest.IsolatedAsyncioTestCase):
    def mocks(self, failure=False):
        panel = AsyncMock()
        forward = AsyncMock(side_effect=RuntimeError("calendar failure") if failure else None)
        unload = AsyncMock(return_value=True)
        paths = AsyncMock()
        components = ModuleType("homeassistant.components")
        extra_js = []
        components.panel_custom = SimpleNamespace(async_register_panel=panel)
        components.frontend = SimpleNamespace(
            async_remove_panel=lambda *a: None,
            add_extra_js_url=lambda hass, url: extra_js.append(url),
            remove_extra_js_url=lambda hass, url: extra_js.remove(url) if url in extra_js else None,
        )
        modules = {
            "homeassistant": ModuleType("homeassistant"),
            "homeassistant.components": components,
            "homeassistant.components.frontend": components.frontend,
            "homeassistant.components.http": SimpleNamespace(StaticPathConfig=lambda *args: args),
            "homeassistant.exceptions": SimpleNamespace(ConfigEntryError=type("ConfigEntryError", (Exception,), {})),
            "homeassistant.helpers": ModuleType("homeassistant.helpers"),
            "homeassistant.helpers.storage": SimpleNamespace(Store=Store),
            "homeassistant.const": SimpleNamespace(EVENT_HOMEASSISTANT_STARTED="homeassistant_started"),
        }
        harness = SimpleNamespace(data={}, config=SimpleNamespace(time_zone="America/Chicago"),
                                  http=SimpleNamespace(async_register_static_paths=paths),
                                  is_running=True,
                                  config_entries=SimpleNamespace(async_forward_entry_setups=forward, async_unload_platforms=unload))
        harness.extra_js = extra_js
        return harness, modules, panel, forward, unload, paths

    async def test_setup_wires_both_assets_calendar_and_panel(self):
        hass, modules, panel, forward, unload, paths = self.mocks()
        with patch.dict(sys.modules, modules):
            self.assertTrue(await todo_plus.async_setup_entry(hass, "entry"))
            forward.assert_awaited_once_with("entry", ["calendar"])
            self.assertEqual([x[0] for x in paths.await_args.args[0]], [
                "/todo_plus_static/todo-plus-card.js", "/todo_plus_static/quick-capture.mjs",
            ])
            self.assertEqual(panel.await_args.kwargs["webcomponent_name"], "todo-plus-panel")
            self.assertEqual(panel.await_args.kwargs["module_url"], "/todo_plus_static/todo-plus-card.js?v=0.3.0")
            self.assertEqual(hass.extra_js, ["/todo_plus_static/todo-plus-card.js?v=0.3.0"])
            self.assertIn("service", hass.data["todo_plus"])
            self.assertTrue(await todo_plus.async_unload_entry(hass, "entry"))
            unload.assert_awaited_once_with("entry", ["calendar"])
            self.assertNotIn("service", hass.data["todo_plus"])

    async def test_calendar_exception_does_not_register_ready_panel(self):
        hass, modules, panel, _, unload, _ = self.mocks(failure=True)
        with patch.dict(sys.modules, modules):
            with self.assertRaisesRegex(RuntimeError, "calendar failure"):
                await todo_plus.async_setup_entry(hass, "entry")
            panel.assert_not_awaited()
            unload.assert_awaited_once_with("entry", ["calendar"])
            self.assertNotIn("service", hass.data["todo_plus"])


class WebSocketCompatibilityTests(unittest.IsolatedAsyncioTestCase):
    async def test_command_markers_match_the_core_schema_not_installed_packages(self):
        """Expose both libraries and choose only the engine of HA's public schema."""
        for configured in ("voluptuous", "probatio"):
            with self.subTest(configured=configured):
                modules = {}
                marker_sets = {}
                for name in ("voluptuous", "probatio"):
                    validator = ModuleType(name)
                    validator.Schema = type("Schema", (), {"__module__": f"{name}.schema"})
                    validator.Required = type("Required", (str,), {"__module__": f"{name}.schema"})
                    validator.Optional = type("Optional", (str,), {"__module__": f"{name}.schema"})
                    marker_sets[name] = (validator.Required, validator.Optional)
                    modules[name] = validator

                commands = {}
                def decorate(schema):
                    required, optional = marker_sets[configured]
                    for key in schema:
                        self.assertIs(type(key), optional if key in {"data", "include_completed"} else required)
                    def bind(handler):
                        commands[schema["type"]] = handler
                        return handler
                    return bind

                ws = SimpleNamespace(
                    BASE_COMMAND_MESSAGE_SCHEMA=modules[configured].Schema(),
                    websocket_command=decorate,
                    async_response=lambda f: f,
                    async_register_command=lambda *a: None,
                )
                components = ModuleType("homeassistant.components")
                components.websocket_api = ws
                modules.update({"homeassistant": ModuleType("homeassistant"),
                                "homeassistant.components": components})
                service = SimpleNamespace(action=AsyncMock(return_value={"ack": {}}))
                hass = SimpleNamespace(data={"todo_plus": {"service": service}})
                with patch.dict(sys.modules, modules):
                    self.assertTrue(await todo_plus.async_setup(hass, {}))
                self.assertEqual(set(commands), {"todo_plus/state", "todo_plus/action", "todo_plus/ha_lists", "todo_plus/import_ha"})
                connection = SimpleNamespace(user=SimpleNamespace(id="current"), send_result=lambda *a: None)
                await commands["todo_plus/action"](hass, connection, {"id": 1, "action": "test"})
                service.action.assert_awaited_once_with("current", "test", {}, active_users=None)

    async def test_unknown_schema_engine_is_not_guessed(self):
        fake = SimpleNamespace(BASE_COMMAND_MESSAGE_SCHEMA=object())
        with self.assertRaisesRegex(RuntimeError, "Unsupported Home Assistant WebSocket schema engine"):
            todo_plus._websocket_markers(fake)
