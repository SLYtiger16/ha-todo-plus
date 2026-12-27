# To-do Plus local integration API

This prototype uses Home Assistant’s authenticated WebSocket connection. An action never accepts a caller identity; its actor is the active Home Assistant user from the session. Use `hass.callWS({...})`.

## State

```json
{"type":"todo_plus/state"}
```

The response contains:

- `today`, `timezone` and `next_midnight`: local date, IANA zone and ISO first boundary for the next local date.
- `user_id`: current authenticated Home Assistant user ID.
- `groups`: owned `{id,name,owner_id,parent_id}` objects where the parent group ID can be `null`.
- `lists`: user-readable `{id,name,owner_id,group_id,is_default,role}` objects. Only owners see the list's `shares` mapping and `calendar_visibility`. A shared list's owner group stays private.
- `tasks`: user-readable tasks with stable string IDs, `list_id`, `title`, `notes`, flags `completed` and `important`, nullable `due` (YYYY-MM-DD), nullable `reminder` (ISO date-time), `tags` (strings), `steps` (`{id,title,completed}`), nullable `repeat`, nullable `assigned_to` user ID and audit timestamps.
- `my_day` and `suggestions`: task IDs, not detached copies. A day rolls over without any mutation to tasks or their lists. Yesterday's unfinished choices lead suggestions; other due, overdue and important items can follow.
- `reminders_due`: IDs of due, unacknowledged reminders for readable open tasks. An HA panel can surface these while open or on next opening. No mobile/background push is built in.
- `smart`: ID arrays for `important`, `planned`, `assigned_to_me` and `completed`.

Each client reloads or polls state to see changes made by other clients. Dates use the stored profile timezone (initially the HA installation zone), not the browser timezone. All clients for the same HA identity share selection and reminder acknowledgement; another user starts their own day even on a shared list.

## Commands

```json
{"type":"todo_plus/action","action":"set_my_day","data":{"task_id":"example","selected":true,"date":"2026-11-22"}}
```

Actions return fresh state plus `ack`. Play the completion sound only on `ack.completed_transition === true`. Retries and polls do not repeat the sound for an already-completed task; reopening and then completing again is a distinct transition.

| Action | Data |
|---|---|
| `create_group` | `name`, optional `parent_id` |
| `update_group` | `group_id`, optional `name` and/or `parent_id` |
| `delete_group` | `group_id`; reparents its lists and direct children instead of deleting content |
| `create_list` | `name`, optional `group_id` |
| `update_list` | `list_id`, optional `name`, `group_id`, `calendar_visibility` |
| `delete_list` | `list_id`; deletes its tasks, distinct from deleting a group; default Tasks list is protected |
| `share_list` | `list_id`, existing active HA `user_id`, `role: "viewer" \| "editor" \| null` (revokes) |
| `create_task` | `list_id`, `title`, optional `my_day` and current `date`, optional task metadata directly or in `changes` |
| `update_task` | `task_id`, `changes` containing supported editable fields above; moving needs ownership of both lists with identical audience |
| `delete_task` | `task_id` |
| `set_my_day` | `task_id`, `selected` boolean, optional current `date` to reject stale clicks across midnight |
| `ack_reminder` | `task_id` |
| `set_timezone` | IANA `timezone` |

## Home Assistant list import

```json
{"type":"todo_plus/ha_lists"}
```

Returns `{lists: [{entity_id, name, open, completed, available}]}` for every `todo.*` entity. Counts come from the read-only `todo.get_items` action with `status: ["needs_action", "completed"]`. Discovery never writes to those entities.

```json
{"type":"todo_plus/import_ha","entity_ids":["todo.groceries"],"include_completed":false}
```

Copies the selected lists into To-do Plus lists owned by the current user. Item `summary` becomes the title, `description` becomes notes, `due` is stored as `YYYY-MM-DD`, and `completed` is kept when `include_completed` is true. Re-running the import reuses the list created for that `todo.*` entity and skips items already copied, keyed by the source item `uid`. The original Home Assistant lists are not modified or deleted. The response is fresh state plus `ack` with `lists_imported`, `lists_reused`, `tasks_imported`, `tasks_skipped`, and any `failed` entity reads.

Create operations return `ack.group_id`, `ack.list_id` or `ack.task_id`. List owners control sharing and calendar export; editors can add/edit/delete tasks, and viewers can only read tasks and manage their private My Day/reminder state. Assignment is limited to the owner or a named list member. Shares rely on existing HA identities; no invitations, account enumeration, e-mail or cross-instance federation.

Recurrence accepts `{frequency,interval,timezone?}`, with daily, weekdays, weekly, monthly and yearly frequencies. A due date is required. Upon completion, the first future occurrence is created with copied details and unchecked steps; missed occurrences are not backfilled. Monthly and yearly patterns clamp to short months without losing the original day. Reminder offsets retain intended local time: a nonexistent spring-forward time shifts by the gap, and ambiguous fall-back wall time selects the earlier instant unless the original timestamp carries an explicit offset. Local storage uses HA's private and atomic Store; it is not application-level encryption.

## Calendar privacy

Owner-only `calendar_visibility` is `off` (default), `busy` (shows “Task due”), or `title` (shares the title). Export contains only open due tasks on explicitly opted-in lists, with no notes, steps, tags, or people. The HA calendar entity is not protected by this integration's per-user list ACL; calendar viewers may see opted-in information. Use `busy` to avoid sharing task titles. External calendar bindings are separate and read-only as far as this integration is concerned.

## Dashboard card (0.3.0)

The integration serves `/todo_plus_static/todo-plus-card.js?v=0.3.0` and registers that module as a Lovelace resource in storage mode. YAML-mode dashboards receive the same module through `add_extra_js_url`. The card type is `custom:todo-plus-card`. The sidebar panel remains `todo-plus-panel`.

## Compatibility note (0.2.0)

The WebSocket commands use the marker classes from the schema engine behind Core's exported `websocket_api.BASE_COMMAND_MESSAGE_SCHEMA` rather than assuming that a library's installation makes it the active validator. This covers the Voluptuous contract in Core 2026.9 and the Probatio contract in Core 2026.10/2026.11. The integration has not been installed against those Core releases in this workspace.
